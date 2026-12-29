import { existsSync } from "node:fs"
import { join } from "node:path"
import { CATEGORY_IDS, CATEGORIES, findModel, searchModels, shuffle } from "./catalog.js"
import { displayName, renderCard, renderCatalogList, renderIdentifyItem, renderProgress } from "./format.js"
import { LEVEL_LABEL, readProgress, writeProgress } from "./progress.js"
import { writeQuestionPage } from "./question-page.js"
import { SolutionValidationError, writeSolutionPage } from "./solutions.js"

export const NAMESPACE = "wuli"

const OPTIONAL_STR = (description) => ({ type: "string", description })
const REQUIRED_STR = (description) => ({ type: "string", required: true, description })

/** wuli_question / wuli_solution 共用的题图参数：文字与网页里的题图都必须从这里带进去。 */
const FIGURES_SCHEMA = {
  type: "array",
  description:
    "题图列表（最多 6 张，缺省或省略）：**题目涉及图示时必须提供**（题干出现「如图 / 图中 / 图甲 / 装置图 / 电路图 / 图像」等，或题目依赖图形）：每张图传 path、svg、src 三者之一，图片会被读入并内联到网页（离线可用）。不能只写「如图所示」的文字描述而不给图，否则校验不通过。",
  items: {
    type: "object",
    properties: {
      path: OPTIONAL_STR("本地图片文件路径（绝对路径，或相对项目目录）：如学生发来的截图、自己画好的 PNG"),
      svg: OPTIONAL_STR("完整的 <svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 420 280\">…</svg> 源码：自己画示意图时直接传"),
      src: OPTIONAL_STR("现成的 data:image/... URI（一般不用，优先 path 或 svg）"),
      caption: OPTIONAL_STR("图注，如「图甲」「斜面与物块示意图」"),
      alt: OPTIONAL_STR("图片替代文字（默认取 caption 或「题图」）"),
    },
    additionalProperties: false,
  },
}

const SVG_TIP =
  "画 SVG 示意图的要求：白底（或透明底）、深色线、viewBox 留边距；线宽 2~3、字号 ≥ 16；标全字母（A、B、O…）、角度、长度、速度/力方向箭头；几何关系必须与题目一致，不能多画或漏画题目给出的条件。"

const STEPS_SCHEMA = {
  type: "array",
  description: "把解题过程拆成 3~8 个台阶（如：读题与建模 → 受力/过程分析 → 分过程列方程 → 代入求解 → 检验）",
  items: {
    type: "object",
    properties: {
      title: REQUIRED_STR("这一步要做什么（如「受力分析与正交分解」）"),
      body: REQUIRED_STR("这一步的思路与推导过程（纯文本，可用换行、**粗体**、`代码`；公式用 Unicode）"),
      formula: OPTIONAL_STR("这一步的核心方程（Unicode 纯文本，如 f = μN = μmg cosθ）"),
      hint: OPTIONAL_STR("给学生的提示：只点方向、不给答案（如「想想垂直斜面方向是否平衡？」）"),
      quiz: {
        type: "object",
        description: "可选：这一步的自测题（每步至多 1 题，放在关键决策点）",
        additionalProperties: false,
        properties: {
          question: REQUIRED_STR("自测题干"),
          options: {
            type: "array",
            required: true,
            items: { type: "string" },
            description: "2~4 个选项（纯文本）",
          },
          answer: REQUIRED_STR("正确答案：必须与 options 中某一项的文本完全相同"),
          explanation: OPTIONAL_STR("答案解析（学生作答后显示）"),
        },
      },
    },
    additionalProperties: false,
  },
}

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
  wuli_question: {
    title: OPTIONAL_STR("一句话题目名（可选；不传就用题干开头）"),
    question: REQUIRED_STR("题目正文（逐字题干，含设问；公式用 Unicode 纯文本；只支持换行、**粗体**、`代码`）"),
    figures: FIGURES_SCHEMA,
    given: {
      type: "array",
      items: { type: "string" },
      description: "已知量清单（可选，每条带符号、数值和单位）",
    },
    options: {
      type: "array",
      items: { type: "string" },
      description: "选择题选项（可选，2~8 项，只写选项文字，不标答案；纯问答题不要传）",
    },
    open: { type: "boolean", description: "生成后是否自动用默认浏览器打开，默认 true；仅当学生明确说不要打开时传 false" },
  },
  wuli_solution: {
    title: REQUIRED_STR("一句话题目名（可带模型名，如「斜面 + 传送带：求物块滑到 B 端的速度」）"),
    problem: REQUIRED_STR("逐字转录后的完整题干（含已知量、设问；公式用 Unicode 纯文本；图形由 figures 提供，正文不要只写「如图所示」而省略图）"),
    figures: FIGURES_SCHEMA,
    given: {
      type: "array",
      items: { type: "string" },
      description: "已知量清单（每条带符号、数值和单位，如「m = 1 kg」）",
    },
    models: {
      type: "array",
      items: { type: "string" },
      description: "本题用到的模型 id 或名称（来自 wuli_catalog / wuli_card，如 \"incline\"、\"conveyor-belt\"）",
    },
    steps: STEPS_SCHEMA,
    answer: REQUIRED_STR("最终答案（按设问逐条给出，带单位和方向）"),
    verify: OPTIONAL_STR("检验：用极限、量纲、数量级或特殊值检验结果"),
    pitfalls: {
      type: "array",
      items: { type: "string" },
      description: "本题对应的 1~3 条模型易错点（取自卡片 pitfalls）",
    },
    next: OPTIONAL_STR("下一步建议（可选，如「可以再用 ask_user_question 做一道同模型变式」）"),
    open: { type: "boolean", description: "生成后是否自动用默认浏览器打开，默认 true；仅当学生明确说不要打开时传 false" },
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
    name: "wuli_question",
    description:
      "把一道要学生作答的题目生成为离线「题目卡」网页并在浏览器打开：题干 + 题图 + 已知量 + 选项（如有），**只有题目、不含答案与解析**；写入 <项目>/.dsh/wuli-questions/。**只要题目涉及图示（如图、图中、图甲、装置图、电路图、图像等），出题时必须调用它把图带出来，不能只在聊天里写「如图所示」**：figures 传图片路径 path、内联 SVG 源码 svg（自己画）或 data URI src，图片会内联进网页，离线可用。" +
      SVG_TIP +
      " 无图示的纯文字题不必用它（直接用 ask_user_question 或文字出题）；涉及图示的题不要只靠 ask_user_question 出题（它显示不了图）。同一道题等学生作答后再用 wuli_solution 生成解答网页，figures 传同一组图。",
    parameters: TOOL_PARAMETERS.wuli_question,
  },
  {
    name: "wuli_solution",
    description:
      "把一道物理题的解答生成为离线可用的交互式解题网页：分步解锁、每步可先看提示/做自测再展开推导、完成全部步骤后解锁最终答案、检验与易错点；写入 <项目>/.dsh/wuli-solutions/ 并用默认浏览器打开。**每次出题或解题的解答都必须调用它生成交互式网页**（学生发来的题、你出的典型例题/变式题/随堂计算题都一样），不要只在聊天里贴完整解答。**题目涉及图示时必须用 figures 带图**（图片文件路径 path、内联 SVG 源码 svg 或 data URI src，会内联进网页）：题干出现「如图 / 图中 / 图甲 / 装置图 / 电路图 / 图像」等却没有给图，校验会失败；学生发来的截图题把原图路径或图片文件传进 figures，自己出的题直接画 SVG 传 svg。" +
      SVG_TIP +
      " steps 拆成 3~8 步；标题/正文/公式用纯文本，只支持换行、**粗体**、`代码`，公式写 Unicode（如 v = √(2gh)、E = BLv），不要用 LaTeX、Markdown 表格或正文图片（题图走 figures）；quiz.answer 必须与 options 中某一项完全相同；models 填 wuli_catalog / wuli_card 里的模型 id 或名称。",
    parameters: TOOL_PARAMETERS.wuli_solution,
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
 * 创建六个 wuli_* 工具的处理函数。
 * 每个 handler 返回模型可读的 Markdown 字符串；projectDir 决定进度/网页文件位置。
 */
export function createHandlers({ catalog, now = () => new Date(), webPath, openFile } = {}) {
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

    wuli_question: async (input = {}, { projectDir }) => {
      try {
        const result = await writeQuestionPage(input, {
          projectDir,
          now,
          ...(openFile ? { openFile } : {}),
          open: input.open !== false,
        })
        const lines = [
          `✅ 已生成题目卡网页：**${result.title}**`,
          `- 题图：${result.figures ? `${result.figures} 张（已内联到网页，离线可用）` : "无（纯文字题）"}`,
          `- 文件：\`${result.file}\``,
          `- 链接：[打开题目卡](${result.fileUrl})`,
          result.opened
            ? "- 浏览器：已自动用默认浏览器打开"
            : `- 浏览器：未能自动打开${result.openError ? `（${result.openError}）` : ""}，请把文件路径告诉学生手动打开`,
          "",
          "接下来：在回复里原样给出题目文字（选择题给出选项），并附上题目卡链接（学生打开就能看到题图）；不要泄露解析、答案，也不要提前给出解题网页。学生作答、说不会或要求看解析后，再用 wuli_solution 生成这道题的交互式解题网页，figures 传同一组题图。",
        ]
        return lines.join("\n")
      } catch (error) {
        if (error instanceof SolutionValidationError) {
          return [
            "题目卡网页未生成：出题数据有误，请修正后重新调用 `wuli_question`。",
            ...error.issues.map((issue) => `- ${issue}`),
          ].join("\n")
        }
        return `生成题目卡网页失败：${error instanceof Error ? error.message : String(error)}`
      }
    },

    wuli_solution: async (input = {}, { projectDir }) => {
      const projectWeb = join(projectDir, "web", "index.html")
      const webIndexPath = existsSync(projectWeb) ? projectWeb : webPath
      try {
        const result = await writeSolutionPage(input, {
          projectDir,
          catalog,
          now,
          ...(webIndexPath ? { webIndexPath } : {}),
          ...(openFile ? { openFile } : {}),
          open: input.open !== false,
        })
        const lines = [
          `✅ 已生成交互式解题网页：**${result.title}**`,
          `- 内容：${result.steps} 个步骤、${result.quizzes} 道内嵌自测题${result.figures ? `、${result.figures} 张题图` : ""}`,
          `- 文件：\`${result.file}\``,
          `- 链接：[打开交互式解题网页](${result.fileUrl})`,
          result.opened
            ? "- 浏览器：已自动用默认浏览器打开"
            : `- 浏览器：未能自动打开${result.openError ? `（${result.openError}）` : ""}，请把文件路径告诉学生手动打开`,
        ]
        if (result.warnings.length) {
          lines.push("", "提示（页面里已按普通标签处理）：", ...result.warnings.map((w) => `- ${w}`))
        }
        lines.push(
          "",
          "接下来：在回复里用 2~4 行简述本题属于什么模型、关键方程和最终答案，并把上面的链接（或文件路径）原样发给学生，告诉学生按「开始解题」一步步解锁。不要把完整解答全文再贴进聊天；即使学生要求文字版，也先给出网页链接，再在聊天里补充简要的分步讲解。",
        )
        return lines.join("\n")
      } catch (error) {
        if (error instanceof SolutionValidationError) {
          return [
            "交互式解题网页未生成：解答数据有误，请修正后重新调用 `wuli_solution`。",
            ...error.issues.map((issue) => `- ${issue}`),
          ].join("\n")
        }
        return `生成交互式解题网页失败：${error instanceof Error ? error.message : String(error)}`
      }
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
