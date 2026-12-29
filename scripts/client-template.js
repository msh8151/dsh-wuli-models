/*
 * dsh-wuli-models client template (source of lib/client.js).
 * Registers a sidebar entry (`sidebar.panellist`) and its main panel (`main`)
 * showing the bundled physics model catalog with quick actions that open a new
 * conversation and fill a /wuli command into the composer.
 *
 * Build: node scripts/build-client.mjs   (injects data/models/*.json into
 * lib/client.js; run after editing this file or the model data).
 */
window.__ModuleLoader__.load({
  id: "dsh-wuli-models",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

    const React = require("react");
    const h = React.createElement;
    const { useState, useMemo, useEffect, useRef } = React;

    const PANEL_ID = "wuli-models";
    const NS = "wuli-models";
    const CLIENT_DATA = /*__WULI_CLIENT_DATA__*/null;

    const MESSAGES = {
      zh: {
        "panel.label": "物理模型",
        "panel.title": "高中物理模型教练",
        "panel.subtitle": "{models} 个模型卡片 · {identify} 道识别题 · 点开卡片查看本质、方程、变式与易错点",
        "actions.label": "快捷入口",
        "action.learn.title": "模型讲解",
        "action.learn.desc": "选一个模型，AI 教练带你从识别特征学到典型例题",
        "action.identify.title": "模型识别训练",
        "action.identify.desc": "看情境判断考的是哪个模型，练题眼与条件反射",
        "action.solve.title": "题目求解",
        "action.solve.desc": "在输入框粘贴题目或附上截图，生成交互式分步解答",
        "action.progress.title": "学习进度",
        "action.progress.desc": "查看已学模型、掌握等级与识别训练薄弱项",
        "action.hint": "点击后会打开新对话并把指令填进输入框，按 Enter 发送即可。",
        "search.placeholder": "搜索模型、关键词或章节（如：斜面、动量、洛伦兹力）",
        "search.clear": "清空搜索",
        "cats.label": "按分类筛选",
        "cat.all": "全部",
        "cat.mechanics": "力学",
        "cat.electromagnetism": "电磁学",
        "cat.thermal": "热学 · 光学 · 原子物理",
        "list.count": "显示 {shown} / {total} 个模型",
        "list.empty": "没有找到匹配的模型",
        "list.clear": "清空搜索与筛选",
        "difficulty.1": "基础",
        "difficulty.2": "进阶",
        "difficulty.3": "挑战",
        "detail.back": "返回模型列表",
        "detail.learn": "让教练讲解",
        "detail.quiz": "出识别题考我",
        "detail.tabs": "模型卡片分栏",
        "tab.overview": "概览",
        "tab.equations": "方程与步骤",
        "tab.variants": "变式与易错",
        "tab.example": "典型例题",
        "section.summary": "一句话概括",
        "section.essence": "物理本质",
        "section.recognize": "识别特征",
        "section.laws": "核心规律",
        "section.equations": "核心方程",
        "section.steps": "标准步骤",
        "section.variants": "常见变式",
        "section.pitfalls": "易错点",
        "section.example": "典型例题",
        "section.related": "关联模型",
        "example.show": "查看解析与答案",
        "example.answer": "答案",
        "example.practice": "围绕这道例题出变式",
        "footer.note": "离线自带数据 · 6 个工具 · 4 个斜杠命令 · wuli-coach 教学技能",
      },
      en: {
        "panel.label": "Physics Models",
        "panel.title": "High-School Physics Models",
        "panel.subtitle": "{models} model cards · {identify} identification questions · open a card for essence, equations, variants and pitfalls",
        "actions.label": "Quick actions",
        "action.learn.title": "Model lesson",
        "action.learn.desc": "Pick a model and let the AI coach lead you from recognition cues to worked examples",
        "action.identify.title": "Identification drill",
        "action.identify.desc": "Read a scenario, decide which model it tests, sharpen pattern recognition",
        "action.solve.title": "Solve a problem",
        "action.solve.desc": "Paste a problem or attach a screenshot to get an interactive step-by-step solution page",
        "action.progress.title": "Learning progress",
        "action.progress.desc": "Review studied models, mastery levels and identification weak spots",
        "action.hint": "Clicking opens a new conversation with the command filled into the composer — press Enter to send.",
        "search.placeholder": "Search models, keywords or chapters (e.g. incline, momentum, Lorentz force)",
        "search.clear": "Clear search",
        "cats.label": "Filter by category",
        "cat.all": "All",
        "cat.mechanics": "Mechanics",
        "cat.electromagnetism": "Electromagnetism",
        "cat.thermal": "Thermal · Optics · Atomic",
        "list.count": "Showing {shown} of {total} models",
        "list.empty": "No matching models",
        "list.clear": "Clear search and filters",
        "difficulty.1": "Basic",
        "difficulty.2": "Intermediate",
        "difficulty.3": "Challenging",
        "detail.back": "Back to models",
        "detail.learn": "Coach me on this model",
        "detail.quiz": "Quiz me on identifying it",
        "detail.tabs": "Model card sections",
        "tab.overview": "Overview",
        "tab.equations": "Equations & steps",
        "tab.variants": "Variants & pitfalls",
        "tab.example": "Worked example",
        "section.summary": "In one sentence",
        "section.essence": "Physical essence",
        "section.recognize": "Recognition cues",
        "section.laws": "Core principles",
        "section.equations": "Core equations",
        "section.steps": "Standard procedure",
        "section.variants": "Common variants",
        "section.pitfalls": "Common pitfalls",
        "section.example": "Worked example",
        "section.related": "Related models",
        "example.show": "Show solution & answer",
        "example.answer": "Answer",
        "example.practice": "Generate a variant of this example",
        "footer.note": "Offline bundled data · 6 tools · 4 slash commands · wuli-coach skill",
      },
    };

    const CATEGORY_META = {
      mechanics: { key: "cat.mechanics" },
      electromagnetism: { key: "cat.electromagnetism" },
      "thermal-optics-atom": { key: "cat.thermal" },
    };
    const CATEGORY_ORDER = { mechanics: 0, electromagnetism: 1, "thermal-optics-atom": 2 };

    const ALL_MODELS = ((CLIENT_DATA && CLIENT_DATA.models) || []).slice().sort(function (a, b) {
      const ca = CATEGORY_ORDER[a.category] === undefined ? 99 : CATEGORY_ORDER[a.category];
      const cb = CATEGORY_ORDER[b.category] === undefined ? 99 : CATEGORY_ORDER[b.category];
      if (ca !== cb) return ca - cb;
      const da = Number(a.difficulty) || 1;
      const db = Number(b.difficulty) || 1;
      if (da !== db) return da - db;
      return String(a.id).localeCompare(String(b.id));
    });
    const CATEGORY_COUNTS = ALL_MODELS.reduce(function (acc, model) {
      acc[model.category] = (acc[model.category] || 0) + 1;
      return acc;
    }, {});

    const PANEL_CSS = `
.wuli-root {
  --wuli-bg: var(--dsw-alias-bg-base, #ffffff);
  --wuli-surface: var(--dsw-alias-card-fill, #f7f8fb);
  --wuli-surface-hover: var(--dsw-alias-card-fill-hover, #eef1f7);
  --wuli-ink: var(--dsw-alias-label-primary, #16181d);
  --wuli-muted: var(--dsw-alias-label-secondary, #576074);
  --wuli-faint: var(--dsw-alias-label-tertiary, #7c869c);
  --wuli-line: var(--dsw-alias-border-l3, rgba(0, 0, 0, 0.12));
  --wuli-line-soft: var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.08));
  --wuli-hover: var(--dsw-alias-interactive-bg-hover, rgba(38, 49, 72, 0.06));
  --wuli-accent: #4168e6;
  --wuli-accent-hover: #3157d5;
  --wuli-accent-soft: rgba(65, 104, 230, 0.12);
  --wuli-danger: var(--dsw-alias-state-error-primary, #c81e1e);
  --wuli-danger-soft: rgba(200, 30, 30, 0.09);
  --wuli-radius: var(--dsw-radius-md, 12px);
  height: 100%;
  overflow-y: auto;
  background: var(--wuli-bg);
  color: var(--wuli-ink);
  font-family: var(--dsw-font-family, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif);
  font-size: 14px;
  line-height: 1.62;
  box-sizing: border-box;
}
.wuli-root *, .wuli-root *::before, .wuli-root *::after { box-sizing: border-box; }
.wuli-inner { max-width: 1120px; margin: 0 auto; padding: 28px 32px 56px; }
@media (max-width: 720px) { .wuli-inner { padding: 20px 16px 40px; } }
.wuli-hero { display: flex; align-items: center; gap: 14px; margin-bottom: 20px; }
.wuli-brand-mark {
  width: 46px; height: 46px; border-radius: 14px; display: grid; place-items: center;
  color: #ffffff; background: linear-gradient(135deg, #1d4ed8, #0ea5e9);
  box-shadow: 0 8px 18px rgba(37, 99, 235, 0.25); flex: none;
}
.wuli-title { margin: 0; font-size: 22px; line-height: 1.25; font-weight: 700; letter-spacing: -0.01em; }
.wuli-sub { margin: 4px 0 0; color: var(--wuli-muted); font-size: 13px; }
.wuli-actions { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 12px; }
.wuli-action {
  display: flex; gap: 12px; align-items: flex-start; text-align: left; padding: 14px 15px;
  border-radius: var(--wuli-radius); border: 1px solid var(--wuli-line);
  background: var(--wuli-surface); color: var(--wuli-ink); cursor: pointer; font: inherit;
  transition: background 0.15s ease, border-color 0.15s ease, transform 0.15s ease;
}
.wuli-action:hover { background: var(--wuli-surface-hover); border-color: var(--wuli-accent); transform: translateY(-1px); }
.wuli-action-icon {
  width: 34px; height: 34px; border-radius: 10px; background: var(--wuli-accent-soft);
  color: var(--wuli-accent); display: grid; place-items: center; flex: none;
}
.wuli-action-title { display: block; font-weight: 650; font-size: 14px; line-height: 1.4; }
.wuli-action-desc { display: block; color: var(--wuli-muted); font-size: 12px; line-height: 1.5; margin-top: 2px; }
.wuli-hint { margin: 8px 0 22px; color: var(--wuli-faint); font-size: 12px; }
.wuli-toolbar { display: flex; flex-direction: column; gap: 12px; margin-bottom: 16px; }
.wuli-search { position: relative; display: flex; align-items: center; }
.wuli-search-icon { position: absolute; left: 12px; color: var(--wuli-faint); pointer-events: none; display: grid; place-items: center; }
.wuli-search-input {
  width: 100%; height: 42px; padding: 0 40px; border-radius: 12px;
  border: 1px solid var(--wuli-line); background: var(--wuli-surface); color: var(--wuli-ink);
  font: inherit; font-size: 14px; outline: none; transition: border-color 0.15s ease, box-shadow 0.15s ease;
}
.wuli-search-input::placeholder { color: var(--wuli-faint); }
.wuli-search-input:focus { border-color: var(--wuli-accent); box-shadow: 0 0 0 3px var(--wuli-accent-soft); }
.wuli-search-clear {
  position: absolute; right: 8px; width: 26px; height: 26px; border: 0; border-radius: 50%;
  background: transparent; color: var(--wuli-muted); cursor: pointer; display: grid; place-items: center;
  font-size: 16px; line-height: 1; font-family: inherit;
}
.wuli-search-clear:hover { background: var(--wuli-hover); color: var(--wuli-ink); }
.wuli-cats { display: flex; flex-wrap: wrap; gap: 8px; }
.wuli-cat {
  border: 1px solid var(--wuli-line); background: transparent; color: var(--wuli-muted);
  border-radius: 999px; padding: 6px 13px; font: inherit; font-size: 13px; font-weight: 550;
  cursor: pointer; display: inline-flex; align-items: center; gap: 6px;
  transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
}
.wuli-cat:hover { background: var(--wuli-hover); color: var(--wuli-ink); }
.wuli-cat.active { background: var(--wuli-accent); border-color: var(--wuli-accent); color: #ffffff; }
.wuli-cat-count { font-size: 11px; opacity: 0.75; }
.wuli-list-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 10px; color: var(--wuli-muted); font-size: 12px; }
.wuli-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(248px, 1fr)); gap: 12px; }
.wuli-card {
  display: flex; flex-direction: column; gap: 8px; text-align: left; padding: 15px 16px 14px;
  border-radius: var(--wuli-radius); border: 1px solid var(--wuli-line);
  background: var(--wuli-surface); color: var(--wuli-ink); font: inherit; cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease, transform 0.15s ease, box-shadow 0.15s ease;
}
.wuli-card:hover {
  background: var(--wuli-surface-hover); border-color: var(--wuli-accent);
  transform: translateY(-1px); box-shadow: 0 6px 18px rgba(15, 23, 42, 0.08);
}
.wuli-card-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.wuli-card-cat { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; font-weight: 600; color: var(--wuli-muted); letter-spacing: 0.01em; }
.wuli-dot { width: 8px; height: 8px; border-radius: 50%; flex: none; display: inline-block; }
.wuli-dot-mechanics { background: #4f6ef7; }
.wuli-dot-electromagnetism { background: #d97706; }
.wuli-dot-thermal-optics-atom { background: #0e9384; }
.wuli-stars { color: #d97706; font-size: 11px; letter-spacing: 1px; white-space: nowrap; }
.wuli-card-name { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px; font-size: 15px; font-weight: 700; line-height: 1.35; }
.wuli-card-en { font-size: 11px; font-weight: 500; color: var(--wuli-faint); }
.wuli-card-summary {
  color: var(--wuli-muted); font-size: 12.5px; line-height: 1.55;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; min-height: 2.9em;
}
.wuli-tags { display: flex; flex-wrap: wrap; gap: 5px; }
.wuli-tag { font-size: 11px; padding: 1px 8px; border-radius: 999px; background: var(--wuli-hover); color: var(--wuli-muted); white-space: nowrap; }
.wuli-empty { text-align: center; padding: 48px 16px; color: var(--wuli-muted); border: 1px dashed var(--wuli-line); border-radius: var(--wuli-radius); }
.wuli-empty-title { font-size: 15px; font-weight: 600; color: var(--wuli-ink); margin-bottom: 10px; }
.wuli-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 36px; padding: 0 14px;
  border-radius: 10px; border: 1px solid var(--wuli-line); background: transparent; color: var(--wuli-ink);
  font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; white-space: nowrap;
  transition: background 0.15s ease, border-color 0.15s ease;
}
.wuli-btn:hover { background: var(--wuli-hover); }
.wuli-btn-primary { background: var(--wuli-accent); border-color: var(--wuli-accent); color: #ffffff; }
.wuli-btn-primary:hover { background: var(--wuli-accent-hover); border-color: var(--wuli-accent-hover); }
.wuli-btn-ghost { border-color: transparent; color: var(--wuli-muted); padding: 0 8px; }
.wuli-btn-ghost:hover { color: var(--wuli-ink); }
.wuli-back { margin-bottom: 14px; }
.wuli-detail-head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 14px; margin-bottom: 16px; }
.wuli-detail-kicker { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-bottom: 4px; font-size: 12px; color: var(--wuli-muted); }
.wuli-detail-title { margin: 0 0 6px; font-size: 24px; line-height: 1.25; font-weight: 750; letter-spacing: -0.01em; display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px; }
.wuli-detail-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.wuli-tabs { display: flex; flex-wrap: wrap; gap: 4px; border-bottom: 1px solid var(--wuli-line-soft); margin-bottom: 18px; }
.wuli-tab {
  border: 0; background: transparent; color: var(--wuli-muted); font: inherit; font-size: 13px; font-weight: 600;
  padding: 9px 12px; cursor: pointer; border-bottom: 2px solid transparent; margin-bottom: -1px; border-radius: 8px 8px 0 0;
}
.wuli-tab:hover { color: var(--wuli-ink); background: var(--wuli-hover); }
.wuli-tab.active { color: var(--wuli-accent); border-bottom-color: var(--wuli-accent); }
.wuli-section { margin-bottom: 18px; }
.wuli-section-title { margin: 0 0 8px; font-size: 12px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; color: var(--wuli-faint); }
.wuli-panel-card { border: 1px solid var(--wuli-line); border-radius: var(--wuli-radius); background: var(--wuli-surface); padding: 14px 16px; }
.wuli-essence { margin: 0; font-size: 14px; line-height: 1.75; }
.wuli-bullets { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 8px; }
.wuli-bullets li { position: relative; padding-left: 18px; font-size: 13.5px; line-height: 1.65; }
.wuli-bullets li::before { content: ""; position: absolute; left: 4px; top: 0.62em; width: 6px; height: 6px; border-radius: 50%; background: var(--wuli-accent); }
.wuli-bullets.wuli-pitfalls li::before { background: var(--wuli-danger); }
.wuli-law-list { display: flex; flex-wrap: wrap; gap: 6px; }
.wuli-law { font-size: 12px; padding: 3px 10px; border-radius: 999px; background: var(--wuli-accent-soft); color: var(--wuli-accent); font-weight: 550; }
.wuli-steps { margin: 0; padding-left: 20px; display: flex; flex-direction: column; gap: 8px; font-size: 13.5px; line-height: 1.65; }
.wuli-steps li::marker { color: var(--wuli-accent); font-weight: 700; }
.wuli-eq-list { display: flex; flex-direction: column; gap: 10px; }
.wuli-eq { border: 1px solid var(--wuli-line); border-radius: var(--wuli-radius); background: var(--wuli-surface); padding: 12px 14px; }
.wuli-eq-label { font-size: 12px; font-weight: 600; color: var(--wuli-muted); margin-bottom: 4px; }
.wuli-eq-formula {
  display: inline-block; font-family: var(--ds-font-family-code, "SF Mono", Consolas, monospace);
  font-size: 14px; font-weight: 600; color: var(--wuli-ink); background: var(--wuli-hover); padding: 3px 9px; border-radius: 7px;
}
.wuli-eq-note { margin-top: 6px; font-size: 12.5px; color: var(--wuli-muted); line-height: 1.6; }
.wuli-variant { border-left: 3px solid var(--wuli-accent); padding: 2px 0 2px 12px; margin-bottom: 12px; }
.wuli-variant:last-child { margin-bottom: 0; }
.wuli-variant-name { font-size: 13.5px; font-weight: 650; }
.wuli-variant-note { font-size: 13px; color: var(--wuli-muted); line-height: 1.65; margin-top: 2px; }
.wuli-pitfall-box { border: 1px solid var(--wuli-line); border-radius: var(--wuli-radius); background: var(--wuli-danger-soft); padding: 14px 16px; }
.wuli-example { border: 1px solid var(--wuli-line); border-radius: var(--wuli-radius); background: var(--wuli-surface); padding: 14px 16px; }
.wuli-example-question { font-size: 14px; line-height: 1.75; margin: 0 0 10px; white-space: pre-wrap; }
.wuli-example details { border-top: 1px solid var(--wuli-line-soft); padding-top: 10px; }
.wuli-example summary { cursor: pointer; font-size: 13px; font-weight: 600; color: var(--wuli-accent); }
.wuli-example-solution { margin: 10px 0 0; font-size: 13.5px; line-height: 1.75; white-space: pre-wrap; }
.wuli-example-answer { margin-top: 10px; padding: 8px 12px; border-radius: 8px; background: var(--wuli-accent-soft); color: var(--wuli-ink); font-size: 13.5px; font-weight: 600; white-space: pre-wrap; }
.wuli-related { display: flex; flex-wrap: wrap; gap: 8px; }
.wuli-related-chip {
  border: 1px solid var(--wuli-line); background: var(--wuli-surface); color: var(--wuli-ink);
  border-radius: 999px; padding: 5px 12px; font: inherit; font-size: 12.5px; font-weight: 550; cursor: pointer;
}
.wuli-related-chip:hover { border-color: var(--wuli-accent); color: var(--wuli-accent); background: var(--wuli-accent-soft); }
.wuli-footer-note { margin-top: 26px; color: var(--wuli-faint); font-size: 12px; text-align: center; }
.wuli-root button:focus-visible, .wuli-root input:focus-visible, .wuli-root summary:focus-visible {
  outline: 2px solid var(--wuli-accent); outline-offset: 2px;
}
`;

    const GLYPHS = {
      learn: [
        ["path", { d: "M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z" }],
        ["path", { d: "M4 20.5A2.5 2.5 0 0 1 6.5 18H20v3H6.5A2.5 2.5 0 0 1 4 20.5z" }],
      ],
      identify: [
        ["circle", { cx: 12, cy: 12, r: 7 }],
        ["circle", { cx: 12, cy: 12, r: 2.5 }],
        ["path", { d: "M12 2v3M12 19v3M2 12h3M19 12h3" }],
      ],
      solve: [
        ["rect", { x: 3, y: 6, width: 18, height: 14, rx: 2.5 }],
        ["circle", { cx: 12, cy: 13, r: 3.2 }],
        ["path", { d: "M8 6l1.3-2h5.4L16 6" }],
      ],
      progress: [
        ["path", { d: "M4 20h16" }],
        ["path", { d: "M7 20V11M12 20V5M17 20v-6" }],
      ],
      search: [
        ["circle", { cx: 11, cy: 11, r: 6.5 }],
        ["path", { d: "M16 16l4.5 4.5" }],
      ],
      back: [["path", { d: "M15 6l-6 6 6 6" }]],
      practice: [
        ["path", { d: "M4 20l4.5-1L19 8.5 15.5 5 5 15.5z" }],
        ["path", { d: "M13.5 7l3.5 3.5" }],
      ],
    };

    function Glyph(props) {
      const items = GLYPHS[props.name] || [];
      const size = typeof props.size === "number" ? props.size : 18;
      return h(
        "svg",
        {
          width: size,
          height: size,
          viewBox: "0 0 24 24",
          fill: "none",
          stroke: "currentColor",
          strokeWidth: 1.8,
          strokeLinecap: "round",
          strokeLinejoin: "round",
          "aria-hidden": "true",
        },
        items.map(function (item, index) {
          return h(item[0], Object.assign({ key: index }, item[1]));
        })
      );
    }

    /** Sidebar panel icon: an atom glyph drawn in currentColor at the sidebar's requested size. */
    function WuliIcon(props) {
      const size = props && typeof props.size === "number" ? props.size : 20;
      return h(
        "svg",
        {
          width: size,
          height: size,
          viewBox: "0 0 24 24",
          fill: "none",
          stroke: "currentColor",
          strokeWidth: 1.7,
          strokeLinecap: "round",
          "aria-hidden": "true",
        },
        h("circle", { cx: 12, cy: 12, r: 1.9, fill: "currentColor", stroke: "none" }),
        h("ellipse", { cx: 12, cy: 12, rx: 9.2, ry: 4.1 }),
        h("ellipse", { cx: 12, cy: 12, rx: 9.2, ry: 4.1, transform: "rotate(60 12 12)" }),
        h("ellipse", { cx: 12, cy: 12, rx: 9.2, ry: 4.1, transform: "rotate(120 12 12)" })
      );
    }

    function normalize(text) {
      return String(text === undefined || text === null ? "" : text)
        .toLowerCase()
        .replace(/[\s·・\-_—()（）【】\[\]「」《》"'“”‘’]/g, "");
    }

    function matchesQuery(model, query) {
      if (!query) return true;
      const q = normalize(query);
      if (!q) return true;
      const haystack = [
        model.id,
        model.name,
        model.en || "",
        model.summary || "",
        model.chapter || "",
      ]
        .concat(model.aliases || [])
        .concat(model.tags || [])
        .concat(model.recognize || []);
      return haystack.some(function (item) {
        return normalize(item).indexOf(q) !== -1;
      });
    }

    function difficultyStars(level) {
      const n = Math.max(1, Math.min(3, Number(level) || 1));
      return "★★★".slice(0, n) + "☆☆☆".slice(0, 3 - n);
    }

    function formatTemplate(template, params) {
      if (!params) return template;
      return String(template).replace(/\{(\w+)\}/g, function (match, name) {
        return params[name] === undefined ? match : String(params[name]);
      });
    }

    /**
     * Wraps the framework-injected `t` (namespace-bound, already interpolates
     * params) with fallbacks: a missing key or an unexpected non-string value
     * falls back to the built-in dictionary (English keys are translated to
     * Chinese only when the injected lookup fails), and unresolved keys are
     * rendered as the last resort.
     */
    function resolveT(props) {
      const t = props && props.t;
      return function tr(key, params) {
        let text;
        if (typeof t === "function") {
          try {
            text = t(key, params);
          } catch (_) {
            text = undefined;
          }
        }
        if (typeof text !== "string" || text === "" || text === key) {
          const fallback = MESSAGES.zh[key] || MESSAGES.en[key];
          if (typeof fallback === "string") text = fallback;
        }
        if (typeof text !== "string" || text === "") text = key;
        // The injected t already interpolated params; formatting again is a
        // no-op for resolved text and fills placeholders on fallback text.
        return formatTemplate(text, params);
      };
    }

    const QUICK_ACTIONS = [
      { id: "learn", icon: "learn", prompt: "/wuli ", titleKey: "action.learn.title", descKey: "action.learn.desc" },
      { id: "identify", icon: "identify", prompt: "/wuli-id ", titleKey: "action.identify.title", descKey: "action.identify.desc" },
      { id: "solve", icon: "solve", prompt: "/wuli-solve ", titleKey: "action.solve.title", descKey: "action.solve.desc" },
      { id: "progress", icon: "progress", prompt: "/wuli-progress", titleKey: "action.progress.title", descKey: "action.progress.desc" },
    ];

    function Hero(props) {
      const tr = props.tr;
      const total = ALL_MODELS.length;
      const identify = (CLIENT_DATA && CLIENT_DATA.identifyCount) || 0;
      return h(
        "header",
        { className: "wuli-hero" },
        h("span", { className: "wuli-brand-mark" }, h(WuliIcon, { size: 26 })),
        h(
          "div",
          null,
          h("h1", { className: "wuli-title" }, tr("panel.title")),
          h("p", { className: "wuli-sub" }, tr("panel.subtitle", { models: total, identify: identify }))
        )
      );
    }

    function ModelCard(props) {
      const model = props.model;
      const tr = props.tr;
      const cat = CATEGORY_META[model.category];
      const dif = Math.max(1, Math.min(3, Number(model.difficulty) || 1));
      return h(
        "button",
        {
          type: "button",
          className: "wuli-card",
          "data-model-id": model.id,
          "aria-label": model.name,
          onClick: function () {
            props.onOpen(model.id);
          },
        },
        h(
          "span",
          { className: "wuli-card-top" },
          h(
            "span",
            { className: "wuli-card-cat" },
            h("span", { className: "wuli-dot wuli-dot-" + model.category }),
            cat ? tr(cat.key) : model.category
          ),
          h("span", { className: "wuli-stars", title: tr("difficulty." + dif) }, difficultyStars(dif))
        ),
        h(
          "span",
          { className: "wuli-card-name" },
          model.name,
          model.en ? h("span", { className: "wuli-card-en" }, model.en) : null
        ),
        h("span", { className: "wuli-card-summary" }, model.summary),
        h(
          "span",
          { className: "wuli-tags" },
          (model.tags || []).slice(0, 3).map(function (tag) {
            return h("span", { key: tag, className: "wuli-tag" }, tag);
          })
        )
      );
    }

    function HomeView(props) {
      const tr = props.tr;
      const query = props.query;
      const setQuery = props.setQuery;
      const category = props.category;
      const setCategory = props.setCategory;
      const filtered = props.filtered;
      const catOptions = [{ id: "all", key: "cat.all", count: ALL_MODELS.length }].concat(
        Object.keys(CATEGORY_META).map(function (id) {
          return { id: id, key: CATEGORY_META[id].key, count: CATEGORY_COUNTS[id] || 0 };
        })
      );
      const filtering = Boolean(query) || category !== "all";
      return h(
        React.Fragment,
        null,
        h(
          "section",
          { className: "wuli-actions", "aria-label": tr("actions.label") },
          QUICK_ACTIONS.map(function (action) {
            return h(
              "button",
              {
                key: action.id,
                type: "button",
                className: "wuli-action",
                "data-action": action.id,
                onClick: function () {
                  props.onPrompt(action.prompt);
                },
              },
              h("span", { className: "wuli-action-icon" }, h(Glyph, { name: action.icon, size: 19 })),
              h(
                "span",
                null,
                h("span", { className: "wuli-action-title" }, tr(action.titleKey)),
                h("span", { className: "wuli-action-desc" }, tr(action.descKey))
              )
            );
          })
        ),
        h("p", { className: "wuli-hint" }, tr("action.hint")),
        h(
          "div",
          { className: "wuli-toolbar" },
          h(
            "div",
            { className: "wuli-search" },
            h("span", { className: "wuli-search-icon" }, h(Glyph, { name: "search", size: 17 })),
            h("input", {
              className: "wuli-search-input",
              type: "text",
              role: "searchbox",
              value: query,
              placeholder: tr("search.placeholder"),
              "aria-label": tr("search.placeholder"),
              autoComplete: "off",
              spellCheck: false,
              onChange: function (event) {
                setQuery(event.target.value);
              },
            }),
            query
              ? h(
                  "button",
                  {
                    type: "button",
                    className: "wuli-search-clear",
                    "aria-label": tr("search.clear"),
                    onClick: function () {
                      setQuery("");
                    },
                  },
                  "×"
                )
              : null
          ),
          h(
            "div",
            { className: "wuli-cats", role: "tablist", "aria-label": tr("cats.label") },
            catOptions.map(function (option) {
              const active = category === option.id;
              return h(
                "button",
                {
                  key: option.id,
                  type: "button",
                  role: "tab",
                  "aria-selected": active,
                  className: "wuli-cat" + (active ? " active" : ""),
                  onClick: function () {
                    setCategory(option.id);
                  },
                },
                tr(option.key),
                h("span", { className: "wuli-cat-count" }, String(option.count))
              );
            })
          )
        ),
        h(
          "div",
          { className: "wuli-list-head" },
          h("span", null, tr("list.count", { shown: filtered.length, total: ALL_MODELS.length })),
          filtering
            ? h(
                "button",
                {
                  type: "button",
                  className: "wuli-btn wuli-btn-ghost",
                  onClick: function () {
                    setQuery("");
                    setCategory("all");
                  },
                },
                tr("list.clear")
              )
            : null
        ),
        filtered.length
          ? h(
              "div",
              { className: "wuli-grid" },
              filtered.map(function (model) {
                return h(ModelCard, { key: model.id, model: model, tr: tr, onOpen: props.onOpenModel });
              })
            )
          : h(
              "div",
              { className: "wuli-empty" },
              h("div", { className: "wuli-empty-title" }, tr("list.empty")),
              h(
                "button",
                {
                  type: "button",
                  className: "wuli-btn",
                  onClick: function () {
                    setQuery("");
                    setCategory("all");
                  },
                },
                tr("list.clear")
              )
            ),
        h("p", { className: "wuli-footer-note" }, tr("footer.note"))
      );
    }

    function DetailView(props) {
      const model = props.model;
      const tr = props.tr;
      const [tab, setTab] = useState("overview");
      const cat = CATEGORY_META[model.category];
      const dif = Math.max(1, Math.min(3, Number(model.difficulty) || 1));
      const tabs = [
        { id: "overview", key: "tab.overview" },
        { id: "equations", key: "tab.equations" },
        { id: "variants", key: "tab.variants" },
        { id: "example", key: "tab.example" },
      ];
      const relatedModels = (model.related || [])
        .map(function (id) {
          return ALL_MODELS.find(function (item) {
            return item.id === id;
          });
        })
        .filter(Boolean);

      let content;
      if (tab === "equations") {
        content = h(
          React.Fragment,
          null,
          h(
            "div",
            { className: "wuli-section" },
            h("h3", { className: "wuli-section-title" }, tr("section.equations")),
            h(
              "div",
              { className: "wuli-eq-list" },
              (model.equations || []).map(function (eq, index) {
                return h(
                  "div",
                  { key: index, className: "wuli-eq" },
                  eq.label ? h("div", { className: "wuli-eq-label" }, eq.label) : null,
                  h("div", { className: "wuli-eq-formula" }, eq.formula),
                  eq.note ? h("div", { className: "wuli-eq-note" }, eq.note) : null
                );
              })
            )
          ),
          h(
            "div",
            { className: "wuli-section" },
            h("h3", { className: "wuli-section-title" }, tr("section.steps")),
            h(
              "ol",
              { className: "wuli-steps" },
              (model.steps || []).map(function (step, index) {
                return h("li", { key: index }, step);
              })
            )
          )
        );
      } else if (tab === "variants") {
        content = h(
          React.Fragment,
          null,
          h(
            "div",
            { className: "wuli-section" },
            h("h3", { className: "wuli-section-title" }, tr("section.variants")),
            h(
              "div",
              { className: "wuli-panel-card" },
              (model.variants || []).map(function (variant, index) {
                return h(
                  "div",
                  { key: index, className: "wuli-variant" },
                  h("div", { className: "wuli-variant-name" }, variant.name),
                  variant.note ? h("div", { className: "wuli-variant-note" }, variant.note) : null
                );
              })
            )
          ),
          h(
            "div",
            { className: "wuli-section" },
            h("h3", { className: "wuli-section-title" }, tr("section.pitfalls")),
            h(
              "div",
              { className: "wuli-pitfall-box" },
              h(
                "ul",
                { className: "wuli-bullets wuli-pitfalls" },
                (model.pitfalls || []).map(function (pitfall, index) {
                  return h("li", { key: index }, pitfall);
                })
              )
            )
          )
        );
      } else if (tab === "example") {
        const example = model.example || {};
        content = h(
          React.Fragment,
          null,
          h(
            "div",
            { className: "wuli-section" },
            h("h3", { className: "wuli-section-title" }, tr("section.example")),
            h(
              "div",
              { className: "wuli-example" },
              h("p", { className: "wuli-example-question" }, example.question || ""),
              example.solution
                ? h(
                    "details",
                    null,
                    h("summary", null, tr("example.show")),
                    h("p", { className: "wuli-example-solution" }, example.solution),
                    example.answer
                      ? h("div", { className: "wuli-example-answer" }, tr("example.answer") + ": " + example.answer)
                      : null
                  )
                : example.answer
                  ? h("div", { className: "wuli-example-answer" }, tr("example.answer") + ": " + example.answer)
                  : null
            )
          ),
          h(
            "div",
            { className: "wuli-section" },
            h(
              "button",
              {
                type: "button",
                className: "wuli-btn",
                onClick: function () {
                  props.onPrompt(
                    "请先加载 wuli-coach 技能，参考「" +
                      model.name +
                      "」的典型例题，给我出一道同模型的变式题并用 wuli_question 生成题目卡（先不要给答案）。"
                  );
                },
              },
              h(Glyph, { name: "practice", size: 16 }),
              tr("example.practice")
            )
          )
        );
      } else {
        content = h(
          React.Fragment,
          null,
          h(
            "div",
            { className: "wuli-section" },
            h("h3", { className: "wuli-section-title" }, tr("section.summary")),
            h("div", { className: "wuli-panel-card" }, h("p", { className: "wuli-essence" }, model.summary))
          ),
          h(
            "div",
            { className: "wuli-section" },
            h("h3", { className: "wuli-section-title" }, tr("section.essence")),
            h("div", { className: "wuli-panel-card" }, h("p", { className: "wuli-essence" }, model.essence))
          ),
          h(
            "div",
            { className: "wuli-section" },
            h("h3", { className: "wuli-section-title" }, tr("section.recognize")),
            h(
              "ul",
              { className: "wuli-bullets" },
              (model.recognize || []).map(function (item, index) {
                return h("li", { key: index }, item);
              })
            )
          ),
          h(
            "div",
            { className: "wuli-section" },
            h("h3", { className: "wuli-section-title" }, tr("section.laws")),
            h(
              "div",
              { className: "wuli-law-list" },
              (model.laws || []).map(function (law, index) {
                return h("span", { key: index, className: "wuli-law" }, law);
              })
            )
          )
        );
      }

      return h(
        "div",
        { className: "wuli-detail" },
        h(
          "button",
          { type: "button", className: "wuli-btn wuli-btn-ghost wuli-back", onClick: props.onBack },
          h(Glyph, { name: "back", size: 16 }),
          tr("detail.back")
        ),
        h(
          "div",
          { className: "wuli-detail-head" },
          h(
            "div",
            null,
            h(
              "div",
              { className: "wuli-detail-kicker" },
              h("span", { className: "wuli-dot wuli-dot-" + model.category }),
              h("span", null, cat ? tr(cat.key) : model.category),
              h("span", null, "·"),
              h("span", null, model.chapter),
              h("span", null, "·"),
              h("span", { className: "wuli-stars", title: tr("difficulty." + dif) }, difficultyStars(dif))
            ),
            h(
              "h2",
              { className: "wuli-detail-title" },
              model.name,
              model.en ? h("span", { className: "wuli-card-en" }, model.en) : null
            ),
            h(
              "div",
              { className: "wuli-tags" },
              (model.tags || []).map(function (tag) {
                return h("span", { key: tag, className: "wuli-tag" }, tag);
              })
            )
          ),
          h(
            "div",
            { className: "wuli-detail-actions" },
            h(
              "button",
              {
                type: "button",
                className: "wuli-btn wuli-btn-primary",
                onClick: function () {
                  props.onPrompt("/wuli " + model.name);
                },
              },
              h(Glyph, { name: "learn", size: 16 }),
              tr("detail.learn")
            ),
            h(
              "button",
              {
                type: "button",
                className: "wuli-btn",
                onClick: function () {
                  props.onPrompt("/wuli-id 围绕「" + model.name + "」出识别题");
                },
              },
              h(Glyph, { name: "identify", size: 16 }),
              tr("detail.quiz")
            )
          )
        ),
        h(
          "div",
          { className: "wuli-tabs", role: "tablist", "aria-label": tr("detail.tabs") },
          tabs.map(function (item) {
            const active = tab === item.id;
            return h(
              "button",
              {
                key: item.id,
                type: "button",
                role: "tab",
                "aria-selected": active,
                className: "wuli-tab" + (active ? " active" : ""),
                onClick: function () {
                  setTab(item.id);
                },
              },
              tr(item.key)
            );
          })
        ),
        h("div", { className: "wuli-tab-body", role: "tabpanel" }, content),
        relatedModels.length
          ? h(
              "div",
              { className: "wuli-section" },
              h("h3", { className: "wuli-section-title" }, tr("section.related")),
              h(
                "div",
                { className: "wuli-related" },
                relatedModels.map(function (rel) {
                  return h(
                    "button",
                    {
                      key: rel.id,
                      type: "button",
                      className: "wuli-related-chip",
                      onClick: function () {
                        props.onOpenModel(rel.id);
                      },
                    },
                    rel.name
                  );
                })
              )
            )
          : null
      );
    }

    /** Main-panel occupant: catalog browser, quick actions and model detail cards. */
    function WuliPanel(props) {
      const tr = resolveT(props);
      const startPrompt = props && typeof props.startPrompt === "function" ? props.startPrompt : function () {};
      const rootRef = useRef(null);
      const [query, setQuery] = useState("");
      const [category, setCategory] = useState("all");
      const [selectedId, setSelectedId] = useState(null);

      const filtered = useMemo(
        function () {
          return ALL_MODELS.filter(function (model) {
            if (category !== "all" && model.category !== category) return false;
            return matchesQuery(model, query);
          });
        },
        [category, query]
      );

      useEffect(
        function () {
          const node = rootRef.current;
          if (node && typeof node.scrollTo === "function") node.scrollTo({ top: 0 });
        },
        [selectedId]
      );

      const selected = selectedId
        ? ALL_MODELS.find(function (model) {
            return model.id === selectedId;
          }) || null
        : null;

      function openModel(id) {
        setSelectedId(id);
      }

      function openPrompt(prompt) {
        startPrompt(prompt);
      }

      return h(
        "div",
        { className: "wuli-root", "data-wuli-panel": "true", ref: rootRef },
        h("style", null, PANEL_CSS),
        h(
          "div",
          { className: "wuli-inner" },
          h(Hero, { tr: tr }),
          selected
            ? h(DetailView, {
                key: selected.id,
                model: selected,
                tr: tr,
                onBack: function () {
                  setSelectedId(null);
                },
                onOpenModel: openModel,
                onPrompt: openPrompt,
              })
            : h(HomeView, {
                tr: tr,
                query: query,
                setQuery: setQuery,
                category: category,
                setCategory: setCategory,
                filtered: filtered,
                onOpenModel: openModel,
                onPrompt: openPrompt,
              })
        )
      );
    }

    const inject = ["slots", "locale", "uiWorkspace"];

    function apply(ctx) {
      ctx.effect(
        function () {
          return ctx.locale.register(NS, { zh: MESSAGES.zh, en: MESSAGES.en });
        },
        "wuli-models: dictionaries"
      );
      const t = ctx.locale.bind(NS);

      // slots.inject runs the callback under the caller's effect and
      // re-runs it whenever the named slot's declaration lifetime changes,
      // so both registrations follow the sidebar / layout lifecycle.
      ctx.slots.inject("main", function () {
        return ctx.slots.register(
          {
            name: "main",
            key: PANEL_ID,
            locale: NS,
            inject: function () {
              return {
                startPrompt: function (prompt) {
                  try {
                    if (ctx.uiWorkspace && typeof ctx.uiWorkspace.startSession === "function") {
                      ctx.uiWorkspace.startSession(undefined, { prompt: prompt, whenDraftExists: "append" });
                    }
                  } catch (error) {
                    if (typeof console !== "undefined" && console.warn) {
                      console.warn("[wuli-models] failed to start a session with prompt:", error);
                    }
                  }
                },
              };
            },
          },
          WuliPanel
        );
      });

      ctx.slots.inject("sidebar.panellist", function () {
        return ctx.slots.register(
          {
            name: "sidebar.panellist",
            id: PANEL_ID,
            order: 20,
            locale: NS,
            label: function () {
              return t("panel.label");
            },
          },
          WuliIcon
        );
      });
    }

    exports.PANEL_ID = PANEL_ID;
    exports.NS = NS;
    exports.WULI_DATA = CLIENT_DATA;
    exports.WULI_MESSAGES = MESSAGES;
    exports.WuliIcon = WuliIcon;
    exports.WuliPanel = WuliPanel;
    exports.apply = apply;
    exports.inject = inject;
    return module.exports;
  },
});
