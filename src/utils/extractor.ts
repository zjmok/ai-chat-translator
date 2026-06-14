import { htmlToMarkdown } from "../utils/markdown"

/**
 * Extract Markdown content from a response element.
 * Returns null if extraction fails, allowing the chain to try the next strategy.
 */
export interface MarkdownExtractor {
  extract(element: Element): Promise<string | null>
}

/**
 * Chain of Markdown extractors.
 * Tries each extractor in order; first non-null result wins.
 * Falls back to plain text if all extractors fail.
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
        console.log("[LF extractor] Extractor failed, trying next:", error)
      }
    }
    // Final fallback: plain text
    return this.getText(element)
  }
}

/**
 * Extract Markdown by intercepting the site's native copy button.
 * The copy button writes clean Markdown to the clipboard.
 */
export class NativeCopyExtractor implements MarkdownExtractor {
  private getCopyButton: (element: Element) => Element | null

  constructor(getCopyButton: (element: Element) => Element | null) {
    this.getCopyButton = getCopyButton
  }

  async extract(element: Element): Promise<string | null> {
    const copyButton = this.getCopyButton(element)
    if (!copyButton) {
      console.log("[LF extractor] No copy button found, skipping NativeCopy")
      return null
    }

    try {
      let capturedText: string | null = null
      const originalWriteText = navigator.clipboard.writeText.bind(navigator.clipboard)

      const tempWriteText = async (text: string) => {
        capturedText = text
        // Don't actually write to clipboard — just capture
        return Promise.resolve()
      }

      // Temporarily replace clipboard.writeText
      navigator.clipboard.writeText = tempWriteText

      // Also intercept the copy event to capture text/plain data
      const copyHandler = (e: ClipboardEvent) => {
        const textData = e.clipboardData?.getData("text/plain")
        if (textData) {
          capturedText = textData
          e.preventDefault()
          e.stopPropagation()
        }
      }
      document.addEventListener("copy", copyHandler, true)

      // Click the copy button
      copyButton.click()

      // Wait a tick for the async clipboard write
      await new Promise(resolve => setTimeout(resolve, 100))

      // Restore original
      navigator.clipboard.writeText = originalWriteText
      document.removeEventListener("copy", copyHandler, true)

      if (capturedText && capturedText.trim()) {
        console.log("[LF extractor] Captured markdown from copy button:", {
          len: capturedText.length,
          preview: capturedText.substring(0, 200),
        })
        return capturedText
      }

      console.log("[LF extractor] Copy button did not produce text, falling back")
      return null
    } catch (error) {
      console.log("[LF extractor] Copy button interception failed:", error)
      return null
    }
  }
}

/**
 * Extract Markdown by converting the element's HTML via Turndown.
 */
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
      console.log("[LF extractor] Converted HTML to markdown:", {
        htmlLen: html.length,
        mdLen: markdown.length,
        preview: markdown.substring(0, 200),
      })
      return markdown
    }
    return null
  }
}

/**
 * Extract plain text as final fallback.
 */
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
