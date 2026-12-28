import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { after, before, describe, test } from "node:test"
import { fileURLToPath } from "node:url"
import { CATEGORIES, allTags, findModel, loadCatalog, loadCatalogSync, normalize, searchModels, shuffle } from "../lib/catalog.js"
import { COACH_SKILL_NAME, COMMANDS, buildCoachSkillContent } from "../lib/coach.js"
import { progressFile, readProgress, writeProgress } from "../lib/progress.js"
import { TOOL_DEFINITIONS, createHandlers } from "../lib/tools.js"

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const DATA_DIR = join(ROOT, "data")
const FIXED_NOW = () => new Date("2026-01-02T03:04:05.000Z")

let catalog
let projectDir
let handlers

const call = (name, input = {}) => handlers[name](input, { projectDir })

before(async () => {
  catalog = await loadCatalog(DATA_DIR)
  handlers = createHandlers({ catalog, now: FIXED_NOW })
  projectDir = await mkdtemp(join(tmpdir(), "wuli-dsh-test-"))
})

after(async () => {
  await rm(projectDir, { recursive: true, force: true })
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
  test("注册了 4 个工具且描述、参数契约齐全", () => {
    assert.deepEqual(
      TOOL_DEFINITIONS.map((t) => t.name),
      ["wuli_catalog", "wuli_card", "wuli_identify", "wuli_progress"],
    )
    for (const t of TOOL_DEFINITIONS) {
      assert.ok(t.description.length > 10)
      assert.equal(typeof t.parameters, "object")
    }
    assert.deepEqual(Object.keys(TOOL_DEFINITIONS[0].parameters).sort(), ["category", "query", "tag"])
    assert.equal(TOOL_DEFINITIONS[1].parameters.model.required, true)
    assert.equal(TOOL_DEFINITIONS[3].parameters.action.required, true)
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
    assert.ok(!out.includes("用 quiz"))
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
  test("wuli-coach 技能正文已适配 DSH 工具", () => {
    const content = buildCoachSkillContent("D:/demo/web/index.html")
    assert.ok(content.includes("ask_user_question"))
    assert.ok(content.includes("wuli_card"))
    assert.ok(content.includes(".dsh/wuli-progress.json"))
    assert.ok(content.includes("D:/demo/web/index.html"))
    assert.ok(!content.includes("{{WEB_PATH}}"))
    assert.ok(!content.includes("`quiz`"))
    assert.ok(!content.includes("svg-maker"))
  })

  test("三个命令：名称合法、描述非空、消息包含加载技能提示", () => {
    assert.deepEqual(COMMANDS.map((c) => c.name), ["wuli", "wuli-id", "wuli-progress"])
    for (const c of COMMANDS) {
      assert.match(c.name, /^[a-z0-9_-]+$/)
      assert.ok(c.description.length > 5)
      const { summary, text } = c.build("斜面")
      assert.ok(summary.length > 0)
      assert.ok(text.includes("wuli-coach"))
    }
    const idEm = COMMANDS[1].build("电磁学")
    assert.ok(idEm.text.includes('category: "electromagnetism"'))
    assert.ok(idEm.summary.includes("电磁学"))
    const idThermal = COMMANDS[1].build("热学")
    assert.ok(idThermal.text.includes('category: "thermal-optics-atom"'))
    assert.ok(COMMANDS[2].build("").text.includes('action: "get"'))
  })

  test("package.json / locale / docs / 图标等显示资源完整", async () => {
    const pkg = JSON.parse(await readFile(join(ROOT, "package.json"), "utf8"))
    assert.equal(pkg.name, "dsh-wuli-models")
    assert.equal(pkg.type, "module")
    assert.equal(pkg.exports["."], "./index.js")
    assert.equal(pkg.exports["./locale/*.json"], "./locale/*.json")
    assert.equal(pkg.exports["./icon"], "./icon.svg")
    assert.equal(pkg.dsh.bundle.patch, "./cordis.patch.yml")
    assert.ok(pkg.engines.dsh)
    for (const pattern of ["index.js", "lib/", "data/", "locale/*.json", "docs", "icon.svg", "cordis.patch.yml", "README.md"]) {
      assert.ok(pkg.files.includes(pattern), `files 缺少 ${pattern}`)
    }
    for (const f of ["index.js", "cordis.patch.yml", "icon.svg", "README.md", "locale/en.json", "locale/zh.json"]) {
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
