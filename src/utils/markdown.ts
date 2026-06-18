import TurndownService from "turndown"
import { gfm } from "turndown-plugin-gfm"
import { marked } from "marked"

// Turndown：HTML → Markdown（启用 GFM 插件支持表格、删除线等）
const turndownService = new TurndownService({
  headingStyle: "atx",
  codeBlockStyle: "fenced",
  bulletListMarker: "-",
})
turndownService.use(gfm)

/** 将 HTML 转换为 Markdown（Turndown + GFM） */
export function htmlToMarkdown(html: string): string {
  return turndownService.turndown(html)
}

/** 将 Markdown 渲染为 HTML（Marked） */
export function markdownToHtml(markdown: string): string {
  return marked.parse(markdown, { async: false }) as string
}
