export interface ProtectedSegment {
  type: "code" | "inline-code" | "math" | "math-block"
  placeholder: string
  content: string
}

const PLACEHOLDER_PREFIX = "\x00PROT"

/**
 * Normalize Markdown list items and headings to prevent translation APIs
 * from stripping leading spaces/symbols. Restores them after translation.
 */
export function normalizeMarkdown(text: string): string {
  return text
    // Preserve heading symbols: "### xxx" → "HEADING3_xxx"
    .replace(/^(#{1,6})\s*/gm, (_, hashes) => `HEADING${hashes.length}_`)
    // Preserve list markers: "- xxx" or "* xxx" → "LISTITEM_xxx"
    .replace(/^(\s*)([-*+])\s*/gm, "$1LISTITEM_")
    // Preserve numbered list markers: "1. xxx" → "LISTITEM_xxx"
    .replace(/^(\s*)(\d+\.)\s*/gm, "$1LISTITEM_")
    // Preserve blockquote markers: "> xxx" → "QUOTE_xxx"
    .replace(/^(\s*)>\s*/gm, "$1QUOTE_")
    // Preserve horizontal rules: "---" / "***" etc.
    .replace(/^(\s*)([-*_]{3,})\s*$/gm, "$1RULE_")
}

export function denormalizeMarkdown(text: string): string {
  return text
    .replace(/HEADING(\d)_/g, (_, n) => `${"#".repeat(Number(n))} `)
    .replace(/LISTITEM_/g, "- ")
    .replace(/QUOTE_/g, "> ")
    .replace(/RULE_/g, "---")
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
    const placeholder = `${PLACEHOLDER_PREFIX}${counter++}${type}\x00`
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

  console.log("[Lingua Flow] protectText: input length:", text.length, "output length:", result.length, "segments:", segments.length)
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
      console.warn("[Lingua Flow] restoreText: placeholder NOT found:", JSON.stringify(segment.placeholder.substring(0, 30)), "type:", segment.type)
    }
  }
  console.log("[Lingua Flow] restoreText: input length:", translatedText.length, "output length:", result.length, "segments:", segments.length)
  return result
}
