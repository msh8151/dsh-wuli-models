import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { after, before, beforeEach, describe, test } from "node:test"
import { fileURLToPath } from "node:url"
import { CATEGORIES, allTags, findModel, loadCatalog, loadCatalogSync, normalize, searchModels, shuffle } from "../lib/catalog.js"
import {
  COACH_SKILL_NAME,
  COMMANDS,
  SOLVE_COMMAND,
  buildCoachSkillContent,
  buildSolvePrompt,
  isGuideRequest,
} from "../lib/coach.js"
import { progressFile, readProgress, writeProgress } from "../lib/progress.js"
import { TOOL_DEFINITIONS, createHandlers } from "../lib/tools.js"

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const DATA_DIR = join(ROOT, "data")
const FIXED_NOW = () => new Date("2026-01-02T03:04:05.000Z")

let catalog
let projectDir
let webPath
let handlers
const openedFiles = []

const call = (name, input = {}) => handlers[name](input, { projectDir })

const sampleSolution = (overrides = {}) => ({
  title: "斜面滑块：求底端速度",
  problem: "一质量 m = 1 kg 的物块从倾角 θ = 30°、长 L = 2 m 的光滑斜面顶端由静止滑下，求到达底端时的速度 v。取 g = 10 m/s²。",
  given: ["m = 1 kg", "θ = 30°", "L = 2 m", "g = 10 m/s²"],
  models: ["incline"],
  steps: [
    {
      title: "识别模型",
      body: "光滑斜面、只受重力和支持力 → 用**斜面模型**，沿斜面方向合力为 mg sinθ。",
      hint: "沿斜面方向有哪些力？",
      quiz: {
        question: "物块沿斜面下滑的加速度 a 等于？",
        options: ["g sinθ", "g cosθ", "g tanθ"],
        answer: "g sinθ",
        explanation: "沿斜面方向：ma = mg sinθ，所以 a = g sinθ。",
      },
    },
    {
      title: "用运动学求速度",
      body: "由 v² = 2aL 得 v = √(2gL sinθ) = √(2×10×2×0.5) = √20 ≈ 4.47 m/s。",
      formula: "v = √(2gL sinθ)",
    },
  ],
  answer: "v = √20 ≈ 4.47 m/s，方向沿斜面向下",
  verify: "量纲：√(m/s² · m) = m/s，正确。",
  pitfalls: ["沿斜面方向应分解重力为 mg sinθ，不要用成 mg cosθ"],
  next: "可以继续练习有摩擦的情形。",
  ...overrides,
})

before(async () => {
  catalog = await loadCatalog(DATA_DIR)
  projectDir = await mkdtemp(join(tmpdir(), "wuli-dsh-test-"))
  webPath = join(projectDir, "web", "index.html")
  await mkdir(join(projectDir, "web"), { recursive: true })
  await writeFile(webPath, "<!doctype html><title>wuli web</title>", "utf8")
  handlers = createHandlers({
    catalog,
    now: FIXED_NOW,
    webPath,
    openFile: async (file) => {
      openedFiles.push(file)
      return { opened: true }
    },
  })
})

after(async () => {
  await rm(projectDir, { recursive: true, force: true })
})

beforeEach(async () => {
  await rm(progressFile(projectDir), { force: true })
  await rm(join(projectDir, ".dsh", "wuli-solutions"), { recursive: true, force: true })
  await rm(join(projectDir, ".dsh", "wuli-questions"), { recursive: true, force: true })
  openedFiles.length = 0
})

describe("模型库数据完整性", () => {
  test("同步/异步加载结果一致：29 个模型、44 道识别题", () => {
    const sync = loadCatalogSync(DATA_DIR)
    assert.equal(sync.models.length, 29)
    assert.equal(sync.identify.length, 44)
    assert.deepEqual(sync, catalog)
  })

  test("id 唯一、覆盖三个分类、字段齐全", () => {
    const ids = catalog.models.map((m) => m.id)
    assert.equal(new Set(ids).size, ids.length)
    const valid = new Set(CATEGORIES.map((c) => c.id))
    for (const m of catalog.models) {
      assert.ok(valid.has(m.category), `${m.id} 分类非法`)
      assert.ok(m.name && m.summary.length > 4 && m.chapter && m.aliases.length && m.tags.length)
      assert.ok(m.recognize.length && m.laws.length && m.equations.length && m.steps.length)
      assert.ok(m.variants.length && m.pitfalls.length)
      assert.ok(m.example.question && m.example.solution && m.example.answer)
      assert.ok([1, 2, 3].includes(m.difficulty))
    }
    assert.equal(new Set(catalog.models.map((m) => m.category)).size, CATEGORIES.length)
  })

  test("related 与交互演示 key 合法", () => {
    const ids = new Set(catalog.models.map((m) => m.id))
    const simKeys = new Set(["incline", "projectile", "turntable", "vertical-circle", "collision", "conveyor", "block-plank", "efield", "bfield", "rail"])
    const used = new Set()
    for (const m of catalog.models) {
      for (const r of m.related) {
        assert.ok(ids.has(r), `${m.id} related ${r} 不存在`)
        assert.notEqual(r, m.id)
      }
      if (m.sim) {
        assert.ok(simKeys.has(m.sim), `${m.id} sim ${m.sim} 未注册`)
        used.add(m.sim)
      }
    }
    assert.equal(used.size, simKeys.size)
  })

  test("识别题：id 唯一、4 个合法且互异选项、答案在选项中、覆盖每个模型与每个分类", () => {
    const ids = new Set(catalog.models.map((m) => m.id))
    assert.equal(new Set(catalog.identify.map((q) => q.id)).size, catalog.identify.length)
    for (const q of catalog.identify) {
      assert.equal(q.options.length, 4)
      assert.equal(new Set(q.options).size, 4)
      for (const opt of q.options) assert.ok(ids.has(opt))
      assert.ok(q.options.includes(q.model))
      assert.equal(q.options.filter((o) => o === q.model).length, 1)
      assert.ok(q.scenario.length > 8)
      assert.ok(q.cues.length > 0)
      assert.equal(typeof q.explanation, "string")
    }
    const covered = new Set(catalog.identify.map((q) => q.model))
    for (const m of catalog.models) assert.ok(covered.has(m.id), `${m.id} 没有识别题`)
    for (const c of CATEGORIES) {
      const n = catalog.identify.filter((q) => catalog.models.find((m) => m.id === q.model)?.category === c.id).length
      assert.ok(n >= 5, `${c.id} 识别题不足`)
    }
  })
})

describe("catalog 查询", () => {
  test("findModel：id / 名称 / 别名 / 模糊关键词", () => {
    assert.equal(findModel(catalog, "incline")?.id, "incline")
    assert.equal(findModel(catalog, "斜面模型")?.id, "incline")
    assert.equal(findModel(catalog, "  BLOCK PLANK ")?.id, "block-plank")
    assert.equal(findModel(catalog, "传送带")?.id, "conveyor-belt")
    assert.equal(findModel(catalog, "光电效应")?.id, "photoelectric")
    assert.equal(findModel(catalog, "量子引力弦论"), undefined)
    assert.equal(normalize("（斜面）·模型"), "斜面模型")
  })

  test("searchModels：分类 / 标签 / 关键词", () => {
    assert.equal(searchModels(catalog, { category: "mechanics" }).length, 15)
    assert.equal(searchModels(catalog, { category: "electromagnetism" }).length, 8)
    assert.equal(searchModels(catalog, { category: "thermal-optics-atom" }).length, 6)
    assert.ok(searchModels(catalog, { tag: "动量守恒" }).length >= 3)
    assert.ok(searchModels(catalog, { query: "传送带" }).some((m) => m.id === "conveyor-belt"))
    assert.deepEqual(searchModels(catalog, { category: "mechanics", query: "洛伦兹力" }), [])
    assert.equal(searchModels(catalog, {}).length, catalog.models.length)
    assert.equal(new Set(allTags(catalog)).size, allTags(catalog).length)
  })

  test("shuffle 不修改原数组", () => {
    const src = ["a", "b", "c", "d", "e"]
    assert.deepEqual(shuffle(src, () => 0), ["b", "c", "d", "e", "a"])
    assert.deepEqual(src, ["a", "b", "c", "d", "e"])
  })
})

describe("wuli_* 工具", () => {
  test("注册了 6 个工具且描述、参数契约齐全", () => {
    assert.deepEqual(
      TOOL_DEFINITIONS.map((t) => t.name),
      ["wuli_catalog", "wuli_card", "wuli_identify", "wuli_question", "wuli_solution", "wuli_progress"],
    )
    for (const t of TOOL_DEFINITIONS) {
      assert.ok(t.description.length > 10)
      assert.equal(typeof t.parameters, "object")
    }
    assert.deepEqual(Object.keys(TOOL_DEFINITIONS[0].parameters).sort(), ["category", "query", "tag"])
    assert.equal(TOOL_DEFINITIONS[1].parameters.model.required, true)
    assert.equal(TOOL_DEFINITIONS[3].parameters.question.required, true)
    assert.equal(TOOL_DEFINITIONS[4].parameters.title.required, true)
    assert.equal(TOOL_DEFINITIONS[5].parameters.action.required, true)
  })

  test("wuli_question / wuli_solution 的 figures 与 steps schema 符合 DSH 契约", () => {
    for (const index of [3, 4]) {
      const figures = TOOL_DEFINITIONS[index].parameters.figures
      assert.equal(figures.type, "array")
      assert.deepEqual(Object.keys(figures.items.properties).sort(), ["alt", "caption", "path", "src", "svg"])
      assert.equal(figures.items.additionalProperties, false)
    }
    const steps = TOOL_DEFINITIONS[4].parameters.steps
    assert.equal(steps.type, "array")
    assert.equal(steps.items.additionalProperties, false)
    assert.equal(steps.items.properties.title.required, true)
    assert.equal(steps.items.properties.body.required, true)
    assert.equal(steps.items.properties.quiz.additionalProperties, false)
    assert.equal(steps.items.properties.quiz.properties.answer.required, true)
    assert.equal(steps.items.properties.quiz.properties.options.required, true)
    const solutionDesc = TOOL_DEFINITIONS[4].description
    assert.ok(solutionDesc.includes("题目涉及图示时必须用 figures 带图"))
    assert.ok(solutionDesc.includes("校验会失败"))
    assert.ok(!solutionDesc.includes("svg-maker"))
    const questionDesc = TOOL_DEFINITIONS[3].description
    assert.ok(questionDesc.includes("题目卡"))
    assert.ok(questionDesc.includes("wuli-questions"))
    assert.ok(questionDesc.includes("涉及图示"))
  })

  test("wuli_catalog：全部 / 分类 / 标签 / 关键词 / 无匹配", async () => {
    const all = await call("wuli_catalog")
    assert.ok(all.includes(`共 ${catalog.models.length} 个模型，匹配 ${catalog.models.length} 个`))
    assert.ok(all.includes("## ⚙️ 力学"))
    assert.ok(all.includes("## ⚡ 电磁学"))
    assert.ok(all.includes("## 🌡️ 热学 · 光学 · 原子物理"))
    assert.ok(all.includes("wuli_card"))
    assert.ok((await call("wuli_catalog", { category: "electromagnetism" })).includes("匹配 8 个"))
    assert.ok((await call("wuli_catalog", { tag: "动量守恒" })).includes("碰撞与动量守恒模型"))
    assert.ok((await call("wuli_catalog", { query: "传送带" })).includes("conveyor-belt"))
    assert.ok((await call("wuli_catalog", { query: "量子引力xyz" })).includes("没有匹配的物理模型"))
  })

  test("wuli_card：完整卡片、未知模型、空参数", async () => {
    const out = await call("wuli_card", { model: "斜面模型" })
    assert.ok(out.includes("# 斜面模型（incline）"))
    for (const section of ["识别特征（题眼）", "物理本质", "核心规律", "核心方程", "标准解题步骤", "常见变式", "易错点", "典型例题", "关联模型"]) {
      assert.ok(out.includes(`## ${section}`), `缺少 ${section}`)
    }
    assert.ok(out.includes("（`connected-bodies`）"))
    const unknown = await call("wuli_card", { model: "不存在的模型" })
    assert.ok(unknown.includes("没有找到模型「不存在的模型」"))
    assert.ok(unknown.includes("斜面模型(incline)"))
    assert.ok((await call("wuli_card", {})).includes("请提供 model"))
  })

  test("wuli_identify：教师版含答案/题眼/解析，选项被打乱且集合不变，提示用 ask_user_question", async () => {
    const out = await call("wuli_identify", { model: "incline" })
    const source = catalog.identify.filter((q) => q.model === "incline")
    const matched = source.find((q) => out.includes(q.id))
    assert.ok(matched)
    assert.ok(out.includes("**正确答案**：斜面模型"))
    assert.ok(out.includes("**题眼**"))
    assert.ok(out.includes("**解析**"))
    assert.ok(out.includes("ask_user_question"))
    assert.ok(!out.includes("`quiz`"))
    const optionLines = out.split("\n").filter((l) => /^[A-D]\. /.test(l))
    assert.equal(optionLines.length, 4)
    assert.equal(new Set(optionLines).size, 4)
    assert.ok(optionLines.some((l) => l.endsWith("斜面模型")))
  })

  test("wuli_identify：分类筛选、exclude 优先避开、全部排除后仍有题", async () => {
    const cats = new Map(catalog.models.map((m) => [m.id, m.category]))
    for (let i = 0; i < 12; i++) {
      const out = await call("wuli_identify", { category: "thermal-optics-atom" })
      const m = out.match(/（`([a-z-]+)`）/)
      assert.ok(m)
      assert.equal(cats.get(m[1]), "thermal-optics-atom")
    }
    const pool = catalog.identify.filter((q) => q.model === "collision").map((q) => q.id)
    if (pool.length >= 2) {
      const excluded = pool.slice(0, -1)
      for (let i = 0; i < 8; i++) {
        const out = await call("wuli_identify", { model: "collision", exclude: excluded })
        assert.ok(out.includes(pool[pool.length - 1]))
      }
    }
    const out = await call("wuli_identify", { exclude: catalog.identify.map((q) => q.id) })
    assert.ok(out.includes("**正确答案**"))
  })
})

describe("wuli_solution", () => {
  const solutionDir = () => join(projectDir, ".dsh", "wuli-solutions")

  test("工具描述与返回提示强调：每次出题或解题的解答都必须生成交互式网页", async () => {
    const desc = TOOL_DEFINITIONS.find((t) => t.name === "wuli_solution").description
    assert.ok(desc.includes("每次出题或解题的解答都必须调用它生成交互式网页"))
    assert.ok(desc.includes("典型例题/变式题/随堂计算题"))
    const out = await call("wuli_solution", sampleSolution({ open: false }))
    assert.ok(out.includes("即使学生要求文字版，也先给出网页链接"))
  })

  test("生成离线交互式解题网页：写文件、链接模型卡片、调用浏览器打开，并提示教练只做简短导读", async () => {
    const out = await call("wuli_solution", sampleSolution())
    assert.ok(out.includes("已生成交互式解题网页：**斜面滑块：求底端速度**"))
    assert.ok(out.includes("2 个步骤、1 道内嵌自测题"))
    assert.ok(out.includes("已自动用默认浏览器打开"))
    assert.ok(out.includes("不要把完整解答全文再贴进聊天"))
    assert.ok(out.includes("file:///"))
    assert.ok(!out.includes("不在模型库中"))

    assert.equal(openedFiles.length, 1)
    const file = openedFiles[0]
    assert.ok(file.startsWith(solutionDir()))
    assert.ok(file.endsWith(".html"))
    assert.ok(out.includes(`文件：\`${file}\``))

    const html = await readFile(file, "utf8")
    assert.ok(html.includes("data-page-id="))
    assert.ok(html.includes("斜面滑块：求底端速度"))
    assert.ok(html.includes("<strong>斜面模型</strong>"))
    assert.ok(html.includes('href="../../web/index.html#models/incline"'))
    assert.ok(html.includes("v = √(2gL sinθ)"))
    assert.ok(html.includes("v = √20 ≈ 4.47 m/s"))
    assert.ok(html.includes('data-ok="1"'))
    assert.ok(html.includes("量纲：√(m/s² · m) = m/s，正确。"))
    assert.ok(!html.includes("<script src="))
    assert.ok(!html.includes("<link rel="))
    assert.ok(!html.includes("http://"))
    assert.ok(!html.includes("https://"))
  })

  test("open:false 不弹浏览器；同一秒内重复生成时另存新文件、不覆盖旧页面", async () => {
    const first = await call("wuli_solution", sampleSolution())
    const firstFile = openedFiles[0]
    const second = await call("wuli_solution", sampleSolution({ open: false }))
    assert.ok(second.includes("未能自动打开"))
    assert.ok(!second.includes("已自动用默认浏览器打开"))
    assert.equal(openedFiles.length, 1)
    const files = (await readdir(solutionDir())).filter((f) => f.endsWith(".html"))
    assert.equal(files.length, 2)
    assert.ok(!second.includes(`文件：\`${firstFile}\``))
    assert.ok(first.includes(`文件：\`${firstFile}\``))
  })

  test("quiz.answer 可以写选项原文，也兼容字母或序号；未知模型保留为普通标签并给出提示", async () => {
    const out = await call(
      "wuli_solution",
      sampleSolution({
        models: ["斜面", "不存在的模型"],
        steps: [
          {
            title: "只有一步",
            body: "一行推导",
            quiz: { question: "选哪个？", options: ["甲", "乙", "丙"], answer: "B", explanation: "乙才对" },
          },
        ],
        open: false,
      }),
    )
    assert.ok(out.includes("1 个步骤、1 道内嵌自测题"))
    assert.ok(out.includes("模型「不存在的模型」不在模型库中"))
    const file = out.match(/文件：`([^`]+)`/)[1]
    const html = await readFile(file, "utf8")
    assert.ok(html.includes('href="../../web/index.html#models/incline"'))
    assert.ok(html.includes('<span class="chip">📖 不存在的模型</span>'))
    const opts = html.match(/class="opt"[^>]*data-ok="[01]"/g) ?? []
    assert.equal(opts.length, 3)
    assert.ok(opts[1].includes('data-ok="1"'))
    assert.ok(opts[0].includes('data-ok="0"'))
  })

  test("题目提到图示时必须用 figures 带图：支持内联 SVG 与本地图片路径，图片内联为 data URI", async () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 120"><line x1="20" y1="100" x2="180" y2="100" stroke="#111" stroke-width="2"/><text x="90" y="112" font-size="16">θ</text></svg>'
    const noFigure = await call(
      "wuli_solution",
      sampleSolution({ problem: "如图所示，物块从倾角 θ = 30° 的光滑斜面顶端由静止滑下，求底端速度 v。", open: false }),
    )
    assert.ok(noFigure.includes("必须用 figures 提供题图"))
    assert.equal(openedFiles.length, 0)

    const pngPath = join(projectDir, "diagram.png")
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64")
    await writeFile(pngPath, png)
    const out = await call(
      "wuli_solution",
      sampleSolution({
        problem: "如图所示，物块从倾角 θ = 30° 的光滑斜面顶端由静止滑下，求底端速度 v。",
        figures: [
          { svg, caption: "斜面示意图" },
          { path: "diagram.png", caption: "**图乙**" },
        ],
        open: false,
      }),
    )
    assert.ok(out.includes("2 张题图"))
    const file = out.match(/文件：`([^`]+)`/)[1]
    const html = await readFile(file, "utf8")
    assert.ok(html.includes('class="figures multi"'))
    assert.ok(html.includes('src="data:image/svg+xml;base64,'))
    assert.ok(html.includes('src="data:image/png;base64,'))
    assert.ok(html.includes("<figcaption>斜面示意图</figcaption>"))
    assert.ok(html.includes("<figcaption><strong>图乙</strong></figcaption>"))
    assert.ok(html.includes('alt="斜面示意图"'))
    assert.ok(!html.includes(pngPath))
    assert.ok(!html.includes("diagram.png"))
  })

  test("figures 不合法时逐条返回问题（文件不存在 / 格式不支持 / SVG 不完整）", async () => {
    await writeFile(join(projectDir, "note.txt"), "not an image", "utf8")
    const out = await call(
      "wuli_solution",
      sampleSolution({
        figures: [
          { path: "no-such-image.png" },
          { path: "note.txt" },
          { svg: "<div>不是 svg</div>" },
          { caption: "只有图注" },
        ],
        open: false,
      }),
    )
    assert.ok(out.includes("交互式解题网页未生成"))
    assert.ok(out.includes("第 1 张图的图片文件不存在"))
    assert.ok(out.includes("第 2 张图的图片格式不支持"))
    assert.ok(out.includes("第 3 张图的 svg 必须是完整的 <svg …>…</svg> 源码"))
    assert.ok(out.includes("第 4 张图缺少图片"))
    assert.equal(openedFiles.length, 0)
  })

  test("校验失败时返回问题清单、不生成文件、不弹浏览器", async () => {
    const before = (await readdir(solutionDir()).catch(() => [])).length
    const out = await call(
      "wuli_solution",
      sampleSolution({
        title: "",
        answer: "",
        steps: [
          { title: "", body: "" },
          {
            title: "自测",
            body: "内容",
            quiz: { question: "Q?", options: ["只给一个选项"], answer: "不匹配", explanation: "" },
          },
        ],
      }),
    )
    assert.ok(out.includes("交互式解题网页未生成"))
    assert.ok(out.includes("缺少 title"))
    assert.ok(out.includes("缺少 answer"))
    assert.ok(out.includes("第 1 步缺少 title"))
    assert.ok(out.includes("第 2 步的自测题 options 需要 2~8 个非空选项"))
    assert.ok(out.includes("与 options 中任何一项都不匹配"))
    assert.ok(out.includes("请修正后重新调用 `wuli_solution`"))
    assert.equal(openedFiles.length, 0)
    const after = (await readdir(solutionDir()).catch(() => [])).length
    assert.equal(after, before)
  })
})

describe("wuli_question", () => {
  const questionDir = () => join(projectDir, ".dsh", "wuli-questions")
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 120"><circle cx="100" cy="60" r="30" fill="none" stroke="#111" stroke-width="2"/></svg>'

  test("题目涉及图示时生成带图题目卡：写文件、内联题图、自动打开，且只有题目没有答案", async () => {
    const out = await call("wuli_question", {
      title: "平抛 + 斜面：求飞行时间",
      question: "如图所示，小球从倾角 θ = 37° 的斜面顶端 A 以 v₀ = 4 m/s 水平抛出，落在斜面上的 B 点。求飞行时间 t。",
      figures: [{ svg, caption: "题图" }],
      given: ["θ = 37°", "v₀ = 4 m/s"],
      options: ["0.6 s", "0.8 s", "1.0 s"],
    })
    assert.ok(out.includes("已生成题目卡网页：**平抛 + 斜面：求飞行时间**"))
    assert.ok(out.includes("题图：1 张"))
    assert.ok(out.includes("已自动用默认浏览器打开"))
    assert.ok(out.includes("不要泄露解析、答案"))
    assert.ok(out.includes("figures 传同一组题图"))
    assert.ok(!out.includes("最终答案："))
    assert.equal(openedFiles.length, 1)
    const file = openedFiles[0]
    assert.ok(file.startsWith(questionDir()))
    assert.ok(out.includes(`文件：\`${file}\``))

    const html = await readFile(file, "utf8")
    assert.ok(html.includes("data-page-id="))
    assert.ok(html.includes("平抛 + 斜面：求飞行时间"))
    assert.ok(html.includes('src="data:image/svg+xml;base64,'))
    assert.ok(html.includes("<figcaption>题图</figcaption>"))
    assert.ok(html.includes("θ = 37°"))
    assert.ok(html.includes("0.6 s"))
    assert.ok(!html.includes("最终答案"))
    assert.ok(!html.includes("答案："))
    assert.ok(!html.includes("<script"))
    assert.ok(!html.includes("<link rel="))
    assert.ok(!html.includes("http://"))
    assert.ok(!html.includes("https://"))
  })

  test("题干提到图示却没给 figures：返回问题清单、不生成文件、不打开浏览器", async () => {
    const out = await call("wuli_question", { question: "如图甲所示，物块静止在斜面上，求摩擦力大小。" })
    assert.ok(out.includes("题目卡网页未生成"))
    assert.ok(out.includes("必须用 figures 提供题图"))
    assert.ok(out.includes("请修正后重新调用 `wuli_question`"))
    assert.equal(openedFiles.length, 0)
    const files = await readdir(questionDir()).catch(() => [])
    assert.equal(files.length, 0)
  })

  test("无图示的纯文字题可用题目卡；options 校验与 open:false 生效；同秒重复生成不覆盖", async () => {
    const first = await call("wuli_question", { question: "光滑水平面上质量 m = 2 kg 的物块受 F = 6 N 恒力，求加速度 a。", open: false })
    assert.ok(first.includes("题图：无（纯文字题）"))
    assert.ok(first.includes("未能自动打开"))
    assert.ok(!first.includes("已自动用默认浏览器打开"))
    assert.ok(first.includes("题目卡"))
    const firstFile = first.match(/文件：`([^`]+)`/)[1]
    const firstHtml = await readFile(firstFile, "utf8")
    assert.ok(firstHtml.includes("光滑水平面上质量"))
    const bad = await call("wuli_question", { question: "选择题", options: ["甲", "甲"], open: false })
    assert.ok(bad.includes("options 不能有重复项"))
    const single = await call("wuli_question", { question: "选择题", options: ["只有一项"], open: false })
    assert.ok(single.includes("options 至少需要 2 项"))
    const second = await call("wuli_question", { question: "光滑水平面上质量 m = 2 kg 的物块受 F = 6 N 恒力，求加速度 a。", open: false })
    const files = (await readdir(questionDir())).filter((f) => f.endsWith(".html"))
    assert.equal(files.length, 2)
    assert.ok(!second.includes(`文件：\`${firstFile}\``))
  })
})

describe("wuli_progress 与进度文件", () => {
  test("进度文件位于 <project>/.dsh/wuli-progress.json", () => {
    assert.equal(progressFile("C:/demo"), join("C:/demo", ".dsh", "wuli-progress.json"))
  })

  test("初始进度为空", async () => {
    const out = await call("wuli_progress", { action: "get" })
    assert.ok(out.includes(`已记录模型：0 / ${catalog.models.length}`))
    assert.ok(out.includes("还没有学习记录"))
  })

  test("mark 记录等级与备注并持久化", async () => {
    const out = await call("wuli_progress", { action: "mark", model: "传送带", level: 2, note: "共速判断易错" })
    assert.ok(out.includes("已记录：**传送带模型**"))
    assert.ok(out.includes("会套用"))
    assert.ok(out.includes("共速判断易错"))
    const saved = JSON.parse(await readFile(progressFile(projectDir), "utf8"))
    assert.equal(saved.learned["conveyor-belt"].level, 2)
    assert.equal(saved.learned["conveyor-belt"].note, "共速判断易错")
    assert.equal(saved.updatedAt, "2026-01-02T03:04:05.000Z")
    assert.ok(existsSync(progressFile(projectDir)))
    const again = await call("wuli_progress", { action: "get" })
    assert.ok(again.includes("已记录模型：1 /"))
    assert.ok(again.includes("传送带模型"))
  })

  test("mark 参数校验", async () => {
    const fresh = await mkdtemp(join(tmpdir(), "wuli-dsh-test-"))
    const local = createHandlers({ catalog, now: FIXED_NOW })
    const run = (input) => local.wuli_progress(input, { projectDir: fresh })
    assert.ok((await run({ action: "mark", level: 2 })).includes("mark 需要提供 model"))
    assert.ok((await run({ action: "mark", model: "不存在的模型", level: 2 })).includes("没有找到模型"))
    assert.ok((await run({ action: "mark", model: "incline", level: 5 })).includes("需要提供 level"))
    assert.deepEqual((await readProgress(fresh)).learned, {})
    await rm(fresh, { recursive: true, force: true })
  })

  test("recordIdentify 统计正答率与薄弱模型", async () => {
    const fresh = await mkdtemp(join(tmpdir(), "wuli-dsh-test-"))
    const local = createHandlers({ catalog, now: FIXED_NOW })
    const run = (input) => local.wuli_progress(input, { projectDir: fresh })
    await run({ action: "recordIdentify", model: "collision", correct: true })
    const out = await run({ action: "recordIdentify", model: "collision", correct: false })
    assert.ok(out.includes("答错 ❌"))
    assert.ok(out.includes("碰撞与动量守恒模型"))
    assert.ok(out.includes("1/2（50%）"))
    const p = await readProgress(fresh)
    assert.deepEqual(p.identify, { attempts: 2, correct: 1, wrongModels: { collision: 1 } })
    assert.ok((await run({ action: "get" })).includes("识别薄弱：碰撞与动量守恒模型×1"))
    assert.ok((await run({ action: "reset" })).includes("已清空"))
    assert.deepEqual((await readProgress(fresh)).learned, {})
    assert.deepEqual((await readProgress(fresh)).identify, { attempts: 0, correct: 0, wrongModels: {} })
    assert.ok((await run({ action: "unknown" })).includes("未知 action"))
    await rm(fresh, { recursive: true, force: true })
  })

  test("读取缺失或损坏文件的行为", async () => {
    const fresh = await mkdtemp(join(tmpdir(), "wuli-dsh-test-"))
    await writeProgress(fresh, { learned: {}, identify: { attempts: 0, correct: 0, wrongModels: {} }, updatedAt: "" })
    assert.equal((await readProgress(fresh)).identify.attempts, 0)
    assert.deepEqual((await readProgress(join(fresh, "no-such-dir"))).learned, {})
    await rm(fresh, { recursive: true, force: true })
  })
})

describe("教练技能、命令与包元数据", () => {
  test("wuli-coach 技能正文已适配 DSH 工具与解题/出题网页流程", () => {
    const content = buildCoachSkillContent("D:/demo/web/index.html")
    assert.ok(content.includes("ask_user_question"))
    assert.ok(content.includes("wuli_card"))
    assert.ok(content.includes("wuli_question"))
    assert.ok(content.includes("wuli_solution"))
    assert.ok(content.includes("read_image"))
    assert.ok(content.includes(".dsh/wuli-progress.json"))
    assert.ok(content.includes(".dsh/wuli-solutions/"))
    assert.ok(content.includes(".dsh/wuli-questions/"))
    assert.ok(content.includes("每次出题或解题，解答一律是交互式解题网页"))
    assert.ok(content.includes("题目涉及图示必须带图"))
    assert.ok(content.includes("D:/demo/web/index.html"))
    assert.ok(!content.includes("{{WEB_PATH}}"))
    assert.ok(!content.includes("quiz 工具"))
    assert.ok(!content.includes("调用 `quiz`"))
    assert.ok(!content.includes("svg-maker"))
    assert.ok(!content.includes(".opencode"))
  })

  test("四个命令：名称合法、描述非空、消息包含加载技能提示，/wuli-solve 声明附件", () => {
    assert.deepEqual(COMMANDS.map((c) => c.name), ["wuli", "wuli-id", SOLVE_COMMAND, "wuli-progress"])
    for (const c of COMMANDS) {
      assert.match(c.name, /^[a-z0-9_-]+$/)
      assert.ok(c.description.length > 5)
      const { summary, text } = c.build("斜面", [], [])
      assert.ok(summary.length > 0)
      assert.ok(text.includes("wuli-coach"))
    }
    const idEm = COMMANDS[1].build("电磁学", [], [])
    assert.ok(idEm.text.includes('category: "electromagnetism"'))
    assert.ok(idEm.summary.includes("电磁学"))
    const idThermal = COMMANDS[1].build("热学", [], [])
    assert.ok(idThermal.text.includes('category: "thermal-optics-atom"'))
    const solve = COMMANDS[2]
    assert.equal(solve.input.attachments, true)
    assert.ok(solve.build("", ["problem.png"], []).text.includes("problem.png"))
    assert.ok(solve.build("", [], ["C:\\tmp\\q.png"]).text.includes("C:\\tmp\\q.png"))
    assert.ok(solve.build("只给思路", ["problem.png"], []).text.includes("引导模式"))
    assert.ok(COMMANDS[3].build("", [], []).text.includes('action: "get"'))
  })

  test("buildSolvePrompt：附件、引导模式、仅路径/文字、空输入", () => {
    const withShot = buildSolvePrompt("", ["problem.png"])
    assert.ok(withShot.includes("problem.png"))
    assert.ok(withShot.includes("wuli_solution"))
    assert.ok(withShot.includes("交互式解题网页"))
    assert.ok(withShot.includes("figures"))
    assert.ok(!withShot.includes("补充要求"))
    const withSaved = buildSolvePrompt("", ["problem.png"], ["C:\\proj\\.dsh\\wuli-attachments\\q.png"])
    assert.ok(withSaved.includes("C:\\proj\\.dsh\\wuli-attachments\\q.png"))
    assert.ok(withSaved.includes("figures[].path"))
    const withExtra = buildSolvePrompt("只算 2 问，保留 3 位有效数字", ["q3-1.png", "q3-2.png"])
    assert.ok(withExtra.includes("q3-1.png、q3-2.png"))
    assert.ok(withExtra.includes("补充要求：只算 2 问，保留 3 位有效数字"))
    assert.equal(isGuideRequest("只给思路"), true)
    assert.equal(isGuideRequest("先别给答案，谢谢"), true)
    assert.equal(isGuideRequest("只做第 2 问"), false)
    const guide = buildSolvePrompt("只给思路，先别给答案", ["q3.png"])
    assert.ok(guide.includes("q3.png"))
    assert.ok(guide.includes("引导模式"))
    assert.ok(guide.includes("不要生成完整解答网页"))
    const pathOnly = buildSolvePrompt("C:\\pics\\q3.png", [])
    assert.ok(pathOnly.includes("C:\\pics\\q3.png"))
    assert.ok(pathOnly.includes("read_image"))
    assert.ok(pathOnly.includes("wuli_solution"))
    assert.ok(!pathOnly.includes("我上传了题目截图"))
    const empty = buildSolvePrompt("   ", [])
    assert.ok(empty.includes("没有附上图片"))
    assert.ok(empty.includes("不要凭空猜题或解题"))
  })

  test("package.json / locale / docs / 图标等显示资源完整", async () => {
    const pkg = JSON.parse(await readFile(join(ROOT, "package.json"), "utf8"))
    assert.equal(pkg.name, "dsh-wuli-models")
    assert.equal(pkg.type, "module")
    assert.equal(pkg.exports["."], "./index.js")
    assert.equal(pkg.exports["./client"], "./lib/client.js")
    assert.equal(pkg.exports["./locale/*.json"], "./locale/*.json")
    assert.equal(pkg.exports["./icon"], "./icon.svg")
    assert.equal(pkg.dsh.bundle.patch, "./cordis.patch.yml")
    assert.equal(pkg.dsh.client.platform, "web")
    assert.ok(pkg.dsh.client.inject.includes("@deepseek-ai/dsh-client-ui-slots"))
    assert.ok(pkg.dsh.client.inject.includes("@deepseek-ai/dsh-client-ui-sidebar"))
    assert.ok(pkg.engines.dsh)
    for (const pattern of ["index.js", "lib/", "scripts/", "data/", "web/", "locale/*.json", "docs", "icon.svg", "cordis.patch.yml", "README.md"]) {
      assert.ok(pkg.files.includes(pattern), `files 缺少 ${pattern}`)
    }
    for (const f of [
      "index.js",
      "cordis.patch.yml",
      "icon.svg",
      "README.md",
      "locale/en.json",
      "locale/zh.json",
      "web/index.html",
      "lib/client.js",
      "lib/solutions.js",
      "lib/solution-page.js",
      "lib/question-page.js",
      "lib/coach.js",
    ]) {
      assert.ok(existsSync(join(ROOT, f)), `缺少文件 ${f}`)
    }
    const zh = JSON.parse(await readFile(join(ROOT, "locale/zh.json"), "utf8"))
    const en = JSON.parse(await readFile(join(ROOT, "locale/en.json"), "utf8"))
    for (const locale of [zh, en]) {
      assert.ok(locale.meta.title && locale.meta.description && locale.meta.detail)
      assert.ok(existsSync(join(ROOT, locale.meta.detail)), `缺少 ${locale.meta.detail}`)
      const detail = await readFile(join(ROOT, locale.meta.detail), "utf8")
      const lines = detail.trim().split("\n").filter(Boolean)
      assert.equal(lines.length, 1)
      const m = lines[0].match(/^!\[.+\]\((.+)\)$/)
      assert.ok(m, "DETAIL 必须恰好是一行图片")
      assert.ok(existsSync(join(ROOT, "docs", m[1])))
    }
    assert.ok(COACH_SKILL_NAME === "wuli-coach")
    assert.ok(existsSync(join(ROOT, "data", "models", "incline.json")))
    assert.ok(existsSync(join(ROOT, "lib", "coach.js")))
  })
})
