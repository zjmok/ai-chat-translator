import type { Language } from "../providers/types"
import type { DisplayMode } from "../storage/settings"
import TurndownService from "turndown"
import { gfm } from "turndown-plugin-gfm"
import { marked } from "marked"

const LANGUAGE_LABELS: Record<string, string> = {
  zh: "中文",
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

function getLangLabel(lang: Language): string {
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
function markdownToHtml(markdown: string): string {
  return marked.parse(markdown, { async: false }) as string
}

export interface TranslationOverlayOptions {
  sourceLanguage: Language
  targetLanguage: Language
  translatedText: string
  originalHTML?: string
  failed?: boolean
  displayMode?: DisplayMode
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
  const { sourceLanguage, targetLanguage, translatedText, originalHTML, failed, displayMode = "compact" } = options

  const container = document.createElement("div")
  container.className = "lf-translation-overlay"

  if (failed) {
    const failNotice = document.createElement("div")
    failNotice.className = "lf-fail-notice"
    failNotice.textContent = `🌐 ⚠ ${getLangLabel(sourceLanguage)} → ${getLangLabel(targetLanguage)} Translation Failed`
    container.appendChild(failNotice)
    return container
  }

  // Language tag
  const langTag = document.createElement("div")
  langTag.className = "lf-lang-tag"
  langTag.textContent = `🌐 ${getLangLabel(sourceLanguage)} → ${getLangLabel(targetLanguage)}`
  container.appendChild(langTag)

  // Render translated markdown to HTML
  const translatedHTML = markdownToHtml(translatedText)
  console.log("[Lingua Flow] markdownToHtml input:", JSON.stringify(translatedText.substring(0, 100)))
  console.log("[Lingua Flow] markdownToHtml output:", JSON.stringify(translatedHTML.substring(0, 100)))

  if (displayMode === "bilingual") {
    if (originalHTML) {
      const originalDiv = document.createElement("div")
      originalDiv.className = "lf-original-text lf-visible"
      originalDiv.innerHTML = originalHTML
      container.appendChild(originalDiv)
    }
    const translatedDiv = document.createElement("div")
    translatedDiv.className = "lf-translated-text"
    translatedDiv.innerHTML = translatedHTML
    container.appendChild(translatedDiv)
  } else if (displayMode === "expanded") {
    const translatedDiv = document.createElement("div")
    translatedDiv.className = "lf-translated-text"
    translatedDiv.innerHTML = translatedHTML
    container.appendChild(translatedDiv)

    if (originalHTML) {
      const expandBtn = document.createElement("button")
      expandBtn.className = "lf-expand-btn"
      expandBtn.textContent = "▲ 原文"
      container.appendChild(expandBtn)

      const originalDiv = document.createElement("div")
      originalDiv.className = "lf-original-text lf-visible"
      originalDiv.innerHTML = originalHTML
      container.appendChild(originalDiv)

      expandBtn.addEventListener("click", () => {
        const isVisible = originalDiv.classList.contains("lf-visible")
        if (isVisible) {
          originalDiv.classList.remove("lf-visible")
          originalDiv.classList.add("lf-collapsed")
          expandBtn.textContent = "▼ 原文"
        } else {
          originalDiv.classList.remove("lf-collapsed")
          originalDiv.classList.add("lf-visible")
          expandBtn.textContent = "▲ 原文"
        }
      })
    }
  } else {
    // Compact: translated only, original collapsed
    const translatedDiv = document.createElement("div")
    translatedDiv.className = "lf-translated-text"
    translatedDiv.innerHTML = translatedHTML
    container.appendChild(translatedDiv)

    if (originalHTML) {
      const expandBtn = document.createElement("button")
      expandBtn.className = "lf-expand-btn"
      expandBtn.textContent = "▼ 原文"
      container.appendChild(expandBtn)

      const originalDiv = document.createElement("div")
      originalDiv.className = "lf-original-text lf-collapsed"
      originalDiv.innerHTML = originalHTML
      container.appendChild(originalDiv)

      expandBtn.addEventListener("click", () => {
        const isCollapsed = originalDiv.classList.contains("lf-collapsed")
        if (isCollapsed) {
          originalDiv.classList.remove("lf-collapsed")
          originalDiv.classList.add("lf-visible")
          expandBtn.textContent = "▲ 原文"
        } else {
          originalDiv.classList.remove("lf-visible")
          originalDiv.classList.add("lf-collapsed")
          expandBtn.textContent = "▼ 原文"
        }
      })
    }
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
