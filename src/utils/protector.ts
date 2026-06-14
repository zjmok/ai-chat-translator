export interface ProtectedSegment {
  type: "code" | "inline-code" | "math" | "math-block"
  placeholder: string
  content: string
}

const PLACEHOLDER_PREFIX = "\x00PROT"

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
