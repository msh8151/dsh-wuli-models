# dsh-wuli-models · 高中物理模型教练（DeepSeek Harness 插件）

面向 **DeepSeek Harness（DSH）** 的 Host-only 插件：为 DSH 装上 29 个高中物理经典模型卡片、44 道模型识别题和一套 AI 教练教学流程。离线运行、不联网、自带全部模型数据。

- 适用 DSH：`>=0.3.0-rc.1 <0.4.0`（已在 `0.3.0-rc.5` 验证）
- 4 个工具：`wuli_catalog`、`wuli_card`、`wuli_identify`、`wuli_progress`
- 3 个斜杠命令：`/wuli`、`/wuli-id`、`/wuli-progress`
- 1 个教学技能：`wuli-coach`（系统提示词只注入一小段加载引导）
- 学习进度按项目独立保存在 `<项目>/.dsh/wuli-progress.json`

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

安装后重新打开 Harness，在 **Plugins** 中应看到「高中物理模型教练 / Physics Model Coach」，且 `wuli-models` 行为启用状态。

## 验证

安装后**新建一个会话**（旧会话不会自动获得新工具），然后试：

- 输入 `/wuli` 或 `/wuli 斜面模型`
- 输入 `/wuli-id` 或 `/wuli-id 电磁学`
- 输入 `/wuli-progress`
- 直接说「教我斜面模型」，模型应加载 `wuli-coach` 技能并调用 `wuli_*` 工具

也可以在插件目录运行自带测试（只需要 Node 24+，不依赖 DSH 运行时）：

```powershell
node --test test/*.test.mjs
```

## 包含内容

| 类型 | 内容 |
|---|---|
| 工具 | `wuli_catalog`（检索模型库）、`wuli_card`（读完整模型卡片）、`wuli_identify`（取一道识别题·教师版）、`wuli_progress`（查/记学习进度） |
| 斜杠命令 | `/wuli [模型或章节]`、`/wuli-id [分类]`、`/wuli-progress` |
| 技能 | `wuli-coach`：教学铁律、四步教学流程（探测水平 → 制定计划 → 逐模型讲解 → 记录进度）、模型识别训练流程、工具速查 |
| 系统提示词 | 一小段引导：物理模型学习或准备调用 `wuli_*` 时先加载 `wuli-coach` 技能，无关任务不加载长提示词 |
| 模型数据 | `data/models/*.json`（29 个模型）+ `data/identify.json`（44 道识别题），全部随插件打包 |
| 学习进度 | 每个项目独立：`<当前工作目录>/.dsh/wuli-progress.json` |
| 显示资源 | `locale/zh.json`、`locale/en.json`、`icon.svg`、`docs/DETAIL*.md` + `docs/preview.svg` |

## 使用方式

- `/wuli 斜面模型`：教练先查历史进度，再用 `ask_user_question` 探测水平，制定计划后逐个模型讲解。
- `/wuli-id 电磁学`：按分类抽模型识别题，每次一道单选题，答完讲评题眼并记录结果。
- `/wuli-progress`：查看已学模型、掌握等级与识别训练薄弱项，并给出下一步建议。
- 也可以直接用自然语言提问，例如「教我传送带模型」「考考我板块模型」。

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

1. **教练即技能**：教学流程打包为 `wuli-coach` 技能，由极短的系统提示词 section（`wuli-models:coach`）在物理学习或调用 `wuli_*` 时引导加载，避免每轮都携带长提示词。
2. **出题用内置 `ask_user_question`**：模型识别训练优先调用 DSH 自带的 `ask_user_question`（单选题，选项为模型名）；不可用时退化为普通文字提问。正确答案、题眼与解析只出现在模型拿到的工具结果中，不直接展示给学生。
3. **进度按项目独立**：读写 `<当前工作目录>/.dsh/wuli-progress.json`，不污染全局配置。
4. **交互演示可选**：若当前项目下存在 `web/index.html` 演示页，教练会提醒学生用浏览器打开并完成观察任务；不存在时改用文字、表格描述。
5. **宿主解析依赖**：`@deepseek-ai/dsh-llm`、`@deepseek-ai/dsh-tools` 声明为 `peerDependencies`，由 DSH 宿主提供；插件目录不需要也不应执行 `npm install`。使用 `link:` 安装时 pnpm 打印的 peer dependency 提示属正常现象。

## 目录结构

```
physics-models-dsh/
├─ package.json        # DSH bundle manifest（exports、dsh.bundle.patch、engines.dsh、files）
├─ cordis.patch.yml    # 插入 Host 行 wuli-models
├─ index.js            # DSH 入口：apply 注册工具 / 命令 / 技能 / 系统提示词引导
├─ lib/
│  ├─ catalog.js       # 数据加载、查找、检索
│  ├─ format.js        # 卡片 / 目录 / 识别题 / 进度 Markdown 渲染
│  ├─ progress.js      # 读写 .dsh/wuli-progress.json
│  ├─ tools.js         # wuli_* 参数契约与处理函数
│  └─ coach.js         # wuli-coach 技能正文与 /wuli 系列命令
├─ data/               # 29 个模型 JSON + identify.json
├─ locale/             # zh.json / en.json 插件显示元数据
├─ docs/               # 详情页单图文档与预览图
├─ icon.svg            # 插件图标
└─ test/               # node:test 测试
```

## 维护

- 模型数据位于 `data/`，新增模型后同步更新 `data/identify.json`；测试会校验数据完整性。
- 本插件没有 npm 运行时依赖，也不需要在插件目录里执行 `npm install`。`@deepseek-ai/dsh-llm`、`@deepseek-ai/dsh-tools` 由 DSH 宿主解析。
- 版本兼容由 `package.json` 的 `engines.dsh` 与 `peerDependencies` 决定；DSH 大版本升级（0.4+）前请按新 API 复核。
