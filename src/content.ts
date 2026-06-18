import type { SiteAdapter } from "./adapters/types"
import type { CompletionDetector } from "./adapters/types"
import { ChatGPTAdapter } from "./adapters/chatgpt"
import { GeminiAdapter } from "./adapters/gemini"
import { ClaudeAdapter } from "./adapters/claude"
import { TranslatorManager } from "./providers/manager"
import { translateMarkdown } from "./utils/markdown-ast"
import { setCachedTranslation, findOriginalByTranslated, clearCache } from "./storage/cache"
import { getSettings, storage, type ThemeMode } from "./storage/settings"
import { createTranslationOverlay, insertTranslationOverlay } from "./utils/overlay"
import { getLangLabel } from "./utils/lang"
import type { Language } from "./providers/types"
import { normalizeLanguage, getLanguageGroup } from "./providers/types"
import { onUrlChange } from "./utils/navigation"
import { ExtractorChain, HtmlMarkdownExtractor, PlainTextExtractor } from "./utils/extractor"
import { MESSAGE_ID_ATTR, ORIGINAL_TEXT_ATTR, ORIGINAL_TEXT_KEY, USER_TEXT_KEY, LOADING_ATTR } from "./adapters/constants"
import { TranslationManager } from "./translation/manager"
import { Playground } from "./playground"
import { t, getDefaultUILanguage, type UILanguage } from "./i18n"
import "./utils/overlay.css"

let adapter: SiteAdapter | null = null
let translator: TranslatorManager | null = null
let translationManager: TranslationManager | null = null
let completionDetector: CompletionDetector | null = null
let isTranslatingInput = false
let isSendingByExtension = false
let lastUserOriginalText: string = ""
let currentUILanguage: UILanguage = getDefaultUILanguage()

function getUILang(): UILanguage {
  return currentUILanguage
}

function setSendButtonLoading(loading: boolean): void {
  const sendButton = adapter?.getSendButton()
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

function insertOverlay(element: Element, overlay: HTMLElement, role: "user" | "assistant"): void {
  if (adapter?.insertOverlay) {
    adapter.insertOverlay(element, overlay, role)
  } else {
    insertTranslationOverlay(element, overlay)
  }
}

function showTranslationConfirmModal(
  originalText: string,
  translatedText: string,
  sourceLang: string,
  targetLang: string,
  onRetranslate?: (originalText: string, targetLang: string) => Promise<string>
): Promise<{ text: string; action: "send" | "edit" | "send-original" } | null> {
  return new Promise((resolve) => {
    const overlay = document.createElement("div")
    overlay.className = "lf-confirm-modal-overlay"

    const modal = document.createElement("div")
    modal.className = "lf-confirm-modal"

    const langLabel = `${getLangLabel(sourceLang as Language)} → ${getLangLabel(targetLang as Language)}`

    modal.innerHTML = `
      <div class="lf-confirm-header">
        <span class="lf-confirm-title">${langLabel}</span>
      </div>
      <div class="lf-confirm-body">
        <div class="lf-confirm-label">${t("confirm.original", getUILang())}</div>
        <div class="lf-confirm-view lf-confirm-original-pre"></div>
        <div class="lf-confirm-label-row">
          <span class="lf-confirm-label">${t("confirm.translation", getUILang())}</span>
          <button class="lf-btn-retranslate">${t("confirm.retranslate", getUILang())}</button>
          <button class="lf-btn-reset">${t("confirm.reset", getUILang())}</button>
        </div>
        <textarea class="lf-confirm-textarea"></textarea>
      </div>
      <div class="lf-confirm-footer">
        <button class="lf-btn lf-btn-send-original">${t("confirm.sendOriginal", getUILang())}</button>
        <button class="lf-btn lf-btn-send">${t("confirm.send", getUILang())}</button>
        <button class="lf-btn lf-btn-cancel">${t("confirm.cancel", getUILang())}</button>
      </div>
    `

    const originalPre = modal.querySelector(".lf-confirm-original-pre")!
    originalPre.textContent = originalText

    const textarea = modal.querySelector(".lf-confirm-textarea") as HTMLTextAreaElement
    textarea.value = translatedText

    let currentTranslated = translatedText

    overlay.appendChild(modal)
    document.body.appendChild(overlay)

    modal.setAttribute("tabindex", "-1")
    modal.focus()

    const resetBtn = modal.querySelector(".lf-btn-reset")!
    const retranslateBtn = modal.querySelector(".lf-btn-retranslate")!
    const sendBtn = modal.querySelector(".lf-btn-send")!
    const sendOriginalBtn = modal.querySelector(".lf-btn-send-original")!
    const cancelBtn = modal.querySelector(".lf-btn-cancel")!

    const cleanup = (result: { text: string; action: "send" | "edit" | "send-original" } | null) => {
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
      retranslateBtn.textContent = t("confirm.translating", getUILang())
      try {
        const newTranslation = await onRetranslate(originalText, targetLang)
        currentTranslated = newTranslation
        textarea.value = newTranslation
        textarea.classList.remove("lf-confirm-textarea-error")
      } catch {
        console.log("[LF] retranslate failed")
      } finally {
        retranslateBtn.classList.remove("lf-btn-retranslate-loading")
        retranslateBtn.textContent = t("confirm.retranslate", getUILang())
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
        textarea.placeholder = t("confirm.emptyError", getUILang())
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
          textarea.placeholder = t("confirm.emptyError", getUILang())
          return
        }
        textarea.classList.remove("lf-confirm-textarea-error")
        cleanup({ text: textarea.value, action: "send" })
      }
    }
    document.addEventListener("keydown", onKeydown, true)
  })
}

function detectAdapter(): SiteAdapter | null {
  const adapters: SiteAdapter[] = [new ChatGPTAdapter(), new GeminiAdapter(), new ClaudeAdapter()]
  for (const a of adapters) {
    if (a.isMatch()) return a
  }
  return null
}

async function translateInputText(text: string, target: Language, skipCache = false): Promise<{ translated: string; cacheKey: string }> {
  if (!translationManager) throw new Error("TranslationManager not initialized")

  console.log("[LF] translate-input: tgt=%s skipCache=%s text=%s", target, skipCache, text.substring(0, 200))

  let cacheKey = ""

  const translated = await translateMarkdown(text, async (texts) => {
    cacheKey = texts.join("\n")
    const { translations } = await translationManager!.translateBatch(texts, target, skipCache)
    return translations
  })

  console.log("[LF] translate-input done: tgt=%s result=%s", target, translated.substring(0, 200))
  return { translated, cacheKey }
}

async function handleInputTranslation(inputText: string): Promise<void> {
  if (!adapter || isTranslatingInput) {
    console.log("[LF] input-skip: adapter=%s locked=%s", !!adapter, isTranslatingInput)
    return
  }

  if (!inputText.trim()) {
    console.log("[LF] input-empty: sending original")
    adapter.sendMessage()
    return
  }

  const settings = await getSettings()
  console.log("[LF] input-start: mode=%s tgt=%s text=%s", settings.translationMode, settings.siteLanguage, inputText.substring(0, 200))

  isTranslatingInput = true
  setSendButtonLoading(true)
  try {
    lastUserOriginalText = inputText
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
      if (translationFailed) {
        alert(t("confirm.translateFailed", getUILang()))
      }
      const result = await showTranslationConfirmModal(inputText, translated, "auto", settings.siteLanguage, async (text, lang) => {
        const r = await translateInputText(text, lang as Language, true)
        return r.translated
      })
      if (result === null) {
        console.log("[LF] input-cancelled")
        isTranslatingInput = false
        setSendButtonLoading(false)
        return
      }
      console.log("[LF] input-confirm: action=%s text=%s", result.action, result.text.substring(0, 100))
      if (result.action === "send-original") {
        lastUserOriginalText = ""
        adapter.setInputText(result.text)
      } else {
        if (result.text.trim()) {
          await setCachedTranslation({
            originalText: cacheKey || inputText,
            translatedText: result.text,
            targetLanguage: settings.siteLanguage,
            provider: translator?.getAvailableProviders()[0] ?? "unknown",
          })
        }
        adapter.setInputText(result.text)
      }
    } else {
      console.log("[LF] input-auto: sending translated")
      await setCachedTranslation({
        originalText: cacheKey || inputText,
        translatedText: translated,
        targetLanguage: settings.siteLanguage,
        provider: translator?.getAvailableProviders()[0] ?? "unknown",
      })
      adapter.setInputText(translated)
    }

    await new Promise(resolve => setTimeout(resolve, 100))
    isSendingByExtension = true
    adapter.sendMessage()
    isSendingByExtension = false
    console.log("[LF] input-sent")
  } catch (error) {
    console.log("[LF] input-error: %s", error)
    isSendingByExtension = true
    adapter.sendMessage()
    isSendingByExtension = false
  } finally {
    isTranslatingInput = false
    setSendButtonLoading(false)
  }
}

async function handleOutputTranslation(element: Element, retry = false): Promise<void> {
  if (!adapter || !completionDetector) return

  const settings = await getSettings()
  if (settings.translationMode === "off") return

  console.log("[LF] output-start: retry=%s", retry)

  let currentElement = element
  if (retry) {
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

  if (!retry) {
    console.log("[LF] output-wait-completion: msgId=%s", messageId)
    await completionDetector.waitForCompletion(
      currentElement,
      () => adapter!.getResponseText(currentElement)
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
    const extractorChain = new ExtractorChain(
      [
        new HtmlMarkdownExtractor(el => adapter.getResponseHTML(el)),
        new PlainTextExtractor(el => adapter.getResponseText(el)),
      ],
      el => adapter.getResponseText(el),
    )
    const markdownText = await extractorChain.extract(currentElement)
    console.log("[LF] output-markdown: msgId=%s text=%s", messageId, markdownText.substring(0, 300))

    let detectedSourceLang: string | undefined
    const translatedMarkdown = await translateMarkdown(markdownText, async (texts) => {
      const { translations, detectedSourceLang: detected } = await translationManager!.translateBatch(
        texts, settings.nativeLanguage, retry,
      )
      if (detected) detectedSourceLang = detected
      return translations
    })

    console.log("[LF] output-translated: msgId=%s detected=%s tgt=%s text=%s", messageId, detectedSourceLang ?? "auto", settings.nativeLanguage, translatedMarkdown.substring(0, 300))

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
    })

    overlay.addEventListener("lf-retry", () => {
      handleOutputTranslation(currentElement, true)
    })

    insertOverlay(currentElement, overlay, "assistant")
    adapter.markTranslated(currentElement, messageId)
    console.log("[LF] output-overlay-inserted: msgId=%s", messageId)

  } catch (error) {
    console.log("[LF] output-failed: msgId=%s err=%s", messageId, error)
    const originalHTML = adapter?.getResponseHTML(currentElement) ?? ""
    const overlay = createTranslationOverlay({
      sourceLanguage: settings.siteLanguage,
      targetLanguage: settings.nativeLanguage,
      translatedText: "",
      originalHTML,
      failed: true,
    })
    overlay.addEventListener("lf-retry", () => {
      handleOutputTranslation(currentElement, true)
    })
    insertOverlay(currentElement, overlay, "assistant")
    adapter.markTranslated(currentElement, messageId)
  }
}

function hookInputEvents(): void {
  if (!adapter) return

  const inputElement = adapter.getInputElement()
  if (!inputElement) {
    console.log("[LF] hook-input: element-not-found, retrying...")
    setTimeout(hookInputEvents, 1000)
    return
  }

  console.log("[LF] hook-input: element=%s", inputElement.tagName)

  document.addEventListener("keydown", async (e: Event) => {
    const ke = e as KeyboardEvent
    if (ke.key !== "Enter" || ke.shiftKey || ke.isComposing) return

    const target = ke.target as HTMLElement
    const input = adapter!.getInputElement()
    if (!input || (target !== input && !input.contains(target))) return

    const inputText = adapter!.getInputText()
    console.log("[LF] input-enter: text=%s", inputText.substring(0, 200))

    ke.preventDefault()
    ke.stopPropagation()
    ke.stopImmediatePropagation()

    const settings = await getSettings()
    if (settings.translationMode === "off") {
      adapter!.sendMessage()
      return
    }

    await handleInputTranslation(inputText)
  }, true)

  hookSendButton()
}

function hookSendButton(): void {
  const sendButton = adapter?.getSendButton()

  if (!sendButton) {
    console.log("[LF] hook-sendbtn: not-found, retrying...")
    setTimeout(hookSendButton, 1000)
    return
  }

  console.log("[LF] hook-sendbtn: found")

  document.addEventListener("click", async (e: Event) => {
    if (isSendingByExtension) return

    const target = e.target as HTMLElement
    const btn = adapter?.getSendButton()
    if (!btn || (target !== btn && !btn.contains(target))) return

    const inputText = adapter!.getInputText()
    console.log("[LF] input-sendbtn: text=%s", inputText.substring(0, 200))

    e.preventDefault()
    e.stopPropagation()
    e.stopImmediatePropagation()

    const settings = await getSettings()
    if (settings.translationMode === "off") {
      isSendingByExtension = true
      adapter!.sendMessage()
      isSendingByExtension = false
      return
    }

    await handleInputTranslation(inputText)
  }, true)
}

async function handleUserMessageTranslation(element: Element): Promise<void> {
  if (!adapter || !translator) return

  const settings = await getSettings()
  if (settings.translationMode === "off") return

  if (element.querySelector(".lf-translation-overlay")) return

  // Check dataset first (survives Angular in-place re-render),
  // then session-stored original text, then cache lookup.
  let originalText =
    (element as HTMLElement).dataset[ORIGINAL_TEXT_KEY] ||
    lastUserOriginalText ||
    null

  if (!originalText) {
    // Use adapter-provided clean text if available (Gemini user-query
    // contains screen-reader labels and button text that contaminate textContent)
    const translatedText =
      (element as HTMLElement).dataset[USER_TEXT_KEY] || element.textContent?.trim() || ""
    if (!translatedText || translatedText.length < 2) return
    originalText = await findOriginalByTranslated(translatedText)
    if (originalText) console.log("[LF] user-msg: found-from-cache text=%s", originalText.substring(0, 200))
  } else {
    console.log("[LF] user-msg: from-session text=%s", originalText.substring(0, 200))
  }

  if (!originalText) return

  // Store on element so it survives future in-place re-renders
  ;(element as HTMLElement).dataset[ORIGINAL_TEXT_KEY] = originalText

  try {
    const overlay = createTranslationOverlay({
      sourceLanguage: "auto",
      targetLanguage: settings.siteLanguage,
      translatedText: originalText,
      align: "right",
    })

    insertOverlay(element, overlay, "user")
    console.log("[LF] user-msg-overlay-inserted")

    lastUserOriginalText = ""
  } catch (error) {
    console.log("[LF] user-msg-error: %s", error)
  }
}

function observeResponses(): () => void {
  if (!adapter) return () => {}

  return adapter.observeMessages((element, role) => {
    if (role === "assistant") {
      console.log("[LF] observe: new-assistant-message")
      handleOutputTranslation(element)
    } else if (role === "user") {
      console.log("[LF] observe: new-user-message")
      handleUserMessageTranslation(element)
    }
  })
}

async function processExistingMessages(): Promise<void> {
  if (!adapter) return

  const elements = adapter.getResponseElements()
  console.log("[LF] process-existing: found=%d assistant-messages", elements.length)
  for (const element of elements) {
    if (!adapter.isTranslated(element)) {
      await handleOutputTranslation(element)
    }
  }

  const settings = await getSettings()
  if (settings.translationMode === "off") return

  const userBubbles = adapter?.getUserMessageElements() ?? []
  console.log("[LF] process-existing: found=%d user-messages", userBubbles.length)
  for (const bubble of userBubbles) {
    await handleUserMessageTranslation(bubble)
  }
}

let unobserveResponses: (() => void) | null = null
let unobserveTheme: (() => void) | null = null
let systemThemeMediaQuery: MediaQueryList | null = null
let systemThemeHandler: ((e: MediaQueryListEvent) => void) | null = null
let currentThemeMode: ThemeMode = "system"
let currentTakeOverSiteTheme: boolean = true

function getSystemTheme(): "light" | "dark" {
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
}

function applyTheme(themeMode: ThemeMode, takeOverSiteTheme: boolean = true): void {
  currentThemeMode = themeMode
  currentTakeOverSiteTheme = takeOverSiteTheme

  if (systemThemeMediaQuery && systemThemeHandler) {
    systemThemeMediaQuery.removeEventListener("change", systemThemeHandler)
    systemThemeMediaQuery = null
    systemThemeHandler = null
  }

  if (unobserveTheme) {
    unobserveTheme()
    unobserveTheme = null
  }

  const theme = themeMode === "system" ? getSystemTheme() : themeMode

  document.documentElement.classList.toggle("lf-dark", theme === "dark")

  if (takeOverSiteTheme && adapter?.setTheme) {
    adapter.setTheme(theme)
  }

  if (themeMode === "system") {
    systemThemeMediaQuery = window.matchMedia("(prefers-color-scheme: dark)")
    systemThemeHandler = (e: MediaQueryListEvent) => {
      const newTheme = e.matches ? "dark" : "light"
      console.log("[LF] theme-system-change: new=%s", newTheme)
      document.documentElement.classList.toggle("lf-dark", e.matches)
      if (currentTakeOverSiteTheme) {
        adapter?.setTheme?.(newTheme)
      }
    }
    systemThemeMediaQuery.addEventListener("change", systemThemeHandler)
  }

  if (takeOverSiteTheme && adapter.observeTheme) {
    unobserveTheme = adapter.observeTheme((siteTheme) => {
      const expectedTheme = currentThemeMode === "system" ? getSystemTheme() : currentThemeMode
      if (siteTheme !== expectedTheme) {
        console.log("[LF] theme-override-detected: site=%s expected=%s reapplying", siteTheme, expectedTheme)
        adapter?.setTheme?.(expectedTheme)
        document.documentElement.classList.toggle("lf-dark", expectedTheme === "dark")
      }
    })
  }
}

async function init(): Promise<void> {
  const settings = await getSettings()
  currentUILanguage = settings.uiLanguage

  // Initialize TranslationManager (shared by main flow and Playground)
  const allProviders = ["edge", "google", "openai-api", "universal-http"]
  const primaryProvider = settings.provider
  const fallbackProviders = allProviders.filter((p) => p !== primaryProvider)
  translator = new TranslatorManager({
    providers: [primaryProvider, ...fallbackProviders],
    fallbackEnabled: settings.fallbackEnabled,
  })
  translationManager = new TranslationManager(translator)
  console.log("[LF] init: provider=%s fallback=%s", primaryProvider, settings.fallbackEnabled)

  // Initialize Playground (works on all pages)
  if (Playground.isPageAllowed() && !(await Playground.isExcludedByUser())) {
    const playground = Playground.getInstance()
    playground.setTranslationManager(translationManager)
    playground.init()
  }

  adapter = detectAdapter()
  if (!adapter) {
    console.log("[LF] init: no-adapter-match")
    return
  }

  console.log("[LF] init: adapter=%s", adapter.name)

  completionDetector = adapter.createCompletionDetector()
  applyTheme(settings.theme, settings.takeOverSiteTheme)

  storage.watch({
    "app-settings": (change) => {
      const oldVal = { provider: "", fallbackEnabled: true, theme: "system" as ThemeMode, takeOverSiteTheme: true, ...change.oldValue }
      const newVal = { provider: "", fallbackEnabled: true, theme: "system" as ThemeMode, takeOverSiteTheme: true, ...change.newValue }

      if (newVal.provider !== oldVal.provider || newVal.fallbackEnabled !== oldVal.fallbackEnabled) {
        console.log("[LF] settings-change: provider=%s fallback=%s", newVal.provider, newVal.fallbackEnabled)
        const allProviders = ["edge", "google", "openai-api", "universal-http"]
        const primaryProvider = newVal.provider
        const fallbackProviders = allProviders.filter((p) => p !== primaryProvider)
        translator = new TranslatorManager({
          providers: [primaryProvider, ...fallbackProviders],
          fallbackEnabled: newVal.fallbackEnabled,
        })
        translationManager = new TranslationManager(translator)
        Playground.getInstance().setTranslationManager(translationManager)
      }

      if (newVal.theme !== oldVal.theme || newVal.takeOverSiteTheme !== oldVal.takeOverSiteTheme) {
        console.log("[LF] settings-change: theme=%s takeOver=%s", newVal.theme, newVal.takeOverSiteTheme)
        applyTheme(newVal.theme, newVal.takeOverSiteTheme)
      }

      if (newVal.uiLanguage !== oldVal.uiLanguage) {
        currentUILanguage = newVal.uiLanguage
      }
    }
  })

  const startHooks = () => {
    console.log("[LF] start-hooks")
    hookInputEvents()
    if (unobserveResponses) unobserveResponses()
    unobserveResponses = observeResponses()
    setTimeout(processExistingMessages, 2000)
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", startHooks)
  } else {
    startHooks()
  }

  onUrlChange(() => {
    console.log("[LF] spa-nav: re-hooking...")
    setTimeout(startHooks, 1500)
  })

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.type === "clear-cache") {
      clearCache().then(() => {
        console.log("[LF] cache-cleared: from-popup")
        sendResponse({ success: true })
      }).catch((err) => {
        console.log("[LF] cache-clear-error: %s", err)
        sendResponse({ success: false, error: String(err) })
      })
      return true
    }
  })
}

init()
