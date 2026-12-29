import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import { readFile } from "node:fs/promises"
import { dirname, join, resolve } from "node:path"
import { describe, test } from "node:test"
import { fileURLToPath } from "node:url"
import vm from "node:vm"
import { buildClientBundle, buildClientData, CLIENT_PATH, TEMPLATE_PATH } from "../scripts/build-client.mjs"
import { loadCatalogSync } from "../lib/catalog.js"

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const DATA_DIR = join(ROOT, "data")
const toPlain = (value) => JSON.parse(JSON.stringify(value))

/**
 * Tiny React-compatible renderer: function components run with hooks keyed by
 * their position in the tree, so state set by click handlers survives a full
 * re-render (React reconciles by position, and this panel has a static shape).
 */
function makeRenderer(React, exports) {
  const componentStates = new Map()
  let currentState = null
  const effects = []

  React.__impl = {
    useState(initial) {
      const store = currentState
      const index = store.index++
      if (!(index in store.state)) store.state[index] = typeof initial === "function" ? initial() : initial
      const set = (value) => {
        store.state[index] = typeof value === "function" ? value(store.state[index]) : value
      }
      return [store.state[index], set]
    },
    useMemo(fn, deps) {
      const store = currentState
      const index = store.index++
      const previous = store.memo[index]
      const changed =
        previous === undefined ||
        deps === undefined ||
        previous.deps === undefined ||
        deps.length !== previous.deps.length ||
        deps.some((dep, i) => !Object.is(dep, previous.deps[i]))
      if (changed) store.memo[index] = { value: fn(), deps }
      return store.memo[index].value
    },
    useRef(initial) {
      const store = currentState
      const index = store.index++
      if (!(index in store.refs)) store.refs[index] = { current: initial }
      return store.refs[index]
    },
    useEffect(fn) {
      effects.push(fn)
    },
  }

  function renderNode(node, path) {
    if (node === null || node === undefined || node === false || node === true) return null
    if (typeof node === "string" || typeof node === "number") return node
    if (Array.isArray(node)) return node.map((child, i) => renderNode(child, `${path}.${i}`))
    if (typeof node !== "object") return null
    const { type, props } = node
    const kids = node.children || []
    if (type === React.Fragment) return kids.map((child, i) => renderNode(child, `${path}.${i}`))
    if (typeof type === "function") {
      if (!componentStates.has(path)) componentStates.set(path, { index: 0, state: [], memo: [], refs: [] })
      const store = componentStates.get(path)
      store.index = 0
      const previous = currentState
      currentState = store
      let output
      try {
        output = type({ ...props, children: kids })
      } finally {
        currentState = previous
      }
      return { type: type.name || "Anonymous", props, children: [renderNode(output, `${path}>`)] }
    }
    return { type, props, children: kids.map((child, i) => renderNode(child, `${path}.${i}`)) }
  }

  function render(Component, props) {
    const wrapper = renderNode(React.createElement(Component, props), "root")
    for (const effect of effects.splice(0)) effect()
    // Unwrap the top-level component wrapper so callers get the element tree
    // the component returned (e.g. the panel's root <div>).
    return wrapper.children[0]
  }

  return { render }
}

function findElements(node, predicate, out = []) {
  if (node === null || node === undefined) return out
  if (Array.isArray(node)) {
    for (const item of node) findElements(item, predicate, out)
    return out
  }
  if (typeof node !== "object") return out
  if (predicate(node)) out.push(node)
  if (node.children) for (const child of node.children) findElements(child, predicate, out)
  return out
}

function textOf(node) {
  if (node === null || node === undefined || typeof node === "boolean") return ""
  if (typeof node === "string" || typeof node === "number") return String(node)
  if (Array.isArray(node)) return node.map(textOf).join("")
  if (typeof node === "object") return (node.children || []).map(textOf).join("")
  return ""
}

/** Loads lib/client.js the way the DSH client module loader does and captures its exports. */
function loadClientBundle(code) {
  const Fragment = Symbol("Fragment")
  const React = {
    Fragment,
    createElement(type, props, ...children) {
      const flat = []
      const push = (c) => {
        if (Array.isArray(c)) c.forEach(push)
        else if (c !== null && c !== undefined && c !== false && c !== true) flat.push(c)
      }
      push(children)
      return { type, props: props || {}, children: flat }
    },
    // The bundle destructures these at factory time, so the stubs must look
    // up the active implementation (installed by makeRenderer) on every call.
    useState(...args) {
      return React.__impl.useState(...args)
    },
    useMemo(...args) {
      return React.__impl.useMemo(...args)
    },
    useRef(...args) {
      return React.__impl.useRef(...args)
    },
    useEffect(...args) {
      return React.__impl.useEffect(...args)
    },
    __impl: null,
  }
  let registration = null
  const loaded = []
  const sandbox = {
    window: {
      __ModuleLoader__: {
        load(reg) {
          registration = reg
        },
      },
    },
    console,
    Symbol,
    Object,
    Array,
    String,
    Number,
    Boolean,
    Math,
    JSON,
  }
  vm.runInNewContext(code, sandbox, { filename: "lib/client.js" })
  assert.ok(registration, "client bundle 必须调用 window.__ModuleLoader__.load")
  assert.equal(registration.id, "dsh-wuli-models")
  assert.equal(typeof registration.factory, "function")
  const exports = registration.factory((specifier) => {
    loaded.push(specifier)
    if (specifier === "react") return React
    throw new Error(`unexpected require(${specifier})`)
  })
  const renderer = makeRenderer(React, exports)
  return { registration, exports, loaded, React, renderer, render: renderer.render }
}

const zhT = (exports) => (key, params) => {
  const template = exports.WULI_MESSAGES.zh[key] ?? key
  return params ? template.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match)) : template
}

describe("侧边栏面板（DSH client 插件）", () => {
  test("package.json 声明 ./client 导出与 dsh.client（web 平台 + 依赖边齐全）", async () => {
    const pkg = JSON.parse(await readFile(join(ROOT, "package.json"), "utf8"))
    assert.equal(pkg.exports["./client"], "./lib/client.js")
    assert.equal(pkg.dsh.client.platform, "web")
    for (const dep of [
      "@deepseek-ai/dsh-client-ui-slots",
      "@deepseek-ai/dsh-client-ui-renderer",
      "@deepseek-ai/dsh-client-locale",
      "@deepseek-ai/dsh-client-ui-layout",
      "@deepseek-ai/dsh-client-ui-sidebar",
      "@deepseek-ai/dsh-client-ui-workspace",
    ]) {
      assert.ok(pkg.dsh.client.inject.includes(dep), `dsh.client.inject 缺少 ${dep}`)
    }
    assert.equal(pkg.files.includes("lib/"), true)
    assert.equal(pkg.scripts["build:client"], "node scripts/build-client.mjs")
    assert.ok(pkg.version.startsWith("1.2."), "新增功能应递增次版本号")
  })

  test("lib/client.js 与模板 + 模型数据重新生成的结果完全一致（无 JSX / 无 ESM import）", async () => {
    assert.ok(existsSync(CLIENT_PATH), "缺少 lib/client.js")
    const committed = await readFile(CLIENT_PATH, "utf8")
    const rebuilt = buildClientBundle(TEMPLATE_PATH, DATA_DIR)
    assert.equal(committed, rebuilt, "lib/client.js 过期：请运行 node scripts/build-client.mjs")
    assert.ok(committed.includes("window.__ModuleLoader__.load({"))
    assert.ok(committed.includes('id: "dsh-wuli-models"'))
    assert.ok(!committed.includes("/*__WULI_CLIENT_DATA__*/"), "数据标记应已替换")
    assert.ok(!/^\s*import\s/m.test(committed), "client bundle 不能含 ESM import")
    assert.ok(!/^\s*export\s/m.test(committed), "client bundle 不能含 ESM export")
    assert.ok(!committed.includes("</script>"), "内联数据不能含 </script>")
  })

  test("内嵌目录数据与 data/models/*.json 同步（29 个模型 + 44 道识别题，字段完整）", async () => {
    const code = await readFile(CLIENT_PATH, "utf8")
    const { exports } = loadClientBundle(code)
    const data = toPlain(exports.WULI_DATA)
    assert.ok(data && Array.isArray(data.models))
    const catalog = loadCatalogSync(DATA_DIR)
    assert.equal(data.models.length, catalog.models.length)
    assert.equal(data.models.length, 29)
    assert.equal(data.identifyCount, catalog.identify.length)
    assert.equal(data.identifyCount, 44)
    const byId = new Map(data.models.map((m) => [m.id, m]))
    for (const source of catalog.models) {
      const model = byId.get(source.id)
      assert.ok(model, `client 数据缺少模型 ${source.id}`)
      for (const field of ["name", "category", "chapter", "difficulty", "summary", "essence"]) {
        assert.deepEqual(model[field], source[field], `${source.id}.${field} 不一致`)
      }
      for (const field of ["aliases", "tags", "recognize", "laws", "equations", "steps", "variants", "pitfalls", "related"]) {
        assert.deepEqual(model[field], source[field], `${source.id}.${field} 不一致`)
      }
      assert.deepEqual(model.example, source.example, `${source.id}.example 不一致`)
    }
    assert.deepEqual(data, toPlain(buildClientData(DATA_DIR)))
  })

  test("apply(ctx) 注册 main 与 sidebar.panellist：key/id 对齐、order=20、label 随语言切换", async () => {
    const code = await readFile(CLIENT_PATH, "utf8")
    const { exports } = loadClientBundle(code)
    assert.equal(exports.PANEL_ID, "wuli-models")
    assert.equal(exports.NS, "wuli-models")
    assert.deepEqual(toPlain(exports.inject), ["slots", "locale", "uiWorkspace"])
    assert.equal(typeof exports.apply, "function")

    const dictionaries = {}
    const effects = []
    const injectCalls = []
    const registrations = []
    const ctx = {
      effect(fn, label) {
        effects.push({ label, fn })
        return fn()
      },
      locale: {
        register(ns, dicts) {
          assert.equal(dictionaries[ns], undefined)
          dictionaries[ns] = dicts
          return () => {}
        },
        bind(ns) {
          // Mimic LocaleRuntime's bind: translate in the active locale (zh here) with {param} interpolation.
          return (key, params) => {
            const dict = dictionaries[ns] && (dictionaries[ns].zh[key] ?? dictionaries[ns].en[key])
            const template = dict ?? key
            return params
              ? template.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match))
              : template
          }
        },
      },
      slots: {
        inject(slot, callback) {
          injectCalls.push(slot)
          const disposer = callback()
          return () => {
            if (typeof disposer === "function") disposer()
          }
        },
        register(options, component) {
          registrations.push({ options, component })
          return () => {}
        },
      },
      uiWorkspace: {
        startSession() {},
      },
    }
    exports.apply(ctx)

    assert.ok(effects.some((e) => e.label === "wuli-models: dictionaries"))
    assert.ok(dictionaries["wuli-models"], "必须注册 wuli-models 词典命名空间")
    assert.ok(dictionaries["wuli-models"].zh["panel.label"].length > 0)
    assert.ok(dictionaries["wuli-models"].en["panel.label"].length > 0)
    for (const key of Object.keys(dictionaries["wuli-models"].zh)) {
      assert.ok(key in dictionaries["wuli-models"].en, `英文词典缺少 ${key}`)
      assert.ok(key in dictionaries["wuli-models"].zh, `中文词典缺少 ${key}`)
    }
    assert.deepEqual(injectCalls, ["main", "sidebar.panellist"])

    const main = registrations.find((r) => r.options.name === "main")
    const side = registrations.find((r) => r.options.name === "sidebar.panellist")
    assert.ok(main, "缺少 main 主面板注册")
    assert.ok(side, "缺少 sidebar.panellist 侧边栏注册")
    assert.equal(main.options.key, side.options.id, "main.key 必须与 sidebar.panellist.id 一致")
    assert.equal(side.options.id, "wuli-models")
    assert.equal(side.options.order, 20)
    assert.equal(side.options.locale, "wuli-models")
    assert.equal(main.options.locale, "wuli-models")
    assert.equal(typeof side.options.label, "function", "label 应为函数，语言切换时随 locale 重算")
    const boundT = ctx.locale.bind("wuli-models")
    assert.equal(side.options.label(), boundT("panel.label"))
    assert.equal(side.options.label(), "物理模型")

    // inject 契约：主面板拿到 startPrompt，点击后调用 uiWorkspace.startSession(undefined, {prompt, whenDraftExists:'append'})
    const calls = []
    const mainInject = main.options.inject()
    ctx.uiWorkspace.startSession = (workspaceId, options) => calls.push([workspaceId, options])
    mainInject.startPrompt("/wuli 斜面模型")
    assert.equal(calls.length, 1)
    assert.equal(calls[0][0], undefined)
    assert.deepEqual(toPlain(calls[0][1]), { prompt: "/wuli 斜面模型", whenDraftExists: "append" })
  })

  test("startSession 异常被吞掉并告警，不打断面板", async () => {
    const code = await readFile(CLIENT_PATH, "utf8")
    const { exports } = loadClientBundle(code)
    const warnings = []
    const registrations = []
    const ctx = {
      effect(fn) {
        return fn()
      },
      locale: {
        register() {
          return () => {}
        },
        bind() {
          return (key) => key
        },
      },
      slots: {
        inject(_slot, callback) {
          return callback()
        },
        register(options, component) {
          registrations.push({ options, component })
          return () => {}
        },
      },
      uiWorkspace: {
        startSession() {
          throw new Error("no workspace")
        },
      },
    }
    const originalWarn = console.warn
    console.warn = (...args) => warnings.push(args.join(" "))
    try {
      exports.apply(ctx)
      const main = registrations.find((r) => r.options.name === "main")
      assert.doesNotThrow(() => main.options.inject().startPrompt("/wuli"))
      assert.ok(warnings.some((line) => line.includes("wuli-models")), "应输出告警")
    } finally {
      console.warn = originalWarn
    }
  })

  test("侧边栏图标返回当前色 atom SVG，尺寸随 sidebar 传入的 size 变化", async () => {
    const code = await readFile(CLIENT_PATH, "utf8")
    const { exports } = loadClientBundle(code)
    const tree = exports.WuliIcon({ size: 16, active: true })
    assert.equal(tree.type, "svg")
    assert.equal(tree.props.width, 16)
    assert.equal(tree.props.height, 16)
    assert.equal(tree.props.stroke, "currentColor")
    assert.equal(tree.props["aria-hidden"], "true")
    const children = findElements(tree, (el) => el.type === "ellipse")
    assert.equal(children.length, 3, "原子图标应有 3 个电子轨道")
    assert.equal(findElements(tree, (el) => el.type === "circle").length, 1)
    assert.equal(exports.WuliIcon().props.width, 20)
    assert.equal(exports.WuliIcon({ size: "big" }).props.width, 20)
  })

  test("主面板首页：标题/计数/四个快捷入口/搜索/分类/29 张模型卡，点击行为正确", async () => {
    const code = await readFile(CLIENT_PATH, "utf8")
    const { exports, render } = loadClientBundle(code)
    const t = zhT(exports)
    const prompts = []
    const renderPanel = () => render(exports.WuliPanel, { t, startPrompt: (p) => prompts.push(p) })

    const tree = renderPanel()
    const root = tree
    assert.equal(root.type, "div")
    assert.equal(root.props.className, "wuli-root")
    const style = findElements(root, (el) => el.type === "style")
    assert.equal(style.length, 1)
    assert.ok(textOf(style[0]).includes(".wuli-action:hover"))
    assert.ok(textOf(style[0]).includes("var(--dsw-alias-bg-base"))
    const texts = textOf(root)
    assert.ok(texts.includes("高中物理模型教练"))
    assert.ok(texts.includes("29 个模型卡片"))
    assert.ok(texts.includes("44 道识别题"))

    const actions = findElements(root, (el) => el.type === "button" && typeof el.props.className === "string" && el.props.className.includes("wuli-action"))
    assert.equal(actions.length, 4)
    assert.deepEqual(actions.map((a) => a.props["data-action"]), ["learn", "identify", "solve", "progress"])
    for (const action of actions) action.props.onClick()
    assert.deepEqual(prompts, ["/wuli ", "/wuli-id ", "/wuli-solve ", "/wuli-progress"])

    const cards = findElements(root, (el) => el.type === "button" && el.props.className === "wuli-card")
    assert.equal(cards.length, 29)
    for (const card of cards) assert.ok(card.props["data-model-id"].length > 0)

    const tabs = findElements(root, (el) => el.type === "button" && el.props.role === "tab" && el.props.className.startsWith("wuli-cat"))
    assert.equal(tabs.length, 4, "全部分类 + 3 个分类标签")
    assert.ok(textOf(tabs[0]).includes("全部"))
    assert.ok(textOf(tabs[0]).includes("29"))
    assert.ok(textOf(tabs[1]).includes("力学"))
    assert.ok(textOf(tabs[1]).includes("15"))
    assert.ok(textOf(tabs[2]).includes("电磁学"))
    assert.ok(textOf(tabs[2]).includes("8"))
    assert.ok(textOf(tabs[3]).includes("6"))
  })

  test("主面板搜索与分类筛选：关键词、无结果、清空按钮", async () => {
    const code = await readFile(CLIENT_PATH, "utf8")
    const { exports, render } = loadClientBundle(code)
    const t = zhT(exports)
    const renderPanel = () => render(exports.WuliPanel, { t, startPrompt() {} })
    const findCards = (tree) => findElements(tree, (x) => x.type === "button" && x.props.className === "wuli-card")
    const findInput = (tree) => findElements(tree, (x) => x.type === "input")[0]

    let tree = renderPanel()
    // 输入关键词 "洛伦兹"
    findInput(tree).props.onChange({ target: { value: "洛伦兹" } })
    tree = renderPanel()
    let cards = findCards(tree)
    assert.ok(cards.length >= 1 && cards.length < 29, "搜索应缩小结果集")
    assert.ok(textOf(tree).includes(`显示 ${cards.length} / 29 个模型`))

    // 清空搜索按钮
    const clear = findElements(tree, (el) => el.type === "button" && el.props.className === "wuli-search-clear")[0]
    assert.ok(clear, "有搜索词时应出现清空按钮")
    clear.props.onClick()
    tree = renderPanel()
    assert.equal(findCards(tree).length, 29)
    assert.equal(findElements(tree, (el) => el.type === "button" && el.props.className === "wuli-search-clear").length, 0)

    // 分类标签：电磁学
    const emTab = findElements(tree, (el) => el.type === "button" && el.props.role === "tab" && textOf(el).startsWith("电磁学"))[0]
    assert.ok(emTab, "应有电磁学分类")
    emTab.props.onClick()
    tree = renderPanel()
    cards = findCards(tree)
    assert.equal(cards.length, 8)
    for (const card of cards) {
      assert.equal(exports.WULI_DATA.models.find((m) => m.id === card.props["data-model-id"]).category, "electromagnetism")
    }

    // 无结果
    findInput(tree).props.onChange({ target: { value: "zzzz-不存在的模型-zzzz" } })
    tree = renderPanel()
    assert.equal(findCards(tree).length, 0)
    assert.ok(textOf(tree).includes("没有找到匹配的模型"))

    // 空结果页的“清空搜索与筛选”
    const empty = findElements(tree, (el) => el.props.className === "wuli-empty")[0]
    const resetBtn = findElements(empty, (el) => el.type === "button" && el.props.className === "wuli-btn")[0]
    assert.ok(resetBtn, "空结果页应有清空按钮")
    resetBtn.props.onClick()
    tree = renderPanel()
    assert.equal(findCards(tree).length, 29)
    assert.equal(textOf(tree).includes(`显示 29 / 29 个模型`), true)
  })

  test("模型详情：点击卡片进入，四个分栏、快捷讲解/出题按钮、关联模型跳转与返回", async () => {
    const code = await readFile(CLIENT_PATH, "utf8")
    const { exports, render } = loadClientBundle(code)
    const t = zhT(exports)
    const prompts = []
    const renderPanel = () => render(exports.WuliPanel, { t, startPrompt: (p) => prompts.push(p) })
    const findCards = (tree) => findElements(tree, (x) => x.type === "button" && x.props.className === "wuli-card")
    const model = exports.WULI_DATA.models.find((m) => m.id === "incline")
    assert.ok(model && model.related.length > 0)

    let tree = renderPanel()
    const inclineCard = findCards(tree).find((c) => c.props["data-model-id"] === "incline")
    assert.ok(inclineCard, "应有斜面模型卡片")
    inclineCard.props.onClick()
    tree = renderPanel()

    const detailText = textOf(tree)
    assert.ok(detailText.includes(model.name), "详情页应显示模型名称")
    assert.ok(detailText.includes("一句话概括"))
    assert.ok(detailText.includes("物理本质"))
    assert.ok(detailText.includes("识别特征"))
    assert.ok(detailText.includes("核心规律"))
    assert.ok(detailText.includes(model.essence))

    const learnBtn = findElements(tree, (el) => el.type === "button" && el.props.className === "wuli-btn wuli-btn-primary")[0]
    learnBtn.props.onClick()
    assert.deepEqual(prompts.slice(-1), [`/wuli ${model.name}`])

    const quizBtn = findElements(tree, (el) => el.type === "button" && el.props.className === "wuli-btn" && textOf(el).includes("出识别题考我"))[0]
    quizBtn.props.onClick()
    assert.equal(prompts.length, 2)
    assert.ok(prompts[1].startsWith("/wuli-id "))
    assert.ok(prompts[1].includes(model.name))

    // 分栏切换：方程与步骤 / 变式与易错 / 典型例题
    const tabByText = (text) => findElements(tree, (el) => el.type === "button" && el.props.role === "tab" && textOf(el).includes(text))[0]
    tabByText("方程与步骤").props.onClick()
    tree = renderPanel()
    let body = textOf(tree)
    for (const eq of model.equations) assert.ok(body.includes(eq.formula), `缺少公式 ${eq.formula}`)
    for (const step of model.steps) assert.ok(body.includes(step), `缺少步骤 ${step}`)

    tabByText("变式与易错").props.onClick()
    tree = renderPanel()
    body = textOf(tree)
    for (const variant of model.variants) assert.ok(body.includes(variant.name))
    for (const pitfall of model.pitfalls) assert.ok(body.includes(pitfall))

    tabByText("典型例题").props.onClick()
    tree = renderPanel()
    body = textOf(tree)
    assert.ok(body.includes(model.example.question))
    assert.ok(body.includes("查看解析与答案"))
    const practiceBtn = findElements(tree, (el) => el.type === "button" && textOf(el).includes("围绕这道例题出变式"))[0]
    assert.ok(practiceBtn, "典型例题应有出变式按钮")
    practiceBtn.props.onClick()
    assert.ok(prompts[prompts.length - 1].includes(model.name))
    assert.ok(prompts[prompts.length - 1].includes("变式题"))
    assert.ok(prompts[prompts.length - 1].includes("wuli_question"))

    // 关联模型按钮
    tabByText("概览").props.onClick()
    tree = renderPanel()
    const relBtn = findElements(tree, (el) => el.type === "button" && el.props.className === "wuli-related-chip")[0]
    assert.ok(relBtn, "应显示关联模型按钮")
    const relModel = exports.WULI_DATA.models.find((m) => m.name === textOf(relBtn))
    relBtn.props.onClick()
    tree = renderPanel()
    assert.ok(textOf(tree).includes(relModel.essence), "点击关联模型应切换到该模型详情")

    // 返回列表
    const back = findElements(tree, (el) => el.type === "button" && el.props.className.includes("wuli-back"))[0]
    back.props.onClick()
    tree = renderPanel()
    assert.equal(findCards(tree).length, 29)
  })

  test("英文词典与缺省回退：t 返回 key 或非字符串时回退内置词典并插值参数", async () => {
    const code = await readFile(CLIENT_PATH, "utf8")
    const { exports, render } = loadClientBundle(code)
    // t 直接返回 key（模拟未找到）→ 应回退到内置中文词典
    const passthrough = (key) => key
    const tree = render(exports.WuliPanel, { t: passthrough, startPrompt() {} })
    const text = textOf(tree)
    assert.ok(text.includes("高中物理模型教练"))
    assert.ok(text.includes("29 个模型卡片"))
    // 无 t 时也能渲染
    const noT = textOf(render(exports.WuliPanel, { startPrompt() {} }))
    assert.ok(noT.includes("高中物理模型教练"))
    // 英文 t 正常返回英文
    const en = (key, params) => {
      const template = exports.WULI_MESSAGES.en[key] ?? key
      return params ? template.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match)) : template
    }
    const enText = textOf(render(exports.WuliPanel, { t: en, startPrompt() {} }))
    assert.ok(enText.includes("High-School Physics Models"))
    assert.ok(enText.includes("29 model cards"))
    // 词典键完整：中英文键一致
    assert.deepEqual(Object.keys(exports.WULI_MESSAGES.zh).sort(), Object.keys(exports.WULI_MESSAGES.en).sort())
  })
})
