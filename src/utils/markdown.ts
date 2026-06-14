import TurndownService from "turndown"
import { gfm } from "turndown-plugin-gfm"
import { marked } from "marked"

// Turndown: HTML â†?Markdown (with GFM support for tables, strikethrough, etc.)
const turndownService = new TurndownService({
  headingStyle: "atx",
  codeBlockStyle: "fenced",
  bulletListMarker: "-",
})
turndownService.use(gfm)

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
