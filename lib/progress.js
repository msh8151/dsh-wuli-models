import { mkdir, readFile, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"

export const LEVEL_LABEL = {
  1: "⭐ 认得出来（能说出模型名和核心思路）",
  2: "⭐⭐ 会套用（能独立按步骤解标准题）",
  3: "⭐⭐⭐ 能讲清（能推导方程并处理变式）",
}

export function emptyProgress() {
  return { learned: {}, identify: { attempts: 0, correct: 0, wrongModels: {} }, updatedAt: new Date(0).toISOString() }
}

/** 进度文件路径：<projectDir>/.dsh/wuli-progress.json。 */
export function progressFile(projectDir) {
  return join(projectDir, ".dsh", "wuli-progress.json")
}

export async function readProgress(projectDir) {
  try {
    const raw = JSON.parse(await readFile(progressFile(projectDir), "utf8"))
    return {
      learned: raw.learned ?? {},
      identify: {
        attempts: raw.identify?.attempts ?? 0,
        correct: raw.identify?.correct ?? 0,
        wrongModels: raw.identify?.wrongModels ?? {},
      },
      updatedAt: raw.updatedAt ?? new Date(0).toISOString(),
    }
  } catch (error) {
    if (error.code !== "ENOENT") throw error
    return emptyProgress()
  }
}

export async function writeProgress(projectDir, progress) {
  const file = progressFile(projectDir)
  await mkdir(dirname(file), { recursive: true })
  if (!progress.updatedAt) progress.updatedAt = new Date().toISOString()
  await writeFile(file, JSON.stringify(progress, null, 2) + "\n", "utf8")
}
