import { htmlToMarkdown } from "../utils/markdown"

export interface MarkdownExtractor {
  extract(element: Element): Promise<string | null>
}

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
