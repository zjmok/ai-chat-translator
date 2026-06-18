/**
 * 输出翻译流程。
 *
 * 处理 AI 回复和用户消息的翻译，
 * 插入翻译 overlay 展示。
 */
import { findOriginalByTranslated } from "../storage/cache"
import { getSettings } from "../storage/settings"
import { createTranslationOverlay, insertTranslationOverlay } from "../utils/overlay"
import { translateMarkdown } from "../utils/markdown-ast"
import type { Language } from "../providers/types"
import { normalizeLanguage, getLanguageGroup } from "../providers/types"
import { ExtractorChain, HtmlMarkdownExtractor, PlainTextExtractor } from "../utils/extractor"
import { MESSAGE_ID_ATTR, ORIGINAL_TEXT_KEY, USER_TEXT_KEY } from "../adapters/constants"
import { ctx } from "./context"

/** 插入 overlay，优先使用 adapter 自定义插入逻辑 */
function insertOverlay(element: Element, overlay: HTMLElement, role: "user" | "assistant"): void {
  if (ctx.adapter?.insertOverlay) {
    ctx.adapter.insertOverlay(element, overlay, role)
  } else {
    insertTranslationOverlay(element, overlay)
  }
}

/**
 * 处理 AI 回复的输出翻译。
 *
 * 流程：
 * 1. 等待流式回复完成
 * 2. 提取 Markdown（HTML→Markdown 降级链）
 * 3. AST 翻译 + 逐段缓存
 * 4. 语言检测：源语言=目标语言或同变体组则跳过
 * 5. 插入 overlay，失败时插入失败 overlay 供重试
 *
 * @param retry 重试场景：跳过完成检测，刷新元素引用
 */
export async function handleOutputTranslation(element: Element, retry = false): Promise<void> {
  const adapter = ctx.adapter
  const completionDetector = ctx.completionDetector
  if (!adapter || !completionDetector) return

  const settings = await getSettings()
  if (settings.translationMode === "off") return

  console.log("[LF] output-start: retry=%s", retry)

  let currentElement = element
  if (retry) {
    // 重试时元素可能已被站点重渲染，尝试通过 messageId 重新定位
    const oldMsgId = element.getAttribute(MESSAGE_ID_ATTR)
    if (oldMsgId) {
      const freshEl = document.querySelector(`[${MESSAGE_ID_ATTR}="${oldMsgId}"]`)
      if (freshEl && freshEl.isConnected) {
        currentElement = freshEl
        console.log("[LF] output-retry: element-refreshed-by-attr")
      }
    }
    if (!currentElement.isConnected) {
      const responseEls = adapter.getResponseElements()
      const match = responseEls.find(el => el.getAttribute(MESSAGE_ID_ATTR) === element.getAttribute(MESSAGE_ID_ATTR))
      if (match) {
        currentElement = match
        console.log("[LF] output-retry: element-refreshed-by-query")
      } else {
        console.log("[LF] output-retry: element-gone")
        return
      }
    }
  }

  const messageId = adapter.getMessageId(currentElement)
  if (!retry && adapter.isTranslated(currentElement)) {
    console.log("[LF] output-skip: already-translated msgId=%s", messageId)
    return
  }

  // 首次翻译时等待流式回复完成
  if (!retry) {
    console.log("[LF] output-wait-completion: msgId=%s", messageId)
    await completionDetector.waitForCompletion(
      currentElement,
      () => adapter.getResponseText(currentElement)
    )
    console.log("[LF] output-complete: msgId=%s", messageId)
  }

  const finalText = adapter.getResponseText(currentElement)
  console.log("[LF] output-raw: msgId=%s text=%s", messageId, finalText.substring(0, 300))

  if (!finalText.trim()) {
    console.log("[LF] output-raw-empty: msgId=%s", messageId)
    return
  }

  try {
    // 提取 Markdown：优先 HTML→Markdown，失败降级纯文本
    const extractorChain = new ExtractorChain(
      [
        new HtmlMarkdownExtractor(el => adapter.getResponseHTML(el)),
        new PlainTextExtractor(el => adapter.getResponseText(el)),
      ],
      el => adapter.getResponseText(el),
    )
    const markdownText = await extractorChain.extract(currentElement)
    console.log("[LF] output-markdown: msgId=%s text=%s", messageId, markdownText.substring(0, 300))

    // AST 翻译 + 逐段缓存
    let detectedSourceLang: string | undefined
    const translatedMarkdown = await translateMarkdown(markdownText, async (texts) => {
      const { translations, detectedSourceLang: detected } = await ctx.translationManager!.translateBatch(
        texts, settings.nativeLanguage, retry,
      )
      if (detected) detectedSourceLang = detected
      return translations
    })

    console.log("[LF] output-translated: msgId=%s detected=%s tgt=%s text=%s", messageId, detectedSourceLang ?? "auto", settings.nativeLanguage, translatedMarkdown.substring(0, 300))

    // 语言检测跳过逻辑：源=目标 或 同变体组（且未开启变体翻译）
    if (!retry && detectedSourceLang) {
      const detectedLang = normalizeLanguage(detectedSourceLang)
      if (detectedLang === settings.nativeLanguage) {
        console.log("[LF] output-skip: detected=%s equals native=%s", detectedLang, settings.nativeLanguage)
        adapter.markTranslated(currentElement, messageId)
        return
      }
      if (!settings.translateVariants && getLanguageGroup(detectedLang) === getLanguageGroup(settings.nativeLanguage)) {
        console.log("[LF] output-skip: variant-group detected=%s native=%s", getLanguageGroup(detectedLang), getLanguageGroup(settings.nativeLanguage))
        adapter.markTranslated(currentElement, messageId)
        return
      }
    }

    const originalHTML = adapter.getResponseHTML(currentElement)
    const overlay = createTranslationOverlay({
      sourceLanguage: detectedSourceLang as Language | undefined,
      targetLanguage: settings.nativeLanguage,
      translatedText: translatedMarkdown,
      originalText: markdownText,
      originalHTML,
      uiLanguage: settings.uiLanguage,
    })

    // overlay 重试事件：重新触发翻译
    overlay.addEventListener("lf-retry", () => {
      handleOutputTranslation(currentElement, true)
    })

    insertOverlay(currentElement, overlay, "assistant")
    adapter.markTranslated(currentElement, messageId)
    console.log("[LF] output-overlay-inserted: msgId=%s", messageId)

  } catch (error) {
    // 翻译失败：插入失败 overlay，用户可点击重试
    console.log("[LF] output-failed: msgId=%s err=%s", messageId, error)
    const originalHTML = adapter?.getResponseHTML(currentElement) ?? ""
    const overlay = createTranslationOverlay({
      sourceLanguage: settings.siteLanguage,
      targetLanguage: settings.nativeLanguage,
      translatedText: "",
      originalHTML,
      failed: true,
      uiLanguage: settings.uiLanguage,
    })
    overlay.addEventListener("lf-retry", () => {
      handleOutputTranslation(currentElement, true)
    })
    insertOverlay(currentElement, overlay, "assistant")
    adapter.markTranslated(currentElement, messageId)
  }
}

/**
 * 处理用户消息的回译（在用户消息下方显示原文 overlay）。
 *
 * 原文查找优先级：
 * 1. 元素 dataset（ survives Angular in-place re-render）
 * 2. 会话存储的 lastUserOriginalText
 * 3. 缓存反向查找（translated → original）
 */
export async function handleUserMessageTranslation(element: Element): Promise<void> {
  const adapter = ctx.adapter
  if (!adapter || !ctx.translator) return

  const settings = await getSettings()
  if (settings.translationMode === "off") return

  if (element.querySelector(".lf-translation-overlay")) return

  // 优先 dataset（Angular 原地重渲染后仍存活），其次会话存储，最后缓存反查
  let originalText =
    (element as HTMLElement).dataset[ORIGINAL_TEXT_KEY] ||
    ctx.lastUserOriginalText ||
    null

  if (!originalText) {
    // 使用 adapter 提供的干净文本（Gemini 的 user-query 含屏幕阅读器标签和按钮文本，会污染 textContent）
    const translatedText =
      (element as HTMLElement).dataset[USER_TEXT_KEY] || element.textContent?.trim() || ""
    if (!translatedText || translatedText.length < 2) return
    originalText = await findOriginalByTranslated(translatedText)
    if (originalText) console.log("[LF] user-msg: found-from-cache text=%s", originalText.substring(0, 200))
  } else {
    console.log("[LF] user-msg: from-session text=%s", originalText.substring(0, 200))
  }

  if (!originalText) return

  // 存入 dataset，后续原地重渲染仍可读取
  ;(element as HTMLElement).dataset[ORIGINAL_TEXT_KEY] = originalText

  try {
    const overlay = createTranslationOverlay({
      sourceLanguage: "auto",
      targetLanguage: settings.siteLanguage,
      translatedText: originalText,
      align: "right",
      uiLanguage: settings.uiLanguage,
    })

    insertOverlay(element, overlay, "user")
    console.log("[LF] user-msg-overlay-inserted")

    ctx.lastUserOriginalText = ""
  } catch (error) {
    console.log("[LF] user-msg-error: %s", error)
  }
}
