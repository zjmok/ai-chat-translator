export { translateMarkdown, extractTranslatableTexts } from "./markdown-ast"

/** 计算文本的 SHA-256 哈希（用于缓存 key） */
export async function hashText(text: string): Promise<string> {
  const encoder = new TextEncoder()
  const data = encoder.encode(text)
  const hashBuffer = await crypto.subtle.digest("SHA-256", data)
  const hashArray = Array.from(new Uint8Array(hashBuffer))
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("")
}

/**
 * 长文本分片。
 * 按段落 → 句子 → 换行 → 强制 切分，避免在词中间断开。
 * @param maxChars 单片最大字符数（默认 4500）
 */
export function chunkText(text: string, maxChars: number = 4500): string[] {
  if (text.length <= maxChars) return [text]

  const chunks: string[] = []
  let remaining = text

  while (remaining.length > 0) {
    if (remaining.length <= maxChars) {
      chunks.push(remaining)
      break
    }

    // 优先在段落边界切分
    let splitIndex = remaining.lastIndexOf("\n\n", maxChars)
    if (splitIndex === -1 || splitIndex < maxChars * 0.3) {
      // 次选：句子边界
      splitIndex = remaining.lastIndexOf(". ", maxChars)
    }
    if (splitIndex === -1 || splitIndex < maxChars * 0.3) {
      // 再次：换行
      splitIndex = remaining.lastIndexOf("\n", maxChars)
    }
    if (splitIndex === -1 || splitIndex < maxChars * 0.3) {
      // 兜底：强制切分
      splitIndex = maxChars
    }

    chunks.push(remaining.substring(0, splitIndex + 1))
    remaining = remaining.substring(splitIndex + 1)
  }

  return chunks
}
