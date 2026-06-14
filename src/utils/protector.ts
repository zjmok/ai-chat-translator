export interface ProtectedSegment {
  type: "code" | "inline-code" | "math" | "math-block" | "link"
  placeholder: string
  content: string
}

const PLACEHOLDER_PREFIX = "XZP"

/**
 * Normalize Markdown list items and headings to prevent translation APIs
 * from stripping leading spaces/symbols. Restores them after translation.
 *
 * Uses distinct markers for ordered (OL) vs unordered (UL) lists so
 * denormalizeMarkdown can restore the original list type.
 */
export function normalizeMarkdown(text: string): string {
  return text
    // Preserve heading symbols: "### xxx" → "XH3xxx"
    .replace(/^(#{1,6})\s*/gm, (_, hashes) => `XH${hashes.length}X`)
    // Preserve numbered list markers first: "1. xxx" → "XO1xxx"
    .replace(/^(\s*)(\d+)\.\s*/gm, "$1XO$2X")
    // Preserve unordered list markers: "- xxx" or "* xxx" → "XUX"
    .replace(/^(\s*)([-*+])\s*/gm, "$1XUX")
    // Preserve blockquote markers: "> xxx" → "XQX"
    .replace(/^(\s*)>\s*/gm, "$1XQX")
    // Preserve horizontal rules: "---" / "***" etc.
    .replace(/^(\s*)([-*_]{3,})\s*$/gm, "$1XRX")
}

export function denormalizeMarkdown(text: string): string {
  return text
    // Restore headings: "XH3X" → "### "
    .replace(/XH(\d)X/g, (_, n) => `${"#".repeat(Number(n))} `)
    // Restore ordered lists: "XO1X" → "1. "
    .replace(/XO(\d+)X/g, "$1. ")
    // Restore unordered lists
    .replace(/XUX/g, "- ")
    .replace(/XQX/g, "> ")
    .replace(/XRX/g, "---")
}

/**
 * Protect code blocks, inline code, and math formulas from translation.
 * Returns the text with placeholders and the list of protected segments.
 */
export function protectText(text: string): { protectedText: string; segments: ProtectedSegment[] } {
  const segments: ProtectedSegment[] = []
  let counter = 0
  let result = text

  const makePlaceholder = (type: ProtectedSegment["type"]) => {
    const placeholder = `${PLACEHOLDER_PREFIX}${counter++}${type.toUpperCase()}Z`
    return placeholder
  }

  // 1. Fenced code blocks (``` ... ```)
  result = result.replace(/```[\s\S]*?```/g, (match) => {
    const placeholder = makePlaceholder("code")
    segments.push({ type: "code", placeholder, content: match })
    return placeholder
  })

  // 2. Math blocks ($$ ... $$)
  result = result.replace(/\$\$[\s\S]*?\$\$/g, (match) => {
    const placeholder = makePlaceholder("math-block")
    segments.push({ type: "math-block", placeholder, content: match })
    return placeholder
  })

  // 3. Inline math ($ ... $) - not inside code
  result = result.replace(/\$[^\$\n]+?\$/g, (match) => {
    const placeholder = makePlaceholder("math")
    segments.push({ type: "math", placeholder, content: match })
    return placeholder
  })

  // 4. Inline code (` ... `) - not inside code blocks
  result = result.replace(/`[^`\n]+?`/g, (match) => {
    const placeholder = makePlaceholder("inline-code")
    segments.push({ type: "inline-code", placeholder, content: match })
    return placeholder
  })

  // 5. Markdown links [text](url) - protect from translation
  result = result.replace(/\[([^\[\]]*?)\]\(([^)]+?)\)/g, (match) => {
    const placeholder = makePlaceholder("link")
    segments.push({ type: "link", placeholder, content: match })
    return placeholder
  })

  console.log("[AI Chat Translator] protectText: input length:", text.length, "output length:", result.length, "segments:", segments.length)
  return { protectedText: result, segments }
}

/**
 * Restore protected segments back into translated text.
 */
export function restoreText(translatedText: string, segments: ProtectedSegment[]): string {
  let result = translatedText
  for (const segment of segments) {
    const before = result
    result = result.replace(segment.placeholder, segment.content)
    if (before === result) {
      console.warn("[AI Chat Translator] restoreText: placeholder NOT found:", JSON.stringify(segment.placeholder.substring(0, 30)), "type:", segment.type)
    }
  }
  console.log("[AI Chat Translator] restoreText: input length:", translatedText.length, "output length:", result.length, "segments:", segments.length)
  return result
}
