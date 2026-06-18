import type { Language } from "../providers/types"
import { getLangLabel } from "./lang"
import { ORIGINAL_TEXT_KEY } from "../adapters/constants"
import { t, getDefaultUILanguage, type UILanguage } from "../i18n"
import { markdownToHtml } from "./markdown"

export interface TranslationOverlayOptions {
  sourceLanguage?: Language
  targetLanguage: Language
  translatedText: string
  originalText?: string
  originalHTML?: string
  failed?: boolean
  align?: "left" | "right"
  uiLanguage?: UILanguage
}

export function createTranslationOverlay(options: TranslationOverlayOptions): HTMLElement {
  const { sourceLanguage, targetLanguage, translatedText, originalText, originalHTML, failed, align = "left", uiLanguage = getDefaultUILanguage() } = options

  console.log("[LF] overlay-create: src=%s tgt=%s text=%s failed=%s", sourceLanguage ?? "auto", targetLanguage, translatedText.substring(0, 150), !!failed)

  const container = document.createElement("div")
  container.className = `lf-translation-overlay ${align === "right" ? "lf-align-right" : ""}`

  if (originalText) {
    container.dataset[ORIGINAL_TEXT_KEY] = originalText
  }

  if (failed) {
    // 失败 overlay：显示失败提示 + 重试按钮
    const failNotice = document.createElement("div")
    failNotice.className = "lf-fail-notice"
    failNotice.textContent = `⚠ ${getLangLabel(sourceLanguage ?? "auto", uiLanguage)} → ${getLangLabel(targetLanguage, uiLanguage)} Translation Failed`

    const retryBtn = document.createElement("button")
    retryBtn.className = "lf-retry-btn"
    retryBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 4v6h6"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>`
    retryBtn.title = t("confirm.retranslate", uiLanguage)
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

  // 语言标签
  const langTag = document.createElement("div")
  langTag.className = "lf-lang-tag"
  langTag.textContent = `${getLangLabel(sourceLanguage ?? "auto", uiLanguage)} → ${getLangLabel(targetLanguage, uiLanguage)}`
  container.appendChild(langTag)

  const translatedHTML = markdownToHtml(translatedText)
  console.log("[LF] overlay-rendered: html=%s", translatedHTML.substring(0, 150))

  // 纯文本视图
  const translatedPre = document.createElement("div")
  translatedPre.className = "lf-translated-pre"
  translatedPre.textContent = translatedText

  // 渲染后的 Markdown 视图
  const translatedDiv = document.createElement("div")
  translatedDiv.className = "lf-translated-text"
  translatedDiv.innerHTML = translatedHTML

  // 为每个代码块添加复制按钮
  translatedDiv.querySelectorAll("pre").forEach((pre) => {
    const codeBtn = document.createElement("button")
    codeBtn.className = "lf-code-copy-btn"
    codeBtn.textContent = t("overlay.copy", uiLanguage)
    codeBtn.addEventListener("click", async (e) => {
      e.stopPropagation()
      e.preventDefault()
      const text = pre.textContent || ""
      try {
        await navigator.clipboard.writeText(text)
        codeBtn.textContent = "✓"
        codeBtn.classList.add("lf-copied")
        setTimeout(() => {
    codeBtn.textContent = t("overlay.copy", uiLanguage)
          codeBtn.classList.remove("lf-copied")
        }, 1500)
      } catch {
        codeBtn.textContent = t("overlay.copyFailed", uiLanguage)
      }
    })
    pre.style.position = "relative"
    pre.appendChild(codeBtn)
  })

  // 清理站点注入的按钮（保留扩展自己的复制按钮）
  const cleanupHostButtons = () => {
    translatedDiv.querySelectorAll("pre").forEach((pre) => {
      Array.from(pre.children).forEach((child) => {
        if (child.tagName === "BUTTON" && !child.classList.contains("lf-code-copy-btn")) {
          child.remove()
        }
      })
    })
  }
  cleanupHostButtons()
  // 持续监听，防止站点重新注入按钮
  const hostBtnObserver = new MutationObserver(cleanupHostButtons)
  hostBtnObserver.observe(translatedDiv, { childList: true, subtree: true })

  if (align === "right") {
    // 用户消息（右对齐）：仅显示纯文本
    container.appendChild(translatedPre)
  } else {
    // assistant 消息：默认渲染视图，可切换到纯文本
    translatedPre.style.display = "none"

    const label = document.createElement("span")
    label.className = "lf-mode-label"
    label.textContent = "Markdown: "

    const btnGroup = document.createElement("div")
    btnGroup.className = "lf-btn-group"

    const preBtn = document.createElement("button")
    preBtn.className = "lf-mode-btn lf-mode-pre"
    preBtn.textContent = t("overlay.modeText", uiLanguage)

    const mdBtn = document.createElement("button")
    mdBtn.className = "lf-mode-btn lf-mode-md"
    mdBtn.textContent = t("overlay.modeRender", uiLanguage)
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

    const modeRow = document.createElement("div")
    modeRow.className = "lf-mode-row"
    modeRow.appendChild(label)
    modeRow.appendChild(btnGroup)
    container.appendChild(modeRow)
    container.appendChild(translatedDiv)
    container.appendChild(translatedPre)
  }

  if (align === "left") {
    // 操作按钮组：复制 + 重试
    const actionGroup = document.createElement("div")
    actionGroup.className = "lf-btn-action-group"

    const copyBtn = document.createElement("button")
    copyBtn.className = "lf-copy-btn"
    copyBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`
    copyBtn.title = t("playground.copyTitle", uiLanguage)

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
        console.log("[LF] overlay-copy-failed: %s", err)
      }
    })

    const retryBtn = document.createElement("button")
    retryBtn.className = "lf-retry-btn"
    retryBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 4v6h6"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>`
    retryBtn.title = t("confirm.retranslate", uiLanguage)

    retryBtn.addEventListener("click", () => {
      console.log("[LF] overlay-retry-clicked")
      container.dispatchEvent(new CustomEvent("lf-retry", { bubbles: true }))
    })

    actionGroup.appendChild(copyBtn)
    actionGroup.appendChild(retryBtn)
    container.appendChild(actionGroup)
  }

  return container
}

/** 在目标元素后插入 overlay，若已存在则替换 */
export function insertTranslationOverlay(targetElement: Element, overlay: HTMLElement): void {
  const existing = targetElement.nextElementSibling
  if (existing?.classList.contains("lf-translation-overlay")) {
    console.log("[LF] overlay-replace: existing-overlay")
    existing.replaceWith(overlay)
  } else {
    console.log("[LF] overlay-insert: after=%s", targetElement.tagName)
    targetElement.after(overlay)
  }
}

/**
 * 在目标元素前插入 overlay。
 * 若前一个兄弟已是翻译 overlay，则替换它。
 */
export function insertBeforeWithReplace(target: Element, overlay: HTMLElement): void {
  const prev = target.previousElementSibling
  if (prev?.classList.contains("lf-translation-overlay")) {
    prev.replaceWith(overlay)
  } else {
    target.before(overlay)
  }
}

/**
 * 在目标元素后插入 overlay。
 * 若后一个兄弟已是翻译 overlay，则替换它。
 */
export function insertAfterWithReplace(target: Element, overlay: HTMLElement): void {
  const next = target.nextElementSibling
  if (next?.classList.contains("lf-translation-overlay")) {
    next.replaceWith(overlay)
  } else {
    target.after(overlay)
  }
}
