/**
 * 翻译确认弹窗（半自动模式）。
 *
 * 展示原文 + 可编辑译文，用户可发送/编辑/取消。
 * 通过 DOM API 构建（不使用 innerHTML），防止 i18n 字符串引发 XSS。
 */
import type { Language } from "../providers/types"
import { getLangLabel } from "../utils/lang"
import { t } from "../i18n"
import type { UILanguage } from "../i18n"

export interface ConfirmModalResult {
  text: string
  action: "send" | "send-original"
}

/**
 * 显示翻译确认弹窗。
 * @returns 用户操作结果，取消时返回 null
 */
export function showTranslationConfirmModal(
  originalText: string,
  translatedText: string,
  sourceLang: string,
  targetLang: string,
  uiLang: UILanguage,
  onRetranslate?: (originalText: string, targetLang: string) => Promise<string>
): Promise<ConfirmModalResult | null> {
  return new Promise((resolve) => {
    const overlay = document.createElement("div")
    overlay.className = "lf-confirm-modal-overlay"

    const modal = document.createElement("div")
    modal.className = "lf-confirm-modal"

    const langLabel = `${getLangLabel(sourceLang as Language)} → ${getLangLabel(targetLang as Language)}`

    // 通过 DOM API 构建弹窗（避免 innerHTML，防止 i18n 字符串 XSS）
    const header = document.createElement("div")
    header.className = "lf-confirm-header"
    const title = document.createElement("span")
    title.className = "lf-confirm-title"
    title.textContent = langLabel
    header.appendChild(title)

    const body = document.createElement("div")
    body.className = "lf-confirm-body"

    const originalLabel = document.createElement("div")
    originalLabel.className = "lf-confirm-label"
    originalLabel.textContent = t("confirm.original", uiLang)
    body.appendChild(originalLabel)

    const originalPre = document.createElement("div")
    originalPre.className = "lf-confirm-view lf-confirm-original-pre"
    body.appendChild(originalPre)

    const labelRow = document.createElement("div")
    labelRow.className = "lf-confirm-label-row"
    const translationLabel = document.createElement("span")
    translationLabel.className = "lf-confirm-label"
    translationLabel.textContent = t("confirm.translation", uiLang)
    labelRow.appendChild(translationLabel)
    const retranslateBtn = document.createElement("button")
    retranslateBtn.className = "lf-btn-retranslate"
    retranslateBtn.textContent = t("confirm.retranslate", uiLang)
    labelRow.appendChild(retranslateBtn)
    const resetBtn = document.createElement("button")
    resetBtn.className = "lf-btn-reset"
    resetBtn.textContent = t("confirm.reset", uiLang)
    labelRow.appendChild(resetBtn)
    body.appendChild(labelRow)

    const textarea = document.createElement("textarea")
    textarea.className = "lf-confirm-textarea"
    body.appendChild(textarea)

    const footer = document.createElement("div")
    footer.className = "lf-confirm-footer"
    const sendOriginalBtn = document.createElement("button")
    sendOriginalBtn.className = "lf-btn lf-btn-send-original"
    sendOriginalBtn.textContent = t("confirm.sendOriginal", uiLang)
    footer.appendChild(sendOriginalBtn)
    const sendBtn = document.createElement("button")
    sendBtn.className = "lf-btn lf-btn-send"
    sendBtn.textContent = t("confirm.send", uiLang)
    footer.appendChild(sendBtn)
    const cancelBtn = document.createElement("button")
    cancelBtn.className = "lf-btn lf-btn-cancel"
    cancelBtn.textContent = t("confirm.cancel", uiLang)
    footer.appendChild(cancelBtn)

    modal.appendChild(header)
    modal.appendChild(body)
    modal.appendChild(footer)

    originalPre.textContent = originalText
    textarea.value = translatedText

    let currentTranslated = translatedText

    overlay.appendChild(modal)
    document.body.appendChild(overlay)

    modal.setAttribute("tabindex", "-1")
    modal.focus()

    const cleanup = (result: ConfirmModalResult | null) => {
      overlay.remove()
      resolve(result)
    }

    resetBtn.addEventListener("click", () => {
      textarea.value = currentTranslated
      textarea.classList.remove("lf-confirm-textarea-error")
    })

    retranslateBtn.addEventListener("click", async () => {
      if (!onRetranslate) return
      retranslateBtn.classList.add("lf-btn-retranslate-loading")
      retranslateBtn.textContent = t("confirm.translating", uiLang)
      try {
        const newTranslation = await onRetranslate(originalText, targetLang)
        currentTranslated = newTranslation
        textarea.value = newTranslation
        textarea.classList.remove("lf-confirm-textarea-error")
      } catch {
        console.log("[LF] retranslate failed")
      } finally {
        retranslateBtn.classList.remove("lf-btn-retranslate-loading")
        retranslateBtn.textContent = t("confirm.retranslate", uiLang)
      }
    })

    textarea.addEventListener("input", () => {
      if (textarea.value.trim()) {
        textarea.classList.remove("lf-confirm-textarea-error")
      }
    })

    sendBtn.addEventListener("click", () => {
      if (!textarea.value.trim()) {
        textarea.classList.add("lf-confirm-textarea-error")
        textarea.placeholder = t("confirm.emptyError", uiLang)
        return
      }
      textarea.classList.remove("lf-confirm-textarea-error")
      cleanup({ text: textarea.value, action: "send" })
    })

    sendOriginalBtn.addEventListener("click", () => {
      cleanup({ text: originalText, action: "send-original" })
    })

    cancelBtn.addEventListener("click", () => cleanup(null))

    const onKeydown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        document.removeEventListener("keydown", onKeydown, true)
        cleanup(null)
      }
      if (e.key === "Enter" && !e.shiftKey && document.activeElement !== textarea) {
        e.preventDefault()
        e.stopPropagation()
        if (!textarea.value.trim()) {
          textarea.classList.add("lf-confirm-textarea-error")
          textarea.placeholder = t("confirm.emptyError", uiLang)
          return
        }
        textarea.classList.remove("lf-confirm-textarea-error")
        cleanup({ text: textarea.value, action: "send" })
      }
    }
    document.addEventListener("keydown", onKeydown, true)
  })
}
