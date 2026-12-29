/**
 * Builds lib/client.js from scripts/client-template.js and data/models/*.json.
 *
 * Run after editing the template or model data:
 *   node scripts/build-client.mjs
 *
 * The generated bundle is plain browser JS (no dependencies) wrapped in the
 * DSH client module loader registration format; it is committed because DSH
 * serves lib/client.js directly (there is no build step at install time).
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { CATEGORIES, loadCatalogSync } from "../lib/catalog.js"

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..")
export const TEMPLATE_PATH = join(ROOT, "scripts", "client-template.js")
export const CLIENT_PATH = join(ROOT, "lib", "client.js")
const DATA_MARKER = "/*__WULI_CLIENT_DATA__*/null"

/** Compact catalog data embedded in the browser bundle (everything the panel renders). */
export function buildClientData(dataDir = join(ROOT, "data")) {
  const catalog = loadCatalogSync(dataDir)
  return {
    categories: CATEGORIES.map((category) => ({ id: category.id, name: category.name, icon: category.icon })),
    identifyCount: catalog.identify.length,
    models: catalog.models.map((model) => ({
      id: model.id,
      name: model.name,
      en: model.en,
      aliases: model.aliases,
      category: model.category,
      chapter: model.chapter,
      tags: model.tags,
      difficulty: model.difficulty,
      summary: model.summary,
      recognize: model.recognize,
      essence: model.essence,
      laws: model.laws,
      equations: model.equations,
      steps: model.steps,
      variants: model.variants,
      pitfalls: model.pitfalls,
      example: model.example,
      related: model.related,
    })),
  }
}

/** Renders the complete lib/client.js text from the template and the catalog data. */
export function buildClientBundle(templatePath = TEMPLATE_PATH, dataDir = join(ROOT, "data")) {
  const template = readFileSync(templatePath, "utf8")
  if (!template.includes(DATA_MARKER)) {
    throw new Error(`client template is missing the data marker ${DATA_MARKER}`)
  }
  const json = JSON.stringify(buildClientData(dataDir))
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029")
  return template.replace(DATA_MARKER, () => json)
}

const invokedDirectly =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (invokedDirectly) {
  const output = buildClientBundle()
  mkdirSync(dirname(CLIENT_PATH), { recursive: true })
  writeFileSync(CLIENT_PATH, output, "utf8")
  const sizeKb = (Buffer.byteLength(output, "utf8") / 1024).toFixed(1)
  console.log(`wrote ${CLIENT_PATH} (${sizeKb} KB)`)
}
