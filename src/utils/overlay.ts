import type { Language } from "../providers/types"
import TurndownService from "turndown"
import { gfm } from "turndown-plugin-gfm"
import { marked } from "marked"

const LANGUAGE_LABELS: Record<string, string> = {
  zh: "中文",
  "zh-hant": "繁體",
  yue: "粵語",
  en: "EN",
  ja: "日本語",
  ko: "한국어",
  de: "DE",
  fr: "FR",
  es: "ES",
  ru: "RU",
  pt: "PT",
  auto: "Auto",
}

export function getLangLabel(lang: Language): string {
  return LANGUAGE_LABELS[lang] ?? lang.toUpperCase()
}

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

export interface TranslationOverlayOptions {
  sourceLanguage: Language
  targetLanguage: Language
  translatedText: string
  originalText?: string
  originalHTML?: string
  failed?: boolean
  align?: "left" | "right"
}

/**
 * Create a translation overlay element.
 *
 * Strategy: HTML → Markdown → Translate → Markdown → HTML
 * - Turndown converts ChatGPT HTML to Markdown (preserving list/table syntax)
 * - Translator translates the Markdown text (syntax is preserved)
 * - Marked renders translated Markdown back to HTML for display
 */
export function createTranslationOverlay(options: TranslationOverlayOptions): HTMLElement {
  const { sourceLanguage, targetLanguage, translatedText, originalText, originalHTML, failed, align = "left" } = options

  const container = document.createElement("div")
  container.className = `lf-translation-overlay ${align === "right" ? "lf-align-right" : ""}`

  if (originalText) {
    container.dataset.lfOriginalText = originalText
  }

  if (failed) {
    const failNotice = document.createElement("div")
    failNotice.className = "lf-fail-notice"
    failNotice.textContent = `⚠ ${getLangLabel(sourceLanguage)} → ${getLangLabel(targetLanguage)} Translation Failed`

    const retryBtn = document.createElement("button")
    retryBtn.className = "lf-retry-btn"
    retryBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 4v6h6"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>`
    retryBtn.title = "重新翻译"
    retryBtn.addEventListener("click", () => {
      container.dispatchEvent(new CustomEvent("lf-retry", { bubbles: true }))
    })

    const actionGroup = document.createElement("div")
    actionGroup.className = "lf-btn-action-group"
    actionGroup.appendChild(retryBtn)

    container.appendChild(failNotice)
    container.appendChild(actionGroup)
    return container
  }

  // Language tag
  const langTag = document.createElement("div")
  langTag.className = "lf-lang-tag"
  langTag.textContent = `${getLangLabel(sourceLanguage)} → ${getLangLabel(targetLanguage)}`
  container.appendChild(langTag)

  // Render translated markdown to HTML
  console.log("[LF overlay] createTranslationOverlay:", {
    sourceLanguage,
    targetLanguage,
    translatedTextLen: translatedText.length,
    translatedTextPreview: translatedText.substring(0, 200),
    hasOriginalText: !!originalText,
    hasOriginalHTML: !!originalHTML,
    failed: !!failed,
  })

  const translatedHTML = markdownToHtml(translatedText)
  console.log("[LF overlay] markdownToHtml:", {
    inputLen: translatedText.length,
    inputPreview: translatedText.substring(0, 150),
    outputLen: translatedHTML.length,
    outputPreview: translatedHTML.substring(0, 200),
  })

  // Translated text - plain text (always shown for input, toggleable for output)
  const translatedPre = document.createElement("div")
  translatedPre.className = "lf-translated-pre"
  translatedPre.textContent = translatedText

  // Translated text - markdown rendered (output only)
  const translatedDiv = document.createElement("div")
  translatedDiv.className = "lf-translated-text"
  translatedDiv.innerHTML = translatedHTML

  if (align === "right") {
    // Input: plain text only, no markdown, no toggle
    container.appendChild(translatedPre)
  } else {
    // Output: default markdown, with toggle
    translatedPre.style.display = "none"

    const btnGroup = document.createElement("div")
    btnGroup.className = "lf-btn-group"

    const preBtn = document.createElement("button")
    preBtn.className = "lf-mode-btn lf-mode-pre"
    preBtn.textContent = "纯文本"

    const mdBtn = document.createElement("button")
    mdBtn.className = "lf-mode-btn lf-mode-md"
    mdBtn.textContent = "Markdown"
    mdBtn.classList.add("lf-mode-active")

    preBtn.addEventListener("click", () => {
      translatedPre.style.display = ""
      translatedDiv.style.display = "none"
      preBtn.classList.add("lf-mode-active")
      mdBtn.classList.remove("lf-mode-active")
    })

    mdBtn.addEventListener("click", () => {
      translatedPre.style.display = "none"
      translatedDiv.style.display = ""
      mdBtn.classList.add("lf-mode-active")
      preBtn.classList.remove("lf-mode-active")
    })

    btnGroup.appendChild(preBtn)
    btnGroup.appendChild(mdBtn)

    container.appendChild(btnGroup)
    container.appendChild(translatedDiv)
    container.appendChild(translatedPre)
  }

  // Copy and retry buttons (only for left-aligned / assistant messages)
  if (align === "left") {

    const actionGroup = document.createElement("div")
    actionGroup.className = "lf-btn-action-group"

    const copyBtn = document.createElement("button")
    copyBtn.className = "lf-copy-btn"
    copyBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`
    copyBtn.title = "复制译文"

    copyBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(translatedText)
        copyBtn.classList.add("lf-copied")
        copyBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 6L9 17l-5-5"/></svg>`
        setTimeout(() => {
          copyBtn.classList.remove("lf-copied")
          copyBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`
        }, 1500)
      } catch (err) {
        console.error("[AI Chat Translator] Copy failed:", err)
      }
    })

    const retryBtn = document.createElement("button")
    retryBtn.className = "lf-retry-btn"
    retryBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 4v6h6"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>`
    retryBtn.title = "重新翻译"

    retryBtn.addEventListener("click", () => {
      container.dispatchEvent(new CustomEvent("lf-retry", { bubbles: true }))
    })

    actionGroup.appendChild(copyBtn)
    actionGroup.appendChild(retryBtn)
    container.appendChild(actionGroup)
  }

  return container
}

/**
 * Insert translation overlay after the target element.
 */
export function insertTranslationOverlay(targetElement: Element, overlay: HTMLElement): void {
  const existing = targetElement.nextElementSibling
  if (existing?.classList.contains("lf-translation-overlay")) {
    existing.replaceWith(overlay)
  } else {
    targetElement.after(overlay)
  }
}
