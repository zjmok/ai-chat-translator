/**
 * 输入翻译流程。
 *
 * 处理用户输入发送到 AI 站点前的翻译，
 * 支持自动模式和半自动模式（带确认弹窗）。
 */
import type { Language } from "../providers/types"
import { translateMarkdown } from "../utils/markdown-ast"
import { setCachedTranslation } from "../storage/cache"
import { getSettings } from "../storage/settings"
import { LOADING_ATTR } from "../adapters/constants"
import { t } from "../i18n"
import { showToast } from "../utils/toast"
import { ctx } from "./context"
import { showTranslationConfirmModal } from "./confirm-modal"

/** 设置发送按钮的 loading 状态（翻译期间禁用） */
function setSendButtonLoading(loading: boolean): void {
  const sendButton = ctx.adapter?.getSendButton()
  if (!sendButton) return

  if (loading) {
    sendButton.setAttribute(LOADING_ATTR, "true")
    sendButton.setAttribute("aria-disabled", "true")
    ;(sendButton as HTMLButtonElement).disabled = true
    sendButton.classList.add("lf-send-loading")
  } else {
    sendButton.removeAttribute(LOADING_ATTR)
    sendButton.removeAttribute("aria-disabled")
    ;(sendButton as HTMLButtonElement).disabled = false
    sendButton.classList.remove("lf-send-loading")
  }
}

/**
 * 翻译输入文本。
 * @param skipCache 是否跳过缓存（重试场景使用）
 * @returns 译文和缓存 key
 */
async function translateInputText(
  text: string,
  target: Language,
  skipCache = false
): Promise<{ translated: string; cacheKey: string }> {
  if (!ctx.translationManager) throw new Error("TranslationManager not initialized")

  console.log("[LF] translate-input: tgt=%s skipCache=%s text=%s", target, skipCache, text.substring(0, 200))

  let cacheKey = ""

  const translated = await translateMarkdown(text, async (texts) => {
    cacheKey = texts.join("\n")
    const { translations } = await ctx.translationManager!.translateBatch(texts, target, skipCache)
    return translations
  })

  console.log("[LF] translate-input done: tgt=%s result=%s", target, translated.substring(0, 200))
  return { translated, cacheKey }
}

/**
 * 处理输入翻译主流程。
 *
 * 流程：
 * 1. 自动模式：翻译后直接发送
 * 2. 半自动模式：弹窗确认后发送，用户可编辑/重译/发原文
 * 翻译失败时自动模式回退原文，半自动模式提示失败
 */
export async function handleInputTranslation(inputText: string): Promise<void> {
  const adapter = ctx.adapter
  if (!adapter || ctx.isTranslatingInput) {
    console.log("[LF] input-skip: adapter=%s locked=%s", !!adapter, ctx.isTranslatingInput)
    return
  }

  if (!inputText.trim()) {
    console.log("[LF] input-empty: sending original")
    adapter.sendMessage()
    return
  }

  const settings = await getSettings()
  console.log("[LF] input-start: mode=%s tgt=%s text=%s", settings.translationMode, settings.siteLanguage, inputText.substring(0, 200))

  ctx.isTranslatingInput = true
  setSendButtonLoading(true)
  try {
    ctx.lastUserOriginalText = inputText
    let translated: string
    let cacheKey = ""
    let translationFailed = false

    try {
      const result = await translateInputText(inputText, settings.siteLanguage)
      translated = result.translated
      cacheKey = result.cacheKey
      console.log("[LF] input-translated: tgt=%s result=%s", settings.siteLanguage, translated.substring(0, 200))
    } catch (translateError) {
      console.log("[LF] input-failed: err=%s", translateError)
      translationFailed = true
      translated = inputText
    }

    if (settings.translationMode === "semi-auto") {
      // 半自动模式：弹窗确认
      if (translationFailed) {
        showToast(t("confirm.translateFailed", ctx.uiLanguage))
      }
      const result = await showTranslationConfirmModal(inputText, translated, "auto", settings.siteLanguage, ctx.uiLanguage, async (text, lang) => {
        const r = await translateInputText(text, lang as Language, true)
        return r.translated
      })
      if (result === null) {
        console.log("[LF] input-cancelled")
        ctx.isTranslatingInput = false
        setSendButtonLoading(false)
        return
      }
      console.log("[LF] input-confirm: action=%s text=%s", result.action, result.text.substring(0, 100))
      if (result.action === "send-original") {
        // 用户选择发送原文
        ctx.lastUserOriginalText = ""
        adapter.setInputText(result.text)
      } else {
        // 用户确认译文，写入缓存以便后续回查
        if (result.text.trim()) {
          await setCachedTranslation({
            originalText: cacheKey || inputText,
            translatedText: result.text,
            targetLanguage: settings.siteLanguage,
            provider: ctx.translator?.getAvailableProviders()[0] ?? "unknown",
          })
        }
        adapter.setInputText(result.text)
      }
    } else {
      // 自动模式：直接发送译文
      console.log("[LF] input-auto: sending translated")
      await setCachedTranslation({
        originalText: cacheKey || inputText,
        translatedText: translated,
        targetLanguage: settings.siteLanguage,
        provider: ctx.translator?.getAvailableProviders()[0] ?? "unknown",
      })
      adapter.setInputText(translated)
    }

    // 等待输入框写入完成后再发送
    await new Promise(resolve => setTimeout(resolve, 100))
    ctx.isSendingByExtension = true
    adapter.sendMessage()
    ctx.isSendingByExtension = false
    console.log("[LF] input-sent")
  } catch (error) {
    console.log("[LF] input-error: %s", error)
    // 异常时回退发送原文
    ctx.isSendingByExtension = true
    adapter.sendMessage()
    ctx.isSendingByExtension = false
  } finally {
    ctx.isTranslatingInput = false
    setSendButtonLoading(false)
  }
}
