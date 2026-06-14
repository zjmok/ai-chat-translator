export { translateMarkdown, extractTranslatableTexts } from "./markdown-ast"
export { extractTranslatableSegments, extractTextWithPlaceholders, type TranslatableSegment } from "./dom-walker"

export async function hashText(text: string): Promise<string> {
  const encoder = new TextEncoder()
  const data = encoder.encode(text)
  const hashBuffer = await crypto.subtle.digest("SHA-256", data)
  const hashArray = Array.from(new Uint8Array(hashBuffer))
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("")
}

export function chunkText(text: string, maxChars: number = 4500): string[] {
  if (text.length <= maxChars) return [text]

  const chunks: string[] = []
  let remaining = text

  while (remaining.length > 0) {
    if (remaining.length <= maxChars) {
      chunks.push(remaining)
      break
    }

    // Try to split at paragraph boundary
    let splitIndex = remaining.lastIndexOf("\n\n", maxChars)
    if (splitIndex === -1 || splitIndex < maxChars * 0.3) {
      // Try sentence boundary
      splitIndex = remaining.lastIndexOf(". ", maxChars)
    }
    if (splitIndex === -1 || splitIndex < maxChars * 0.3) {
      // Try newline
      splitIndex = remaining.lastIndexOf("\n", maxChars)
    }
    if (splitIndex === -1 || splitIndex < maxChars * 0.3) {
      // Force split
      splitIndex = maxChars
    }

    chunks.push(remaining.substring(0, splitIndex + 1))
    remaining = remaining.substring(splitIndex + 1)
  }

  return chunks
}
