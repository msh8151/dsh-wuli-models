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
const DEMO_PAGE = resolve(PLUGIN_DIR, "..", "web", "index.html")

/** DSH 插件显示/诊断名。 */
export const name = "dsh-wuli-models"

/** 宿主提供的服务；全部由 DSH 自身解析，插件包不携带 @deepseek-ai/* 依赖。 */
export const inject = ["tools", "commands", "skills", "systemPrompt"]

/** 来源标记：让命令/技能注入的消息与普通用户消息可区分（同 DVS 的 notice 形态）。 */
const SOURCE_KIND = "wuli-models"

function noticeMessage(summary, text) {
  return createUserMessage({
    content: [{ type: "text", text }],
    source: { kind: SOURCE_KIND, form: "notice", summary: boundContextSummary(summary) },
  })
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

  const handlers = createHandlers({ catalog, now: () => new Date() })
  const projectDirOf = (exec) => exec?.agent?.session?.header?.cwd ?? process.cwd()

  // 1) 四个模型库工具：wuli_catalog / wuli_card / wuli_identify / wuli_progress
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
          return handlers[definition.name](args ?? {}, { projectDir: projectDirOf(exec) })
        },
      }),
    )
  }

  // 2) 三个斜杠命令：/wuli、/wuli-id、/wuli-progress
  //    命令的 handler 只负责把教练指令以 notice 消息 steer 给当前 agent，下一回合由模型执行。
  for (const command of COMMANDS) {
    ctx.commands.register({
      name: command.name,
      description: command.description,
      ...(command.input ? { input: command.input } : {}),
      handler: (invocation) => {
        try {
          const args = String(invocation.rawInput ?? "").trim()
          const { summary, text } = command.build(args)
          invocation.agent.steer(noticeMessage(summary, text))
          return { kind: "success", text: `已交给物理模型教练：${summary}。模型回复稍后出现在对话里。` }
        } catch (error) {
          return { kind: "error", text: `wuli 命令执行失败：${error instanceof Error ? error.message : String(error)}` }
        }
      },
    })
  }

  // 3) 教练技能：教学铁律、流程、模型识别训练与工具用法。
  ctx.skills.register({
    name: COACH_SKILL_NAME,
    description: COACH_SKILL_DESCRIPTION,
    whenToUse: COACH_SKILL_WHEN_TO_USE,
    source: "custom",
    content: buildCoachSkillContent(DEMO_PAGE),
  })

  // 4) 极短的全局系统提示词引导：遇到物理模型学习或 wuli_* 工具时先加载 wuli-coach 技能。
  ctx.systemPrompt.section({
    name: "wuli-models:coach",
    order: 900,
    text: COACH_BOOTSTRAP,
  })
}
