# dsh-wuli-models · 高中物理模型教练（DeepSeek Harness 插件）

面向 **DeepSeek Harness（DSH）** 的宿主 + 界面插件：为 DSH 装上 29 个高中物理经典模型卡片、44 道模型识别题、交互式演示网页和一套 AI 教练教学流程，并在 DSH 侧边栏提供一个「物理模型」浏览面板。离线运行、不联网、自带全部模型数据与演示资源。

- 适用 DSH：`>=0.3.0-rc.1 <0.4.0`（已在 `0.3.0-rc.5` 验证）
- 6 个工具：`wuli_catalog`、`wuli_card`、`wuli_identify`、`wuli_question`、`wuli_solution`、`wuli_progress`
- 4 个斜杠命令：`/wuli`、`/wuli-id`、`/wuli-solve`、`/wuli-progress`
- 1 个教学技能：`wuli-coach`（系统提示词只注入一小段加载引导）
- 1 个侧边栏面板：**物理模型**（`wuli-models`），可离线搜索、按分类筛选、查看完整模型卡片，并一键把 `/wuli` 等指令填进新对话的输入框
- 学习进度按项目独立保存在 `<项目>/.dsh/wuli-progress.json`
- 题目卡与交互式解题网页写入 `<项目>/.dsh/wuli-questions/`、`<项目>/.dsh/wuli-solutions/`，并自动用默认浏览器打开

## 安装

先完全退出 DeepSeek Harness Desktop，再在 PowerShell 中执行（把 `desktop` 换成你要安装的 profile 名）。`dsh` 通常位于 `C:\Users\admin\AppData\Local\Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd`，已加入 PATH 时可直接运行。

### 方式 A：从 GitHub 安装（推荐）

```powershell
dsh plugin --profile desktop add "https://codeload.github.com/msh8151/dsh-wuli-models/tar.gz/refs/heads/main"
```

本机可直接访问 `github.com` 时，也可以简写为 `github:msh8151/dsh-wuli-models`。

### 方式 B：本地目录 / `link:` 安装

从 GitHub 下载 ZIP 并解压，或 `git clone https://github.com/msh8151/dsh-wuli-models.git` 后：

```powershell
dsh plugin --profile desktop add "link:<dsh-wuli-models 目录的绝对路径>"
```

也可以在 DeepSeek Harness 的 **Plugins → Add plugin** 中选择本插件所在目录。

安装后重新打开 Harness，在 **Plugins** 中应看到「高中物理模型教练 / Physics Model Coach」，且 `wuli-models` 行为启用状态；同时**侧边栏**会出现一个带原子图标的「物理模型」入口（点击即可打开模型浏览面板）。

## 验证

安装后**新建一个会话**（旧会话不会自动获得新工具），然后试：

- 点击侧边栏的「物理模型」：面板应显示 29 张模型卡片、4 个快捷入口、搜索框与分类筛选；点开任意卡片可看模型本质、方程、步骤、变式、易错点与典型例题
- 面板里的快捷入口 / 卡片按钮（如「让教练讲解」「出识别题考我」）会把对应 `/wuli` 指令填进新对话的输入框，按 Enter 发送即可
- 输入 `/wuli` 或 `/wuli 斜面模型`
- 输入 `/wuli-id` 或 `/wuli-id 电磁学`
- 输入 `/wuli-solve`（在输入框粘贴/拖入题目截图，或输入图片路径/题干）
- 输入 `/wuli-progress`
- 直接说「教我斜面模型」或贴一道物理题，模型应加载 `wuli-coach` 技能并调用 `wuli_*` 工具

也可以在插件目录运行自带测试（只需要 Node 24+，不依赖 DSH 运行时）：

```powershell
node --test test/*.test.mjs
```

## 包含内容

| 类型 | 内容 |
|---|---|
| 工具 | `wuli_catalog`（检索模型库）、`wuli_card`（读完整模型卡片）、`wuli_identify`（取一道识别题·教师版）、`wuli_question`（生成带图题目卡网页）、`wuli_solution`（生成交互式解题网页）、`wuli_progress`（查/记学习进度） |
| 侧边栏面板 | `lib/client.js` 注册到 DSH 侧边栏（`sidebar.panellist`，id `wuli-models`，order 20）与主面板（`main` key `wuli-models`）：内嵌 29 个模型卡片（不联网、不依赖宿主 HTTP 路由，桌面版 `file://` 同样可用），支持搜索、分类筛选、模型详情分栏（概览 / 方程与步骤 / 变式与易错 / 典型例题）、关联模型跳转，以及打开新对话并预填指令的快捷按钮 |
| 斜杠命令 | `/wuli [模型或章节]`、`/wuli-id [分类]`、`/wuli-solve [要求/题干/图片路径]`（支持随命令附带图片）、`/wuli-progress` |
| 技能 | `wuli-coach`：教学铁律、四步教学流程（探测水平 → 制定计划 → 逐模型讲解 → 记录进度）、解题与出题网页流程、模型识别训练流程、工具速查 |
| 系统提示词 | 一小段引导：物理模型学习、物理解题或准备调用 `wuli_*` 时先加载 `wuli-coach` 技能，无关任务不加载长提示词 |
| 模型数据 | `data/models/*.json`（29 个模型）+ `data/identify.json`（44 道识别题），全部随插件打包 |
| 交互演示 | `web/`（浏览器打开 `web/index.html` 离线可用：斜面、平抛、转盘、竖直圆周、碰撞、传送带、板块、电场偏转、磁场圆周、单杠导轨） |
| 题目卡 / 解题网页 | `<项目>/.dsh/wuli-questions/`、`<项目>/.dsh/wuli-solutions/`（单文件 HTML，离线可用，进度存浏览器 localStorage） |
| 学习进度 | 每个项目独立：`<当前工作目录>/.dsh/wuli-progress.json` |
| 显示资源 | `locale/zh.json`、`locale/en.json`、`icon.svg`、`docs/DETAIL*.md` + `docs/preview.svg` |

## 使用方式

- 侧边栏「物理模型」：不用先想好指令，直接在面板里搜索或按分类浏览模型；卡片里浓缩了识别特征、物理本质、核心规律、方程、标准步骤、常见变式、易错点和典型例题，点「让教练讲解」或「出识别题考我」会打开新对话并把 `/wuli 模型名`、`/wuli-id …` 填进输入框。面板顶部还有「模型讲解 / 模型识别训练 / 题目求解 / 学习进度」四个快捷入口。
- `/wuli 斜面模型`：教练先查历史进度，再用 `ask_user_question` 探测水平，制定计划后逐个模型讲解；出的例题、变式题、随堂计算题在作答或不会后用 `wuli_solution` 生成交互式解题网页。
- `/wuli-id 电磁学`：按分类抽模型识别题，每次一道单选题，答完讲评题眼并记录结果。
- `/wuli-solve`：在输入框粘贴或拖入题目截图后发送（也可给图片路径或题干）；教练逐字转录题干、识别模型并调用卡片，最终用 `wuli_solution` 生成交互式解题网页。要求「只给思路 / 先别给答案」时进入引导模式，只给模型名和第一步提示。
- `/wuli-progress`：查看已学模型、掌握等级与识别训练薄弱项，并给出下一步建议。
- 也可以直接用自然语言提问，例如「教我传送带模型」「考考我板块模型」。

**关于图示（题图）**：题目涉及图示（题干出现「如图 / 图中 / 图甲 / 装置图 / 电路图 / 图像」等）时，必须带图：

- 出题用 `wuli_question` 生成离线题目卡网页（只有题干 + 题图 + 已知量 + 选项，不含答案与解析），不要只靠 `ask_user_question` 出带图题；
- 解答用 `wuli_solution`，`figures` 传入同一组题图；
- 每张图可用 `path`（本地图片文件路径，如学生发来的截图）、`svg`（内联 SVG 源码，自己画示意图）或 `src`（`data:image/...` URI），工具会把图片内联进网页，离线可用；
- 题干提到图示却没给 `figures` 时校验失败，工具会返回问题清单，模型按提示补图后重试。

进度文件结构（`<项目>/.dsh/wuli-progress.json`）：

```json
{
  "learned": {
    "incline": { "level": 2, "note": "摩擦力方向判断还需巩固", "updatedAt": "..." }
  },
  "identify": { "attempts": 3, "correct": 2, "wrongModels": { "collision": 1 } },
  "updatedAt": "..."
}
```

## DSH 适配设计

1. **教练即技能**：教学流程与解题规范打包为 `wuli-coach` 技能，由极短的系统提示词 section（`wuli-models:coach`）在物理学习、物理解题或调用 `wuli_*` 时引导加载，避免每轮都携带长提示词。
2. **出题用内置 `ask_user_question`**：模型识别训练和纯文字小问题优先调用 DSH 自带的 `ask_user_question`；不可用时退化为普通文字提问。带图题目用 `wuli_question` 生成题目卡网页。正确答案、题眼与解析只出现在模型拿到的工具结果中，不直接展示给学生。
3. **解答统一交互式网页**：`wuli_solution` 生成单文件离线 HTML（分步解锁、提示、内嵌自测、最终答案/检验/易错点），写入 `<项目>/.dsh/wuli-solutions/` 并调用系统默认浏览器打开；学习互动进度只保存在浏览器 `localStorage`。
4. **题目卡与题图校验**：`wuli_question` / `wuli_solution` 共用题图规范化逻辑：`path` / `svg` / `src` 三种输入统一转为内联 data URI；题干或选项提到图示（如图、图甲、装置图、电路图、图像……）而 `figures` 为空时返回校验问题清单，不生成文件、不弹浏览器。
5. **进度按项目独立**：读写 `<当前工作目录>/.dsh/wuli-progress.json`，不污染全局配置。
6. **交互演示随包自带**：插件自带 `web/index.html`，并优先使用当前项目下的 `web/index.html`；模型卡片里的「交互演示」可直接浏览器打开。
7. **`/wuli-solve` 附件支持**：命令声明 `input.attachments: true`，通过 DSH 的 `attachments` 能力接收随命令提交的图片；图片块随指令消息一起交给模型，并尽力把图片落盘到 `<项目>/.dsh/wuli-attachments/`，方便作为 `figures[].path` 传入。
8. **宿主解析依赖**：`@deepseek-ai/dsh-llm`、`@deepseek-ai/dsh-tools` 声明为 `peerDependencies`，由 DSH 宿主提供；插件目录不需要也不应执行 `npm install`。使用 `link:` 安装时 pnpm 打印的 peer dependency 提示属正常现象。
9. **侧边栏面板（Client 半体）**：`package.json` 声明 `exports["./client"]` 与 `dsh.client`（`platform: "web"` + 对 `dsh-client-ui-slots`、`dsh-client-ui-renderer`、`dsh-client-locale`、`dsh-client-ui-layout`、`dsh-client-ui-sidebar`、`dsh-client-ui-workspace` 的依赖边）。`lib/client.js` 是免构建依赖的浏览器包（`window.__ModuleLoader__.load` 注册、`React.createElement` 手写、不依赖 JSX 运行时）：通过 `ctx.slots.inject("sidebar.panellist", …)` 注册图标与标题（`label` 随 `ctx.locale` 切换中英文），通过 `ctx.slots.inject("main", …)` 注册同 key 的主面板；点击快捷按钮调用 `ctx.uiWorkspace.startSession(undefined, { prompt, whenDraftExists: "append" })`，自动回到对话并把指令填进输入框。模型数据在构建时从 `data/models/*.json` 内嵌进 `lib/client.js`，因此面板不请求任何宿主接口，桌面版（Electron `file://`）与网页版都能用。

## 目录结构

```
physics-models-dsh/
├─ package.json        # DSH bundle manifest（exports 含 ./client、dsh.bundle.patch、dsh.client、engines.dsh、files）
├─ cordis.patch.yml    # 插入 Host 行 wuli-models
├─ index.js            # DSH Host 入口：apply 注册 6 个工具 / 4 个命令 / 技能 / 系统提示词引导
├─ lib/
│  ├─ catalog.js       # 数据加载、查找、检索
│  ├─ client.js        # DSH 界面半体（构建产物）：侧边栏入口 + 模型浏览主面板
│  ├─ format.js        # 卡片 / 目录 / 识别题 / 进度 Markdown 渲染
│  ├─ progress.js      # 读写 .dsh/wuli-progress.json
│  ├─ tools.js         # wuli_* 参数契约与处理函数
│  ├─ coach.js         # wuli-coach 技能正文与 /wuli 系列命令
│  ├─ solutions.js     # 解答校验、题图内联、交互式解题网页写入
│  ├─ solution-page.js # 交互式解题网页 HTML/CSS/JS 模板
│  └─ question-page.js # 离线题目卡网页与写入
├─ scripts/
│  ├─ client-template.js # 界面半体源码模板（无 JSX，数据位置留标记）
│  └─ build-client.mjs   # 把 data/models/*.json 注入模板，生成 lib/client.js
├─ web/                # 离线交互演示网页（index.html + js/css/data）
├─ data/               # 29 个模型 JSON + identify.json
├─ locale/             # zh.json / en.json 插件显示元数据
├─ docs/               # 详情页单图文档与预览图
├─ icon.svg            # 插件图标
└─ test/               # node:test 测试（wuli.test.mjs 宿主 / client.test.mjs 界面）
```

## 维护

- 模型数据位于 `data/`，新增模型后同步更新 `data/identify.json`、`web/data.json` / `web/data.js`，并运行 `node scripts/build-client.mjs`（或 `npm run build:client`）重新生成 `lib/client.js`；测试会校验数据完整性与 `lib/client.js` 是否最新。
- 修改侧边栏面板界面请编辑 `scripts/client-template.js`，然后重新运行 `node scripts/build-client.mjs`，不要直接改 `lib/client.js`。
- 本插件没有 npm 运行时依赖，也不需要在插件目录里执行 `npm install`。`@deepseek-ai/dsh-llm`、`@deepseek-ai/dsh-tools` 由 DSH 宿主解析。
- 版本兼容由 `package.json` 的 `engines.dsh` 与 `peerDependencies` 决定；DSH 大版本升级（0.4+）前请按新 API 复核（工具 schema：隐式对象根、`required: true` 标在属性上、嵌套对象需 `additionalProperties`；命令附件需 `input.attachments: true`）。
