import { readdirSync, readFileSync } from "node:fs"
import { readdir, readFile } from "node:fs/promises"
import { join } from "node:path"

export const CATEGORIES = [
  { id: "mechanics", name: "力学", icon: "⚙️" },
  { id: "electromagnetism", name: "电磁学", icon: "⚡" },
  { id: "thermal-optics-atom", name: "热学 · 光学 · 原子物理", icon: "🌡️" },
]

export const CATEGORY_IDS = CATEGORIES.map((c) => c.id)

/** 同步读取 data/models/*.json 与 data/identify.json（插件 apply 阶段使用）。 */
export function loadCatalogSync(dataDir) {
  const modelsDir = join(dataDir, "models")
  const files = readdirSync(modelsDir)
    .filter((name) => name.endsWith(".json"))
    .sort()
  const models = files.map((file) => JSON.parse(readFileSync(join(modelsDir, file), "utf8")))
  let identify = []
  try {
    identify = JSON.parse(readFileSync(join(dataDir, "identify.json"), "utf8"))
  } catch (error) {
    if (error.code !== "ENOENT") throw error
  }
  return { models, identify }
}

/** 异步读取（测试或脚本使用）。 */
export async function loadCatalog(dataDir) {
  const modelsDir = join(dataDir, "models")
  const files = (await readdir(modelsDir)).filter((name) => name.endsWith(".json")).sort()
  const models = []
  for (const file of files) {
    models.push(JSON.parse(await readFile(join(modelsDir, file), "utf8")))
  }
  let identify = []
  try {
    identify = JSON.parse(await readFile(join(dataDir, "identify.json"), "utf8"))
  } catch (error) {
    if (error.code !== "ENOENT") throw error
  }
  return { models, identify }
}

export function normalize(text) {
  return String(text)
    .toLowerCase()
    .replace(/[\s·・\-_—()（）【】\[\]「」《》"'“”‘’]/g, "")
}

/** Finds a model by id, exact name, alias, or fuzzy keyword. */
export function findModel(catalog, query) {
  const q = normalize(query)
  if (!q) return undefined
  const exact = catalog.models.find((m) => normalize(m.id) === q || normalize(m.name) === q)
  if (exact) return exact
  // 多个模型共享同一别名时（如「光电效应」），优先名称更短、更专门的那个
  const byAlias = catalog.models
    .filter((m) => m.aliases.some((a) => normalize(a) === q))
    .sort((a, b) => a.name.length - b.name.length)
  if (byAlias.length) return byAlias[0]
  const partial = catalog.models.find(
    (m) =>
      normalize(m.id).includes(q) ||
      normalize(m.name).includes(q) ||
      normalize(m.name).includes(q.replace(/模型$/, "")) ||
      m.aliases.some((a) => normalize(a).includes(q) || q.includes(normalize(a))),
  )
  if (partial) return partial
  return catalog.models.find((m) =>
    [...m.tags, ...m.aliases, m.name, m.summary].some((t) => normalize(t).includes(q)),
  )
}

export function searchModels(catalog, input = {}) {
  const q = input.query ? normalize(input.query) : ""
  const tag = input.tag ? normalize(input.tag) : ""
  return catalog.models.filter((m) => {
    if (input.category && m.category !== input.category) return false
    if (tag && !m.tags.some((t) => normalize(t).includes(tag))) return false
    if (!q) return true
    const haystack = [m.id, m.name, m.en ?? "", ...m.aliases, ...m.tags, m.summary, m.chapter, ...m.recognize]
    return haystack.some((t) => normalize(t).includes(q))
  })
}

export function categoryName(id) {
  return CATEGORIES.find((c) => c.id === id)?.name ?? id
}

export function allTags(catalog) {
  const counts = new Map()
  for (const m of catalog.models) for (const t of m.tags) counts.set(t, (counts.get(t) ?? 0) + 1)
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh")).map(([t]) => t)
}

/** Shuffles a copy with an optional RNG (for tests). */
export function shuffle(items, rng = Math.random) {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}
