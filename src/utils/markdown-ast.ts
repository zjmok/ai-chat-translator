import { marked } from "marked"

/**
 * 基于 Markdown AST 的翻译（使用 marked 的 lexer）。
 *
 * 流程：
 *   Markdown -> marked lexer -> tokens -> 翻译文本 token -> 重构 Markdown
 *
 * 结构（标题、列表、代码块、链接等）完整保留，仅文本内容送翻译。
 *
 * 使用 marked（已是项目依赖）而非 unified/remark，
 * 避免 Plasmo/Parcel 与 vfile 的 package.json imports 字段不兼容。
 */

interface TextSegment {
  /** 待翻译文本 */
  text: string
  /** 翻译完成后回写的回调 */
  replace: (translated: string) => void
}

/**
 * 从 Markdown tokens 中提取可翻译文本段。
 * 递归遍历 token 树，收集文本内容，跳过代码块、行内代码和数学公式。
 */
function extractFromTokens(tokens: marked.Token[]): TextSegment[] {
  const segments: TextSegment[] = []

  for (const token of tokens) {
    switch (token.type) {
      case "code":
      case "codespan":
        // 代码块和行内代码完全跳过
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
        // 翻译链接/图片的 title/alt 文本，但不翻译 URL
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
        // 跳过原始 HTML 块
        break

      default:
        // space、hr 等跳过
        break
    }
  }

  return segments
}

/**
 * 从修改后的 tokens 重构 Markdown。
 * 每个块级元素产出一个字符串（可能多行）。
 * @param compact - true 时用单换行连接块（而非空行），
 *                   用于原文无空行分隔的场景。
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
        // 跳过：块分隔由 join 处理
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
 * 渲染列表项的 tokens，处理嵌套列表。
 * 嵌套列表在新行渲染并带正确缩进。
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

/** 渲染行内 tokens 为字符串（保留 strong/em/link 等标记） */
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
 * 翻译 Markdown 字符串。
 * translateFn 接收文本数组，必须返回同序的译文数组。
 *
 * 仅翻译文本内容；代码块、行内代码、URL 等结构元素保留。
 */
export async function translateMarkdown(
  markdown: string,
  translateFn: (texts: string[]) => Promise<string[]>
): Promise<string> {
  console.log("[LF] markdown-ast: before len=%d text=%s", markdown.length, markdown.substring(0, 200))

  const tokens = marked.lexer(markdown)
  const segments = extractFromTokens(tokens)

  if (segments.length === 0) {
    console.log("[LF] markdown-ast: no-translatable-segments")
    return markdown
  }

  const texts = segments.map(s => s.text)
  console.log("[LF] markdown-ast: segments=%d texts=%j", segments.length, texts.map((t, i) => ({ i, len: t.length, preview: t.substring(0, 80) })))

  const translations = await translateFn(texts)

  // 检测紧凑模式：原文无空行分隔段落时用单换行连接，保留原始行距
  const compact = !markdown.includes("\n\n")

  // 将译文回写到 tokens
  for (let i = 0; i < segments.length; i++) {
    if (i < translations.length) {
      segments[i].replace(translations[i].trim())
    }
  }

  const result = tokensToMarkdown(tokens, compact)
  console.log("[LF] markdown-ast: after len=%d text=%s", result.length, result.substring(0, 200))

  return result
}

/**
 * 原地字符串替换式 Markdown 翻译。
 * 与 translateMarkdown（通过 tokensToMarkdown 重构）不同，
 * 此函数直接在原字符串中替换文本段，
 * 完整保留所有原始格式（换行、空格等）。
 *
 * 输入翻译（结果为纯文本）用此函数；
 * 输出翻译（结果渲染为 HTML）用 translateMarkdown。
 */
export async function translateMarkdownInPlace(
  markdown: string,
  translateFn: (texts: string[]) => Promise<string[]>
): Promise<string> {
  console.log("[LF] markdown-inplace: before len=%d text=%s", markdown.length, markdown.substring(0, 200))

  const tokens = marked.lexer(markdown)
  const segments = extractFromTokens(tokens)

  if (segments.length === 0) {
    console.log("[LF] markdown-inplace: no-translatable-segments")
    return markdown
  }

  const texts = segments.map(s => s.text)
  const translations = await translateFn(texts)

  // 原地替换：在原 markdown 字符串中直接替换每个原文为译文。
  // 逆序处理，避免前面的替换影响后面的位置。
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
  return result
}

/**
 * 从 Markdown 字符串提取所有可翻译文本。
 * 用于预览或调试。
 */
export function extractTranslatableTexts(markdown: string): string[] {
  const tokens = marked.lexer(markdown)
  const segments = extractFromTokens(tokens)
  return segments.map(s => s.text)
}
