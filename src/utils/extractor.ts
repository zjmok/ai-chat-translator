import { htmlToMarkdown } from "../utils/markdown"

/** Markdown 提取器接口 */
export interface MarkdownExtractor {
  extract(element: Element): Promise<string | null>
}

/**
 * 提取器降级链。
 * 按顺序尝试每个提取器，首个返回非空结果即采用；
 * 全部失败则用 getText 兜底返回纯文本。
 */
export class ExtractorChain {
  private extractors: MarkdownExtractor[]
  private getText: (element: Element) => string

  constructor(
    extractors: MarkdownExtractor[],
    getText: (element: Element) => string,
  ) {
    this.extractors = extractors
    this.getText = getText
  }

  async extract(element: Element): Promise<string> {
    for (const extractor of this.extractors) {
      try {
        const result = await extractor.extract(element)
        if (result && result.trim()) {
          return result
        }
      } catch (error) {
        console.log("[LF] extractor-fail: trying-next err=%s", error)
      }
    }
    console.log("[LF] extractor-fallback: using plain-text")
    return this.getText(element)
  }
}

/** HTML→Markdown 提取器：调用 adapter.getResponseHTML() 后用 Turndown 转换 */
export class HtmlMarkdownExtractor implements MarkdownExtractor {
  private getHTML: (element: Element) => string

  constructor(getHTML: (element: Element) => string) {
    this.getHTML = getHTML
  }

  async extract(element: Element): Promise<string | null> {
    const html = this.getHTML(element)
    if (!html || !html.trim()) return null

    const markdown = htmlToMarkdown(html)
    if (markdown && markdown.trim()) {
      console.log("[LF] extractor-html2md: html=%s md=%s", html.substring(0, 100), markdown.substring(0, 200))
      return markdown
    }
    return null
  }
}

/** 纯文本提取器：调用 adapter.getResponseText() 兜底 */
export class PlainTextExtractor implements MarkdownExtractor {
  private getText: (element: Element) => string

  constructor(getText: (element: Element) => string) {
    this.getText = getText
  }

  async extract(element: Element): Promise<string | null> {
    const text = this.getText(element)
    return text?.trim() || null
  }
}
