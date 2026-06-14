import TurndownService from "turndown"
import { gfm } from "turndown-plugin-gfm"
import { marked } from "marked"

// Turndown: HTML → Markdown (with GFM support for tables, strikethrough, etc.)
const turndownService = new TurndownService({
  headingStyle: "atx",
  codeBlockStyle: "fenced",
  bulletListMarker: "-",
})
turndownService.use(gfm)
// Keep <pre> blocks as-is (don't convert code block content to markdown)
turndownService.keep(["pre"])

/**
 * Convert HTML to Markdown using Turndown (with GFM plugin for tables)
 */
export function htmlToMarkdown(html: string): string {
  return turndownService.turndown(html)
}

/**
 * Render Markdown to HTML using Marked
 */
export function markdownToHtml(markdown: string): string {
  return marked.parse(markdown, { async: false }) as string
}
