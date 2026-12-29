import { existsSync } from "node:fs"
import { mkdir, writeFile } from "node:fs/promises"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { boundContextSummary, createUserMessage } from "@deepseek-ai/dsh-llm"
import { defineTool } from "@deepseek-ai/dsh-tools"
import {
  COACH_BOOTSTRAP,
  COACH_SKILL_DESCRIPTION,
  COACH_SKILL_NAME,
  COACH_SKILL_WHEN_TO_USE,
  COMMANDS,
  buildCoachSkillContent,
} from "./lib/coach.js"
import { loadCatalogSync } from "./lib/catalog.js"
import { TOOL_DEFINITIONS, createHandlers } from "./lib/tools.js"

const PLUGIN_DIR = dirname(fileURLToPath(import.meta.url))
const DATA_DIR = join(PLUGIN_DIR, "data")

/** 交互式演示网页：优先用插件自带的 web/，兼容本地开发布局的上级目录 web/。 */
const BUNDLED_WEB = join(PLUGIN_DIR, "web", "index.html")
const DEMO_PAGE = existsSync(BUNDLED_WEB) ? BUNDLED_WEB : resolve(PLUGIN_DIR, "..", "web", "index.html")

/** DSH 插件显示/诊断名。 */
export const name = "dsh-wuli-models"

/** 宿主提供的服务；全部由 DSH 自身解析，插件包不携带 @deepseek-ai/* 依赖。 */
export const inject = ["tools", "commands", "skills", "systemPrompt"]

/** 来源标记：让命令/技能注入的消息与普通用户消息可区分（同 DVS 的 notice 形态）。 */
const SOURCE_KIND = "wuli-models"

const IMAGE_EXT = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
}

function noticeMessage(summary, text, attachments = []) {
  return createUserMessage({
    content: [{ type: "text", text }, ...attachments],
    source: { kind: SOURCE_KIND, form: "notice", summary: boundContextSummary(summary) },
  })
}

/**
 * 把随命令提交的图片附件落盘到 <项目>/.dsh/wuli-attachments/，
 * 这样模型可以把真实文件路径传给 wuli_question / wuli_solution 的 figures[].path。
 * 失败不影响主流程（附件块仍随消息发给模型）。
 */
async function saveAttachmentImages(ctx, attachments, projectDir, now) {
  const savedPaths = []
  let store
  try {
    store = typeof ctx.get === "function" ? ctx.get("attachments") : undefined
  } catch {
    store = undefined
  }
  if (!store || typeof store.readImage !== "function") return savedPaths
  const dir = join(projectDir, ".dsh", "wuli-attachments")
  const stamp = now().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15)
  let index = 0
  for (const block of attachments) {
    if (!block || block.type !== "image" || !block.attachment) continue
    index += 1
    try {
      const ref = block.attachment
      const stored = await store.readImage(ref)
      const ext = IMAGE_EXT[ref.mediaType] ?? "png"
      await mkdir(dir, { recursive: true })
      let file = join(dir, `${stamp}-${index}.${ext}`)
      for (let n = 2; existsSync(file); n += 1) file = join(dir, `${stamp}-${index}-${n}.${ext}`)
      await writeFile(file, Buffer.from(stored.data))
      savedPaths.push(file)
    } catch {
      // 尽力而为：未落盘时模型仍可看到图片附件并自行画内联 SVG
    }
  }
  return savedPaths
}

export function apply(ctx, _config = {}) {
  let catalog
  try {
    catalog = loadCatalogSync(DATA_DIR)
  } catch (error) {
    throw new Error(`dsh-wuli-models 读取模型数据失败（${DATA_DIR}）：${error instanceof Error ? error.message : String(error)}`)
  }
  if (!catalog.models.length) {
    throw new Error(`dsh-wuli-models 模型库为空：请检查 ${join(DATA_DIR, "models")}`)
  }

  const now = () => new Date()
  const handlers = createHandlers({ catalog, now, webPath: DEMO_PAGE })
  const projectDirOf = (agent) => agent?.session?.header?.cwd ?? process.cwd()

  // 1) 六个模型库工具：wuli_catalog / wuli_card / wuli_identify / wuli_question / wuli_solution / wuli_progress
  for (const definition of TOOL_DEFINITIONS) {
    ctx.tools.register(
      defineTool({
        name: definition.name,
        description: definition.description,
        parameters: definition.parameters,
        output: {
          schema: { type: "string" },
          render: (_args, value) => [{ type: "text", text: value }],
        },
        async execute(args, exec) {
          return handlers[definition.name](args ?? {}, { projectDir: projectDirOf(exec?.agent) })
        },
      }),
    )
  }

  // 2) 四个斜杠命令：/wuli、/wuli-id、/wuli-solve、/wuli-progress
  //    命令的 handler 只负责把教练指令以 notice 消息 steer 给当前 agent，下一回合由模型执行。
  for (const command of COMMANDS) {
    ctx.commands.register({
      name: command.name,
      description: command.description,
      ...(command.input ? { input: command.input } : {}),
      handler: async (invocation) => {
        try {
          const args = String(invocation.rawInput ?? "").trim()
          const attachments = Array.isArray(invocation.attachments) ? invocation.attachments : []
          const fileNames = attachments
            .map((block) => (block?.type === "image" ? block.attachment?.name ?? "题目截图" : block?.attachment?.name ?? "附件"))
            .filter(Boolean)
          const projectDir = projectDirOf(invocation.agent)
          const savedPaths = attachments.length ? await saveAttachmentImages(ctx, attachments, projectDir, now) : []
          const { summary, text } = command.build(args, fileNames, savedPaths)
          invocation.agent.steer(noticeMessage(summary, text, attachments))
          return { kind: "success", text: `已交给物理模型教练：${summary}。模型回复稍后出现在对话里。` }
        } catch (error) {
          return { kind: "error", text: `wuli 命令执行失败：${error instanceof Error ? error.message : String(error)}` }
        }
      },
    })
  }

  // 3) 教练技能：教学铁律、流程、解题/出题网页流程、模型识别训练与工具用法。
  ctx.skills.register({
    name: COACH_SKILL_NAME,
    description: COACH_SKILL_DESCRIPTION,
    whenToUse: COACH_SKILL_WHEN_TO_USE,
    source: "custom",
    content: buildCoachSkillContent(DEMO_PAGE),
  })

  // 4) 极短的全局系统提示词引导：遇到物理模型学习/物理解题或 wuli_* 工具时先加载 wuli-coach 技能。
  ctx.systemPrompt.section({
    name: "wuli-models:coach",
    order: 900,
    text: COACH_BOOTSTRAP,
  })
}
