import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { findModel } from "./catalog.js";
import {
  renderSolutionPage
} from "./solution-page.js";

export class SolutionValidationError extends Error {
  issues;
  constructor(issues) {
    super(issues.join(`
`));
    this.name = "SolutionValidationError";
    this.issues = issues;
  }
}
const FIGURE_HINT_RE = /如图|图中|图示|见图|图甲|图乙|图丙|图丁|装置图|电路图|受力图|光路图|轨迹图|示意图|图形|图像|下图|上图|右图|左图|题图|附图|图\s*[0-9０-９]/;
export function problemNeedsFigure(text) {
  return FIGURE_HINT_RE.test(text);
}
const MAX_FIGURE_COUNT = 6;
const MAX_FIGURE_BYTES = 6 * 1024 * 1024;
const IMAGE_MIME = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml"
};
function svgDataUri(svg) {
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
}
function looksLikeSvg(text) {
  return /<svg[\s>]/i.test(text) && /<\/svg>/i.test(text);
}
function imageFileToDataUri(file, label, issues) {
  if (!existsSync(file)) {
    issues.push(`${label}的图片文件不存在：${file}（请检查路径；或改用 svg 直接传 SVG 源码）。`);
    return;
  }
  const ext = extname(file).toLowerCase();
  const mime = IMAGE_MIME[ext];
  if (!mime) {
    issues.push(`${label}的图片格式不支持：${ext || "无扩展名"}（支持 png / jpg / jpeg / webp / gif / svg）。`);
    return;
  }
  let buf;
  try {
    buf = readFileSync(file);
  } catch (error) {
    issues.push(`${label}读取失败：${file}（${error instanceof Error ? error.message : String(error)}）。`);
    return;
  }
  if (!buf.length) {
    issues.push(`${label}是空文件：${file}。`);
    return;
  }
  if (buf.length > MAX_FIGURE_BYTES) {
    issues.push(`${label}图片过大（${(buf.length / 1024 / 1024).toFixed(1)} MB，上限 6 MB）：请压缩后再传。`);
    return;
  }
  return `data:${mime};base64,${buf.toString("base64")}`;
}
export function normalizeFigures(raw, projectDir, issues) {
  const values = raw === undefined || raw === null || raw === "" ? [] : Array.isArray(raw) ? raw : [raw];
  if (values.length > MAX_FIGURE_COUNT) {
    issues.push(`figures 最多 ${MAX_FIGURE_COUNT} 张图，请只保留题目真正需要的图。`);
  }
  const figures = [];
  values.slice(0, MAX_FIGURE_COUNT).forEach((item, idx) => {
    const label = `第 ${idx + 1} 张图`;
    const rec = asRecord(item);
    const strItem = typeof item === "string" ? item.trim() : "";
    const obj = rec ?? (strItem ? /^data:image\//i.test(strItem) ? { src: strItem } : looksLikeSvg(strItem) ? { svg: strItem } : { path: strItem } : undefined);
    if (!obj) {
      issues.push(`${label}格式不对：需要对象 { path | svg | src, caption?, alt? }。`);
      return;
    }
    let src = "";
    const rawSvg = typeof obj.svg === "string" ? obj.svg.trim() : "";
    const rawSrc = cleanText(obj.src);
    const rawPath = cleanText(obj.path);
    if (rawSvg) {
      if (!looksLikeSvg(rawSvg)) {
        issues.push(`${label}的 svg 必须是完整的 <svg …>…</svg> 源码。`);
        return;
      }
      src = svgDataUri(rawSvg);
    } else if (rawSrc) {
      if (/^data:image\//i.test(rawSrc)) {
        if (rawSrc.length < 32 || !rawSrc.includes(",")) {
          issues.push(`${label}的 data URI 不完整：需要 data:image/...;base64,... 形式。`);
          return;
        }
        src = rawSrc;
      } else if (looksLikeSvg(rawSrc)) {
        src = svgDataUri(rawSrc);
      } else {
        src = resolveImagePath(rawSrc, projectDir, label, issues) ?? "";
      }
    } else if (rawPath) {
      src = resolveImagePath(rawPath, projectDir, label, issues) ?? "";
    }
    if (!src) {
      if (!rawSvg && !rawSrc && !rawPath) {
        issues.push(`${label}缺少图片：请用 path 传本地图片路径、用 svg 传完整 SVG 源码，或用 src 传 data:image URI。`);
      }
      return;
    }
    const caption = cleanText(obj.caption);
    const alt = cleanText(obj.alt);
    figures.push({
      src,
      ...caption ? { caption } : {},
      ...alt ? { alt } : {}
    });
  });
  return figures;
}
function resolveImagePath(raw, projectDir, label, issues) {
  let p = raw;
  if (/^file:\/\//i.test(p)) {
    try {
      p = fileURLToPath(p);
    } catch {
      issues.push(`${label}的图片路径无法解析：${raw}。`);
      return;
    }
  }
  if (!isAbsolute(p)) {
    if (!projectDir) {
      issues.push(`${label}用了相对路径「${raw}」，但当前没有项目目录可解析；请改成绝对路径，或用 svg 传源码。`);
      return;
    }
    p = resolve(projectDir, p);
  }
  return imageFileToDataUri(p, label, issues);
}
export const MISSING_FIGURE_ISSUE = "题干提到图示（如「如图」「图中」「图甲」「图像」等），必须用 figures 提供题图：可传图片文件路径（path，自动内联）、内联 SVG 源码（svg），或 data:image URI（src）；不能只把图写成文字描述，也不能省略题图。";
function asRecord(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : undefined;
}
function cleanText(value) {
  if (typeof value === "string")
    return value.replace(/\r\n?/g, `
`).trim();
  if (typeof value === "number" && Number.isFinite(value))
    return String(value);
  return "";
}
function textList(value) {
  if (Array.isArray(value))
    return value.map((item) => cleanText(item)).filter(Boolean);
  const one = cleanText(value);
  return one ? [one] : [];
}
function normalizeModels(raw, catalog, hrefFor, warnings) {
  const values = Array.isArray(raw) ? raw : raw === undefined || raw === null || raw === "" ? [] : [raw];
  const tokens = values.flatMap((value) => cleanText(value).split(/[、,，]/)).map((token) => token.trim()).filter(Boolean);
  const models = [];
  const seen = new Set;
  for (const token of tokens) {
    const card = findModel(catalog, token);
    if (card) {
      if (seen.has(card.id))
        continue;
      seen.add(card.id);
      const href = hrefFor?.(card.id);
      models.push(href ? { name: card.name, href } : { name: card.name });
      continue;
    }
    if (seen.has(token))
      continue;
    seen.add(token);
    warnings.push(`模型「${token}」不在模型库中，页面里只显示为普通标签（可先用 wuli_catalog 核对名称或 id）。`);
    models.push({ name: token });
  }
  return models;
}
function normalizeQuiz(raw, stepNo, issues) {
  const rec = asRecord(raw);
  if (!rec) {
    issues.push(`第 ${stepNo} 步的 quiz 必须是对象（包含 question、options、answer）。`);
    return;
  }
  const question = cleanText(rec.question);
  if (!question)
    issues.push(`第 ${stepNo} 步的自测题缺少 question。`);
  const options = (Array.isArray(rec.options) ? rec.options : []).map((o) => cleanText(o)).filter(Boolean);
  if (options.length < 2 || options.length > 8)
    issues.push(`第 ${stepNo} 步的自测题 options 需要 2~8 个非空选项。`);
  if (new Set(options).size !== options.length)
    issues.push(`第 ${stepNo} 步的自测题 options 不能有重复项。`);
  const rawAnswer = cleanText(rec.answer);
  let answer = "";
  if (!rawAnswer) {
    issues.push(`第 ${stepNo} 步的自测题缺少 answer（填正确选项的完整文字）。`);
  } else {
    if (options.includes(rawAnswer)) {
      answer = rawAnswer;
    } else {
      const loose = rawAnswer.replace(/\s+/g, "");
      const matched = options.find((o) => o.replace(/\s+/g, "") === loose);
      if (matched) {
        answer = matched;
      } else if (/^[A-Ha-h]$/.test(rawAnswer)) {
        const idx = rawAnswer.toUpperCase().charCodeAt(0) - 65;
        if (idx < options.length)
          answer = options[idx];
      } else if (/^\d+$/.test(rawAnswer)) {
        const idx = Number(rawAnswer) - 1;
        if (idx >= 0 && idx < options.length)
          answer = options[idx];
      }
    }
    if (!answer)
      issues.push(`第 ${stepNo} 步的自测题 answer「${rawAnswer}」与 options 中任何一项都不匹配（请直接填正确选项的完整文字）。`);
  }
  const explanation = cleanText(rec.explanation);
  if (!question || !answer)
    return;
  return { question, options, answer, ...explanation ? { explanation } : {} };
}
function normalizeSteps(raw, issues) {
  if (!Array.isArray(raw) || raw.length === 0) {
    issues.push("steps 需要是一个非空数组（建议 3~8 步）。");
    return [];
  }
  if (raw.length > 12)
    issues.push("steps 最多 12 步，请合并或精简。");
  const steps = [];
  raw.forEach((item, idx) => {
    const no = idx + 1;
    const rec = asRecord(item);
    if (!rec) {
      issues.push(`第 ${no} 步必须是对象（包含 title 和 body）。`);
      return;
    }
    const title = cleanText(rec.title);
    const body = cleanText(rec.body);
    if (!title)
      issues.push(`第 ${no} 步缺少 title。`);
    if (!body)
      issues.push(`第 ${no} 步缺少 body。`);
    const formula = cleanText(rec.formula);
    const hint = cleanText(rec.hint);
    const quiz = rec.quiz === undefined || rec.quiz === null ? undefined : normalizeQuiz(rec.quiz, no, issues);
    if (!title || !body)
      return;
    steps.push({
      title,
      body,
      ...formula ? { formula } : {},
      ...hint ? { hint } : {},
      ...quiz ? { quiz } : {}
    });
  });
  return steps;
}
export function prepareSolution(input, catalog, hrefFor, projectDir) {
  const rec = asRecord(input);
  if (!rec)
    throw new SolutionValidationError(["输入必须是一个对象。"]);
  const issues = [];
  const warnings = [];
  const title = cleanText(rec.title);
  const problem = cleanText(rec.problem);
  const answer = cleanText(rec.answer);
  if (!title)
    issues.push("缺少 title（一句话题目名）。");
  if (!problem)
    issues.push("缺少 problem（逐字转录后的完整题干）。");
  if (!answer)
    issues.push("缺少 answer（最终答案，按设问逐条给出，带单位和方向）。");
  const steps = normalizeSteps(rec.steps, issues);
  const models = normalizeModels(rec.models, catalog, hrefFor, warnings);
  const figures = normalizeFigures(rec.figures, projectDir, issues);
  if (problem && problemNeedsFigure(problem) && figures.length === 0)
    issues.push(MISSING_FIGURE_ISSUE);
  const given = textList(rec.given);
  const pitfalls = textList(rec.pitfalls);
  const verify = cleanText(rec.verify);
  const next = cleanText(rec.next);
  if (issues.length)
    throw new SolutionValidationError(issues);
  return {
    data: {
      title,
      problem,
      figures,
      given,
      models,
      steps,
      answer,
      verify: verify || undefined,
      pitfalls,
      next: next || undefined
    },
    warnings
  };
}
function modelHrefFactory(webIndexPath, solutionDir) {
  if (!webIndexPath || !existsSync(webIndexPath))
    return;
  const rel = relative(solutionDir, webIndexPath);
  let base;
  if (!rel) {
    base = pathToFileURL(webIndexPath).href;
  } else if (isAbsolute(rel)) {
    base = pathToFileURL(webIndexPath).href;
  } else {
    base = rel.split(sep).join("/").split("/").map((seg) => seg === ".." || seg === "." ? seg : encodeURIComponent(seg)).join("/");
  }
  return (modelId) => `${base}#models/${encodeURIComponent(modelId)}`;
}
export function shortHash(...parts) {
  return createHash("sha1").update(parts.join("\x00")).digest("hex").slice(0, 6);
}
export function stampOf(date) {
  return date.toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
}
export function formatLocalTime(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
export function openInDefaultBrowser(file) {
  try {
    let cmd;
    let args;
    if (process.platform === "win32") {
      cmd = "cmd.exe";
      args = ["/c", "start", "", file];
    } else if (process.platform === "darwin") {
      cmd = "open";
      args = [file];
    } else {
      cmd = "xdg-open";
      args = [file];
    }
    const child = spawn(cmd, args, { detached: true, stdio: "ignore", windowsHide: true });
    child.on("error", () => {});
    child.unref();
    return { opened: true };
  } catch (error) {
    return { opened: false, error: error instanceof Error ? error.message : String(error) };
  }
}
export async function writeSolutionPage(input, opts) {
  const dir = join(opts.projectDir, ".dsh", "wuli-solutions");
  const hrefFor = modelHrefFactory(opts.webIndexPath, dir);
  const { data, warnings } = prepareSolution(input, opts.catalog, hrefFor, opts.projectDir);
  const now = opts.now();
  const baseId = `${stampOf(now)}-${shortHash(data.title, data.problem)}`;
  await mkdir(dir, { recursive: true });
  let pageId = baseId;
  let file = join(dir, `${pageId}.html`);
  for (let n = 2;existsSync(file); n += 1) {
    pageId = `${baseId}-${n}`;
    file = join(dir, `${pageId}.html`);
  }
  const html = renderSolutionPage(data, { pageId, generatedAt: formatLocalTime(now) });
  await writeFile(file, html, "utf8");
  let opened = false;
  let openError;
  if (opts.open !== false) {
    const openFile = opts.openFile ?? openInDefaultBrowser;
    try {
      const result = await openFile(file);
      opened = result.opened;
      openError = result.error;
    } catch (error) {
      openError = error instanceof Error ? error.message : String(error);
    }
  }
  return {
    file,
    fileUrl: pathToFileURL(file).href,
    title: data.title,
    steps: data.steps.length,
    quizzes: data.steps.filter((step) => step.quiz).length,
    figures: data.figures.length,
    opened,
    ...openError ? { openError } : {},
    warnings
  };
}
