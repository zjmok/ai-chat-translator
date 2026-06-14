import { marked } from "marked"

/**
 * Markdown AST-based translation using marked's lexer.
 *
 * Flow:
 *   Markdown → marked lexer → tokens → translate text tokens → reconstruct Markdown
 *
 * Structure (headings, lists, code blocks, links, etc.) is fully preserved.
 * Only text content is sent to the translator.
 *
 * Uses marked (already a project dependency) instead of unified/remark
 * to avoid Plasmo/Parcel incompatibility with vfile's package.json imports field.
 */

interface TextSegment {
  /** The text to translate */
  text: string
  /** Callback to replace the text after translation */
  replace: (translated: string) => void
}

/**
 * Extract translatable text segments from Markdown tokens.
 * Recursively walks the token tree, collecting text content
 * while skipping code blocks, inline code, and math.
 */
function extractFromTokens(tokens: marked.Token[]): TextSegment[] {
  const segments: TextSegment[] = []

  for (const token of tokens) {
    switch (token.type) {
      case "code":
      case "codespan":
        // Skip code blocks and inline code entirely
        break

      case "heading":
      case "paragraph":
      case "strong":
      case "em":
      case "del":
        if ("tokens" in token && token.tokens) {
          segments.push(...extractFromTokens(token.tokens))
        } else if ("text" in token) {
          const trimmed = token.text.trim()
          if (trimmed) {
            const original = token.text
            segments.push({
              text: original,
              replace: (t: string) => { token.text = t },
            })
          }
        }
        break

      case "link":
      case "image":
        // Translate link/image title/alt text, but NOT the URL
        if ("tokens" in token && token.tokens) {
          segments.push(...extractFromTokens(token.tokens))
        }
        break

      case "list": {
        const listToken = token as marked.Tokens.List
        for (const item of listToken.items) {
          segments.push(...extractFromTokens(item.tokens))
        }
        break
      }

      case "list_item": {
        const liToken = token as marked.Tokens.ListItem
        segments.push(...extractFromTokens(liToken.tokens))
        break
      }

      case "blockquote": {
        const bqToken = token as marked.Tokens.Blockquote
        segments.push(...extractFromTokens(bqToken.tokens))
        break
      }

      case "table": {
        const tableToken = token as marked.Tokens.Table
        for (const cell of tableToken.header) {
          segments.push(...extractFromTokens(cell.tokens))
        }
        for (const row of tableToken.rows) {
          for (const cell of row) {
            segments.push(...extractFromTokens(cell.tokens))
          }
        }
        break
      }

      case "text":
        if ("tokens" in token && token.tokens) {
          segments.push(...extractFromTokens(token.tokens))
        } else {
          const trimmed = token.text.trim()
          if (trimmed) {
            const original = token.text
            segments.push({
              text: original,
              replace: (t: string) => { token.text = t },
            })
          }
        }
        break

      case "html":
        // Skip raw HTML blocks
        break

      default:
        // For space, hr, etc. — skip
        break
    }
  }

  return segments
}

/**
 * Reconstruct Markdown from modified tokens.
 * Each block-level element produces one string (possibly multiline).
 * @param compact - If true, join blocks with single newline instead of blank line.
 *                   Used when original markdown has no blank-line separation.
 */
function tokensToMarkdown(tokens: marked.Token[], compact = false): string {
  const blocks: string[] = []

  for (const token of tokens) {
    switch (token.type) {
      case "heading": {
        const h = token as marked.Tokens.Heading
        const prefix = "#".repeat(h.depth) + " "
        blocks.push(prefix + renderInlineTokens(h.tokens))
        break
      }
      case "paragraph": {
        const p = token as marked.Tokens.Paragraph
        blocks.push(renderInlineTokens(p.tokens))
        break
      }
      case "code": {
        const c = token as marked.Tokens.Code
        blocks.push("```" + (c.lang ?? "") + "\n" + c.text + "\n```")
        break
      }
      case "list": {
        const list = token as marked.Tokens.List
        const lines: string[] = []
        for (let i = 0; i < list.items.length; i++) {
          const item = list.items[i]
          const prefix = list.ordered ? `${list.start + i}. ` : "- "
          const content = renderListItemContent(item.tokens, prefix)
          lines.push(content)
        }
        blocks.push(lines.join("\n"))
        break
      }
      case "blockquote": {
        const bq = token as marked.Tokens.Blockquote
        const inner = tokensToMarkdown(bq.tokens)
        blocks.push(inner.split("\n").map((l: string) => "> " + l).join("\n"))
        break
      }
      case "table": {
        const t = token as marked.Tokens.Table
        const lines: string[] = []
        const headerCells = t.header.map((c) => renderInlineTokens(c.tokens))
        lines.push("| " + headerCells.join(" | ") + " |")
        lines.push("| " + t.header.map(() => "---").join(" | ") + " |")
        for (const row of t.rows) {
          const cells = row.map((c) => renderInlineTokens(c.tokens))
          lines.push("| " + cells.join(" | ") + " |")
        }
        blocks.push(lines.join("\n"))
        break
      }
      case "hr":
        blocks.push("---")
        break
      case "space":
        // Skip — block separation is handled by join
        break
      case "html":
        blocks.push((token as marked.Tokens.HTML).text)
        break
      default:
        if ("text" in token) {
          blocks.push((token as any).text as string)
        }
        break
    }
  }

  return blocks.join(compact ? "\n" : "\n\n")
}

/**
 * Render a list item's tokens, handling nested lists.
 * Nested lists are rendered on new lines with proper indentation.
 */
function renderListItemContent(tokens: marked.Token[], prefix: string): string {
  const inlineParts: string[] = []
  const nestedBlocks: string[] = []

  for (const token of tokens) {
    switch (token.type) {
      case "text": {
        const t = token as marked.Tokens.Text
        if ("tokens" in t && t.tokens) {
          inlineParts.push(renderInlineTokens(t.tokens))
        } else {
          inlineParts.push(t.text)
        }
        break
      }
      case "list": {
        const list = token as marked.Tokens.List
        const lines: string[] = []
        for (let i = 0; i < list.items.length; i++) {
          const item = list.items[i]
          const itemPrefix = list.ordered ? `${list.start + i}. ` : "- "
          const content = renderListItemContent(item.tokens, "  " + itemPrefix)
          lines.push(content)
        }
        nestedBlocks.push(lines.join("\n"))
        break
      }
      case "paragraph": {
        const p = token as marked.Tokens.Paragraph
        inlineParts.push(renderInlineTokens(p.tokens))
        break
      }
      default:
        if ("text" in token) {
          inlineParts.push((token as any).text as string)
        }
        break
    }
  }

  const inlineText = inlineParts.join("")
  if (nestedBlocks.length > 0) {
    return prefix + inlineText + "\n" + nestedBlocks.join("\n")
  }
  return prefix + inlineText
}

function renderInlineTokens(tokens: marked.Token[] | undefined): string {
  if (!tokens) return ""
  const parts: string[] = []
  for (const token of tokens) {
    switch (token.type) {
      case "text": {
        const t = token as marked.Tokens.Text
        if ("tokens" in t && t.tokens) {
          parts.push(renderInlineTokens(t.tokens))
        } else {
          parts.push(t.text)
        }
        break
      }
      case "codespan":
        parts.push("`" + (token as marked.Tokens.Codespan).text + "`")
        break
      case "strong":
        parts.push("**" + renderInlineTokens((token as marked.Tokens.Strong).tokens) + "**")
        break
      case "em":
        parts.push("*" + renderInlineTokens((token as marked.Tokens.Em).tokens) + "*")
        break
      case "del":
        parts.push("~~" + renderInlineTokens((token as any).tokens) + "~~")
        break
      case "link": {
        const l = token as marked.Tokens.Link
        parts.push(`[${renderInlineTokens(l.tokens)}](${l.href})`)
        break
      }
      case "image": {
        const img = token as marked.Tokens.Image
        parts.push(`![${img.text}](${img.href})`)
        break
      }
      case "escape":
        parts.push((token as marked.Tokens.Escape).text)
        break
      case "html":
        parts.push((token as marked.Tokens.HTML).text)
        break
      default:
        if ("text" in token) {
          parts.push((token as any).text as string)
        }
        break
    }
  }
  return parts.join("")
}

/**
 * Translate a Markdown string using a translate function.
 * The translateFn receives an array of text strings and must return
 * an array of translated strings in the same order.
 *
 * Only text content is translated; code blocks, inline code, URLs,
 * and other structural elements are preserved.
 */
export async function translateMarkdown(
  markdown: string,
  translateFn: (texts: string[]) => Promise<string[]>
): Promise<string> {
  console.log("[LF markdown-ast] translateMarkdown input:", {
    len: markdown.length,
    preview: markdown.substring(0, 200),
  })

  const tokens = marked.lexer(markdown)
  console.log("[LF markdown-ast] lexer tokens:", {
    count: tokens.length,
    types: tokens.map(t => t.type),
  })

  const segments = extractFromTokens(tokens)

  if (segments.length === 0) {
    console.log("[LF markdown-ast] No translatable segments found, returning original")
    return markdown
  }

  const texts = segments.map(s => s.text)
  console.log("[LF markdown-ast] extractFromTokens:", {
    segmentCount: segments.length,
    texts: texts.map((t, i) => ({ i, text: t.substring(0, 100), len: t.length })),
  })

  const translations = await translateFn(texts)

  console.log("[LF markdown-ast] translateFn returned:", {
    count: translations.length,
    translations: translations.map((t, i) => ({ i, text: t.substring(0, 100), len: t.length })),
  })

  // Detect compact mode: if the original markdown has no blank-line-separated paragraphs,
  // use compact join (single newline) to preserve original line spacing.
  const compact = !markdown.includes("\n\n")

  // Apply translations back to tokens
  for (let i = 0; i < segments.length; i++) {
    if (i < translations.length) {
      segments[i].replace(translations[i].trim())
    }
  }

  const result = tokensToMarkdown(tokens, compact)
  console.log("[LF markdown-ast] tokensToMarkdown output:", {
    compact,
    len: result.length,
    preview: result.substring(0, 200),
  })

  return result
}

/**
 * Translate Markdown using in-place string replacement.
 * Unlike translateMarkdown (which reconstructs from tokens via tokensToMarkdown),
 * this replaces text segments directly in the original string,
 * preserving all original formatting (line breaks, spacing, etc.) exactly.
 *
 * Use this for input translation where the result is plain text.
 * Use translateMarkdown for output translation where the result is rendered as HTML.
 */
export async function translateMarkdownInPlace(
  markdown: string,
  translateFn: (texts: string[]) => Promise<string[]>
): Promise<string> {
  console.log("[LF markdown-ast] translateMarkdownInPlace input:", {
    len: markdown.length,
    preview: markdown.substring(0, 200),
  })

  const tokens = marked.lexer(markdown)
  const segments = extractFromTokens(tokens)

  if (segments.length === 0) {
    console.log("[LF markdown-ast] No translatable segments found, returning original")
    return markdown
  }

  const texts = segments.map(s => s.text)
  console.log("[LF markdown-ast] inPlace extractFromTokens:", {
    segmentCount: segments.length,
    texts: texts.map((t, i) => ({ i, text: t.substring(0, 100), len: t.length })),
  })

  const translations = await translateFn(texts)

  console.log("[LF markdown-ast] inPlace translateFn returned:", {
    count: translations.length,
    translations: translations.map((t, i) => ({ i, text: t.substring(0, 100), len: t.length })),
  })

  // In-place replacement: replace each original text with its translation
  // directly in the original markdown string.
  // Process in reverse order so earlier replacements don't shift positions.
  let result = markdown
  for (let i = segments.length - 1; i >= 0; i--) {
    if (i < translations.length) {
      const original = segments[i].text
      const translated = translations[i].trim()
      if (original !== translated) {
        const idx = result.lastIndexOf(original)
        if (idx !== -1) {
          result = result.substring(0, idx) + translated + result.substring(idx + original.length)
        }
      }
    }
  }

  console.log("[LF markdown-ast] inPlace result:", {
    len: result.length,
    preview: result.substring(0, 200),
  })

  return result
}

/**
 * Extract all translatable texts from a Markdown string.
 * Useful for preview or debugging.
 */
export function extractTranslatableTexts(markdown: string): string[] {
  const tokens = marked.lexer(markdown)
  const segments = extractFromTokens(tokens)
  return segments.map(s => s.text)
}
