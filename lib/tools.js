import { CATEGORY_IDS, CATEGORIES, findModel, searchModels, shuffle } from "./catalog.js"
import { displayName, renderCard, renderCatalogList, renderIdentifyItem, renderProgress } from "./format.js"
import { LEVEL_LABEL, readProgress, writeProgress } from "./progress.js"

export const NAMESPACE = "wuli"

const OPTIONAL_STR = (description) => ({ type: "string", description })

/** DSH defineTool 参数契约（隐式对象根，required 标在属性上）。 */
export const TOOL_PARAMETERS = {
  wuli_catalog: {
    category: {
      type: "string",
      enum: [...CATEGORY_IDS],
      description: "分类：mechanics 力学 / electromagnetism 电磁学 / thermal-optics-atom 热学·光学·原子物理",
    },
    tag: OPTIONAL_STR("按标签过滤，如 牛顿第二定律、动量守恒、洛伦兹力"),
    query: OPTIONAL_STR("关键词，如 斜面、传送带、带电粒子、导轨"),
  },
  wuli_card: {
    model: { type: "string", required: true, description: "模型 id、名称或别名（如 incline / 斜面模型 / 板块）" },
  },
  wuli_identify: {
    model: OPTIONAL_STR("只出指向某个模型的识别题（模型 id）"),
    category: OPTIONAL_STR("只出某个分类的识别题（mechanics / electromagnetism / thermal-optics-atom）"),
    exclude: {
      type: "array",
      items: { type: "string" },
      description: "最近出过的题目 id，避免重复",
    },
  },
  wuli_progress: {
    action: {
      type: "string",
      enum: ["get", "mark", "recordIdentify", "reset"],
      required: true,
      description: "操作类型：get 查看 / mark 记录模型掌握等级 / recordIdentify 记录一次识别训练 / reset 清空",
    },
    model: OPTIONAL_STR("模型 id（mark / recordIdentify 必填）"),
    level: { type: "integer", enum: [1, 2, 3], description: "掌握等级：1 认得出来 / 2 会套用 / 3 能讲清" },
    note: OPTIONAL_STR("备注：薄弱点、错因等"),
    correct: { type: "boolean", description: "recordIdentify：是否答对（默认 true）" },
  },
}

export const TOOL_DEFINITIONS = [
  {
    name: "wuli_catalog",
    description:
      "检索高中物理模型库。可按分类(category)、标签(tag)、关键词(query)过滤，返回模型 id、名称、难度和一句话本质。讲任何模型前先用它或 wuli_card 定位。",
    parameters: TOOL_PARAMETERS.wuli_catalog,
  },
  {
    name: "wuli_card",
    description:
      "读取一个高中物理模型的完整卡片：识别特征、物理本质、核心规律、核心方程、标准步骤、变式、易错点、典型例题、关联模型。model 可传 id、模型名或别名（如 incline / 斜面 / 板块）。",
    parameters: TOOL_PARAMETERS.wuli_card,
  },
  {
    name: "wuli_identify",
    description:
      "取一道「模型识别」训练题：给出情境与 4 个模型选项，并附上正确答案、题眼和解析（仅供你批改用，出题时不要泄露）。可选参数 model / category / exclude。请用 ask_user_question 工具（或普通文字提问）把它出给学生。",
    parameters: TOOL_PARAMETERS.wuli_identify,
  },
  {
    name: "wuli_progress",
    description:
      "查询或记录高中物理模型的学习进度。action=get 查看；action=mark 记录/更新某个模型的掌握等级 level（1 认得出来 / 2 会套用 / 3 能讲清），可带 note；action=recordIdentify 记录一次识别训练结果（model 为正确答案模型 id，correct 为是否答对）。action=reset 清空进度。进度保存在当前工作目录的 .dsh/wuli-progress.json。",
    parameters: TOOL_PARAMETERS.wuli_progress,
  },
]

function optionalText(input, key) {
  const value = input[key]
  if (value === undefined || value === null) return undefined
  const text = String(value).trim()
  return text || undefined
}

function pickIdentify(catalog, input) {
  const modelId = optionalText(input, "model")
  const category = optionalText(input, "category")
  const exclude = Array.isArray(input.exclude) ? input.exclude.map(String) : []
  let pool = catalog.identify.filter((item) => {
    if (exclude.includes(item.id)) return false
    if (modelId && item.model !== modelId) return false
    if (category && catalog.models.find((m) => m.id === item.model)?.category !== category) return false
    return true
  })
  if (!pool.length && exclude.length) pool = catalog.identify.filter((item) => !modelId || item.model === modelId)
  if (!pool.length) pool = catalog.identify
  if (!pool.length) throw new Error("识别题库为空：请在 data/identify.json 中添加题目。")
  return pool[Math.floor(Math.random() * pool.length)]
}

/** 把选项顺序打乱，但保持正确答案可被读出（renderIdentifyItem 会按顺序重排字母）。 */
function shuffledItem(item) {
  const order = shuffle(item.options.map((_, i) => i))
  const options = order.map((i) => item.options[i])
  return { ...item, options }
}

/**
 * 创建四个 wuli_* 工具的处理函数。
 * 每个 handler 返回模型可读的 Markdown 字符串；projectDir 决定进度文件位置。
 */
export function createHandlers({ catalog, now = () => new Date() }) {
  return {
    wuli_catalog: async (input = {}, { projectDir }) => {
      const query = {}
      const category = optionalText(input, "category")
      if (category) query.category = category
      const tag = optionalText(input, "tag")
      if (tag) query.tag = tag
      const q = optionalText(input, "query")
      if (q) query.query = q
      const found = searchModels(catalog, query)
      const progress = await readProgress(projectDir)
      const header = `共 ${catalog.models.length} 个模型，匹配 ${found.length} 个：`
      return `${header}\n\n${renderCatalogList(found, progress)}\n\n用 \`wuli_card(model="<id>")\` 读取完整模型卡片。`
    },

    wuli_card: async (input = {}) => {
      const q = String(input.model ?? "").trim()
      if (!q) return "请提供 model（模型 id、名称或别名）。"
      const card = findModel(catalog, q)
      if (!card) {
        const names = catalog.models.map((m) => `${m.name}(${m.id})`).join("、")
        return `没有找到模型「${q}」。可用模型：${names}。可以先调用 wuli_catalog 检索。`
      }
      return renderCard(card, catalog)
    },

    wuli_identify: async (input = {}) => {
      const raw = pickIdentify(catalog, input)
      const item = shuffledItem(raw)
      const body = renderIdentifyItem(item, catalog, true)
      const options = item.options.map((id) => displayName(catalog, id))
      return [
        "下面是给**你**的教师版题目（含答案、题眼和解析），出题时不要泄露给学生。请优先用 `ask_user_question` 工具出单选题：",
        `- question 用「情境」原文（可以加一句「这主要是什么模型？」）`,
        `- options 依次为：${options.map((o) => `「${o}」`).join("、")}`,
        "- 调用后结束本回合等学生作答；学生答完后对照正确答案与题眼讲评",
        `- 批改后调用 \`wuli_progress\`（action: "recordIdentify"，model: "${item.model}"，correct: 学生是否答对）记录结果`,
        "- 若 `ask_user_question` 不可用，就用普通文字列出选项提问并等待回答",
        "",
        body,
      ].join("\n")
    },

    wuli_progress: async (input = {}, { projectDir }) => {
      const action = String(input.action ?? "get")
      const progress = await readProgress(projectDir)
      if (action === "get") return renderProgress(progress, catalog)
      const modelQuery = optionalText(input, "model")
      if (action === "reset") {
        const fresh = { learned: {}, identify: { attempts: 0, correct: 0, wrongModels: {} }, updatedAt: now().toISOString() }
        await writeProgress(projectDir, fresh)
        return "已清空学习进度。"
      }
      if (action === "mark") {
        if (!modelQuery) return "mark 需要提供 model（模型 id）。"
        const card = findModel(catalog, modelQuery)
        if (!card) return `没有找到模型「${modelQuery}」，请先用 wuli_catalog 查 id。`
        const level = Number(input.level)
        if (![1, 2, 3].includes(level)) return "mark 需要提供 level：1、2 或 3。"
        const note = optionalText(input, "note")
        progress.learned[card.id] = { level, ...(note ? { note } : {}), at: now().toISOString() }
        progress.updatedAt = now().toISOString()
        await writeProgress(projectDir, progress)
        return `已记录：**${card.name}** → ${LEVEL_LABEL[level]}${note ? `（${note}）` : ""}\n\n${renderProgress(progress, catalog)}`
      }
      if (action === "recordIdentify") {
        if (!modelQuery) return "recordIdentify 需要提供 model（正确答案的模型 id）。"
        const card = findModel(catalog, modelQuery)
        const correct = input.correct !== false
        progress.identify.attempts += 1
        if (correct) progress.identify.correct += 1
        else if (card) progress.identify.wrongModels[card.id] = (progress.identify.wrongModels[card.id] ?? 0) + 1
        progress.updatedAt = now().toISOString()
        await writeProgress(projectDir, progress)
        const rate = Math.round((progress.identify.correct / progress.identify.attempts) * 100)
        return `已记录识别训练：${correct ? "答对 ✅" : `答错 ❌（正确答案：${card?.name ?? modelQuery}）`}。累计 ${progress.identify.correct}/${progress.identify.attempts}（${rate}%）。`
      }
      return `未知 action：${action}。可用：get、mark、recordIdentify、reset。`
    },
  }
}

export { CATEGORIES }
