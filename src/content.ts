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
import { ExtractorChain, NativeCopyExtractor, HtmlMarkdownExtractor, PlainTextExtractor } from "./utils/extractor"
import { TranslationManager } from "./translation/manager"
import "./utils/overlay.css"

let adapter: SiteAdapter | null = null
let translator: TranslatorManager | null = null
let translationManager: TranslationManager | null = null
let completionDetector: CompletionDetector | null = null
let isTranslatingInput = false
let isSendingByExtension = false
let lastUserOriginalText: string = ""

function setSendButtonLoading(loading: boolean): void {
  const sendButton = adapter?.getSendButton()
  if (!sendButton) return

  if (loading) {
    sendButton.setAttribute("data-lf-loading", "true")
    sendButton.setAttribute("aria-disabled", "true")
    ;(sendButton as HTMLButtonElement).disabled = true
    sendButton.classList.add("lf-send-loading")
  } else {
    sendButton.removeAttribute("data-lf-loading")
    sendButton.removeAttribute("aria-disabled")
    ;(sendButton as HTMLButtonElement).disabled = false
    sendButton.classList.remove("lf-send-loading")
  }
}

/**
 * Insert a translation overlay using the adapter's custom method if available,
 * otherwise fall back to the default insertTranslationOverlay.
 */
function insertOverlay(element: Element, overlay: HTMLElement, role: "user" | "assistant"): void {
  if (adapter?.insertOverlay) {
    adapter.insertOverlay(element, overlay, role)
  } else {
    insertTranslationOverlay(element, overlay)
  }
}

/**
 * Create and show a confirmation modal for semi-auto mode
 * Returns the edited text if confirmed, or null if cancelled
 */
function showTranslationConfirmModal(
  originalText: string,
  translatedText: string,
  sourceLang: string,
  targetLang: string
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
        <div class="lf-confirm-label">原文</div>
        <div class="lf-confirm-view lf-confirm-original-pre"></div>
        <div class="lf-confirm-label-row">
          <span class="lf-confirm-label">翻译</span>
          <button class="lf-btn-reset">重置</button>
        </div>
        <textarea class="lf-confirm-textarea"></textarea>
      </div>
      <div class="lf-confirm-footer">
        <button class="lf-btn lf-btn-send-original">直接发送</button>
        <button class="lf-btn lf-btn-send">发送</button>
        <button class="lf-btn lf-btn-cancel">取消</button>
      </div>
    `

    // Original: pre-wrap plain text only
    const originalPre = modal.querySelector(".lf-confirm-original-pre")!
    originalPre.textContent = originalText

    // Translated: textarea for editing
    const textarea = modal.querySelector(".lf-confirm-textarea") as HTMLTextAreaElement
    textarea.value = translatedText

    overlay.appendChild(modal)
    document.body.appendChild(overlay)

    // Auto-focus modal so keydown events are captured immediately
    modal.setAttribute("tabindex", "-1")
    modal.focus()

    const resetBtn = modal.querySelector(".lf-btn-reset")!
    const sendBtn = modal.querySelector(".lf-btn-send")!
    const sendOriginalBtn = modal.querySelector(".lf-btn-send-original")!
    const cancelBtn = modal.querySelector(".lf-btn-cancel")!

    const cleanup = (result: { text: string; action: "send" | "edit" | "send-original" } | null) => {
      overlay.remove()
      resolve(result)
    }

    resetBtn.addEventListener("click", () => {
      textarea.value = translatedText
      textarea.classList.remove("lf-confirm-textarea-error")
    })

    textarea.addEventListener("input", () => {
      if (textarea.value.trim()) {
        textarea.classList.remove("lf-confirm-textarea-error")
      }
    })

    sendBtn.addEventListener("click", () => {
      if (!textarea.value.trim()) {
        textarea.classList.add("lf-confirm-textarea-error")
        textarea.placeholder = "翻译内容不能为空"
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
          textarea.placeholder = "翻译内容不能为空"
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

/**
 * Translate user input text using Markdown AST.
 * Only text nodes are translated; code, links, etc. are preserved.
 */
async function translateInputText(text: string, source: Language, target: Language): Promise<{ translated: string; cacheKey: string }> {
  if (!translationManager) throw new Error("TranslationManager not initialized")

  console.log("[LF input] translateInputText:", {
    source,
    target,
    inputLen: text.length,
    inputPreview: text.substring(0, 200),
  })

  let cacheKey = ""

  const translated = await translateMarkdown(text, async (texts) => {
    console.log("[LF input] translateMarkdown callback:", {
      textCount: texts.length,
      texts: texts.map((t, i) => ({ i, len: t.length, preview: t.substring(0, 80) })),
    })

    cacheKey = texts.join("\n")

    const { translations } = await translationManager!.translateBatch(texts, source, target)

    console.log("[LF input] translateBatch result:", {
      count: translations.length,
      expected: texts.length,
      results: translations.map((t, i) => ({ i, len: t.length, preview: t.substring(0, 80) })),
    })

    return translations
  })

  console.log("[LF input] translateInputText result:", {
    outputLen: translated.length,
    outputPreview: translated.substring(0, 200),
  })

  return { translated, cacheKey }
}

async function handleInputTranslation(inputText: string): Promise<void> {
  if (!adapter || isTranslatingInput) {
    console.log("[AI Chat Translator] handleInputTranslation skipped:", { adapter: !!adapter, isTranslatingInput })
    return
  }

  if (!inputText.trim()) {
    console.log("[AI Chat Translator] Input text is empty, sending original")
    adapter.sendMessage()
    return
  }

  const settings = await getSettings()
  console.log("[AI Chat Translator] Translating:", { native: settings.nativeLanguage, site: settings.siteLanguage, mode: settings.translationMode, text: inputText.substring(0, 50) })

  isTranslatingInput = true
  setSendButtonLoading(true)
  try {
    lastUserOriginalText = inputText
    let translated: string
    let cacheKey = ""
    let translationFailed = false

    try {
      // Input: auto-detect source → site language
      const result = await translateInputText(inputText, "auto", settings.siteLanguage)
      translated = result.translated
      cacheKey = result.cacheKey
      console.log("[AI Chat Translator] Translated:", translated.substring(0, 100))
    } catch (translateError) {
      console.error("[AI Chat Translator] Translation failed:", translateError)
      translationFailed = true
      translated = inputText
    }

    // Semi-auto mode: show confirmation modal
    if (settings.translationMode === "semi-auto") {
      if (translationFailed) {
        alert("翻译失败，请检查翻译引擎设置")
      }
      const result = await showTranslationConfirmModal(
        inputText,
        translated,
        "auto",
        settings.siteLanguage
      )
      if (result === null) {
        // User cancelled
        isTranslatingInput = false
        setSendButtonLoading(false)
        return
      }
      if (result.action === "send-original") {
        // Direct send: use original text, skip cache and overlay
        lastUserOriginalText = ""
        adapter.setInputText(result.text)
      } else {
        // Send translated: cache the translation, show overlay with original
        if (result.text.trim()) {
          await setCachedTranslation({
            originalText: cacheKey || inputText,
            translatedText: result.text,
            sourceLanguage: "auto",
            targetLanguage: settings.siteLanguage,
            provider: translator?.getAvailableProviders()[0] ?? "unknown",
          })
        }
        adapter.setInputText(result.text)
      }
    } else {
      // Auto mode: use translated text directly, cache before send
      await setCachedTranslation({
        originalText: cacheKey || inputText,
        translatedText: translated,
        sourceLanguage: "auto",
        targetLanguage: settings.siteLanguage,
        provider: translator?.getAvailableProviders()[0] ?? "unknown",
      })
      adapter.setInputText(translated)
    }

    await new Promise(resolve => setTimeout(resolve, 100))
    isSendingByExtension = true
    adapter.sendMessage()
    isSendingByExtension = false
  } catch (error) {
    console.error("[AI Chat Translator] Input translation failed:", error)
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

  const messageId = adapter.getMessageId(element)

  console.log("[AI Chat Translator] handleOutputTranslation:", { messageId })

  if (!retry && adapter.isTranslated(element)) {
    console.log("[AI Chat Translator] Output already translated, skipping")
    return
  }

  await completionDetector.waitForCompletion(
    element,
    () => adapter!.getResponseText(element)
  )

  const finalText = adapter.getResponseText(element)
  console.log("[LF output] getResponseText:", {
    messageId,
    textLen: finalText.length,
    textPreview: finalText.substring(0, 200),
  })

  if (!finalText.trim()) {
    console.log("[LF output] Empty or detached element, skipping")
    return
  }

  try {
    // Flow: Get Markdown → Markdown AST translate → Markdown → HTML (Marked)
    // Uses ExtractorChain: NativeCopy → HtmlMarkdown → PlainText
    const extractorChain = new ExtractorChain(
      [
        new NativeCopyExtractor(el => adapter.getCopyButton?.(el) ?? null),
        new HtmlMarkdownExtractor(el => adapter.getResponseHTML(el)),
        new PlainTextExtractor(el => adapter.getResponseText(el)),
      ],
      el => adapter.getResponseText(el),
    )
    const markdownText = await extractorChain.extract(element)
    console.log("[LF output] step0 - extracted markdown:", {
      len: markdownText.length,
      preview: markdownText.substring(0, 300),
    })

    // Use Markdown AST: translate only text nodes, structure is preserved
    let detectedSourceLang: string = "en"
    const translatedMarkdown = await translateMarkdown(markdownText, async (texts) => {
      console.log("[LF output] translateMarkdown callback:", {
        textCount: texts.length,
        texts: texts.map((t, i) => ({ i, len: t.length, preview: t.substring(0, 80) })),
      })

      const { translations, detectedSourceLang: detected } = await translationManager!.translateBatch(
        texts, "auto", settings.nativeLanguage, retry,
      )
      detectedSourceLang = detected

      console.log("[LF output] translateBatch result:", {
        count: translations.length,
        expected: texts.length,
        results: translations.map((t, i) => ({ i, len: t.length, preview: t.substring(0, 80) })),
      })

      return translations
    })

    console.log("[LF output] step8 - translatedMarkdown:", {
      len: translatedMarkdown.length,
      preview: translatedMarkdown.substring(0, 300),
      detectedSourceLang,
    })

    const detectedLang = normalizeLanguage(detectedSourceLang)
    if (detectedLang === settings.nativeLanguage) {
      console.log("[LF output] Skip: detected language matches native language", { detected: detectedLang, native: settings.nativeLanguage })
      adapter.markTranslated(element, messageId)
      return
    }
    if (!settings.translateVariants && getLanguageGroup(detectedLang) === getLanguageGroup(settings.nativeLanguage)) {
      console.log("[LF output] Skip: language variant group matches", { detected: detectedLang, native: settings.nativeLanguage, group: getLanguageGroup(detectedLang) })
      adapter.markTranslated(element, messageId)
      return
    }

    console.log("[LF output] step9 - creating overlay:", {
      detected: detectedLang,
      native: settings.nativeLanguage,
      translatedMarkdownLen: translatedMarkdown.length,
      translatedMarkdownPreview: translatedMarkdown.substring(0, 200),
    })

    const originalHTML = adapter.getResponseHTML(element)
    const overlay = createTranslationOverlay({
      sourceLanguage: detectedSourceLang,
      targetLanguage: settings.nativeLanguage,
      translatedText: translatedMarkdown,
      originalText: markdownText,
      originalHTML,
    })

    overlay.addEventListener("lf-retry", () => {
      handleOutputTranslation(element, true)
    })

    insertOverlay(element, overlay, "assistant")
    adapter.markTranslated(element, messageId)
    console.log("[LF output] overlay inserted successfully")
  } catch (error) {
    console.error("[LF output] translation failed:", error)
    const originalHTML = adapter?.getResponseHTML(element) ?? ""
    const overlay = createTranslationOverlay({
      sourceLanguage: settings.siteLanguage,
      targetLanguage: settings.nativeLanguage,
      translatedText: "",
      originalHTML,
      failed: true,
    })
    overlay.addEventListener("lf-retry", () => {
      handleOutputTranslation(element, true)
    })
    insertOverlay(element, overlay, "assistant")
    adapter.markTranslated(element, messageId)
  }
}

function hookInputEvents(): void {
  if (!adapter) return

  const inputElement = adapter.getInputElement()
  if (!inputElement) {
    console.log("[AI Chat Translator] Input element not found, retrying in 1s...")
    setTimeout(hookInputEvents, 1000)
    return
  }

  console.log("[AI Chat Translator] Input element found:", inputElement.tagName, inputElement.id)

  // Intercept at document level (capture phase) to beat React's delegated listeners.
  document.addEventListener("keydown", async (e: Event) => {
    const ke = e as KeyboardEvent
    if (ke.key !== "Enter" || ke.shiftKey || ke.isComposing) return

    const target = ke.target as HTMLElement
    const input = adapter!.getInputElement()
    if (!input || (target !== input && !input.contains(target))) return

    const inputText = adapter!.getInputText()
    console.log("[LF input] raw getInputText:", JSON.stringify(inputText))
    console.log("[LF input] raw newlines:", [...inputText].filter(c => c === '\n').length, "chars:", inputText.length)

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
    setTimeout(hookSendButton, 1000)
    return
  }

  console.log("[AI Chat Translator] Send button hooked")

  document.addEventListener("click", async (e: Event) => {
    if (isSendingByExtension) return

    const target = e.target as HTMLElement
    const btn = adapter?.getSendButton()
    if (!btn || (target !== btn && !btn.contains(target))) return

    const inputText = adapter!.getInputText()
    console.log("[LF input] raw getInputText (send btn):", JSON.stringify(inputText))
    console.log("[LF input] raw newlines:", [...inputText].filter(c => c === '\n').length, "chars:", inputText.length)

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

  // Skip if already has overlay
  if (element.querySelector(".lf-translation-overlay")) return

  // Try lastUserOriginalText first (for current session messages)
  let originalText = lastUserOriginalText || null

  // Fall back to cache lookup (for messages after reload)
  if (!originalText) {
    const translatedText = element.textContent?.trim()
    if (!translatedText || translatedText.length < 2) return
    originalText = await findOriginalByTranslated(translatedText)
  }

  if (!originalText) return

  console.log("[AI Chat Translator] handleUserMessageTranslation:", originalText.substring(0, 50))

  try {
    const overlay = createTranslationOverlay({
      sourceLanguage: "auto",
      targetLanguage: settings.siteLanguage,
      translatedText: originalText,
      align: "right",
    })

    insertOverlay(element, overlay, "user")

    // Clear after use
    lastUserOriginalText = ""
  } catch (error) {
    console.error("[AI Chat Translator] User message translation failed:", error)
  }
}

function observeResponses(): () => void {
  if (!adapter) return () => {}

  return adapter.observeMessages((element, role) => {
    if (role === "assistant") {
      handleOutputTranslation(element)
    } else if (role === "user") {
      handleUserMessageTranslation(element)
    }
  })
}

async function processExistingMessages(): Promise<void> {
  if (!adapter) return

  // Process assistant messages
  const elements = adapter.getResponseElements()
  for (const element of elements) {
    if (!adapter.isTranslated(element)) {
      await handleOutputTranslation(element)
    }
  }

  // Process user messages - insert overlay from cache
  const settings = await getSettings()
  if (settings.translationMode === "off") return

  const userBubbles = adapter?.getUserMessageElements() ?? []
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

  // Remove previous system theme listener
  if (systemThemeMediaQuery && systemThemeHandler) {
    systemThemeMediaQuery.removeEventListener("change", systemThemeHandler)
    systemThemeMediaQuery = null
    systemThemeHandler = null
  }

  // Remove previous theme observer
  if (unobserveTheme) {
    unobserveTheme()
    unobserveTheme = null
  }

  const theme = themeMode === "system" ? getSystemTheme() : themeMode
  console.log("[AI Chat Translator] Applying theme:", theme, "takeOver:", takeOverSiteTheme)

  // Always apply lf-dark class for overlay CSS variables
  document.documentElement.classList.toggle("lf-dark", theme === "dark")

  // Only set site theme if takeOverSiteTheme is true and adapter supports it
  if (takeOverSiteTheme && adapter?.setTheme) {
    adapter.setTheme(theme)
  }

  // Listen for system theme changes if mode is "system"
  if (themeMode === "system") {
    systemThemeMediaQuery = window.matchMedia("(prefers-color-scheme: dark)")
    systemThemeHandler = (e: MediaQueryListEvent) => {
      const newTheme = e.matches ? "dark" : "light"
      console.log("[AI Chat Translator] System theme changed:", newTheme)
      document.documentElement.classList.toggle("lf-dark", e.matches)
      if (currentTakeOverSiteTheme) {
        adapter?.setTheme?.(newTheme)
      }
    }
    systemThemeMediaQuery.addEventListener("change", systemThemeHandler)
  }

  // Watch for theme being overridden by the site using adapter's observeTheme
  // Only re-apply if takeOverSiteTheme is true
  if (takeOverSiteTheme && adapter.observeTheme) {
    unobserveTheme = adapter.observeTheme((siteTheme) => {
      const expectedTheme = currentThemeMode === "system" ? getSystemTheme() : currentThemeMode

      // If theme was changed by the site, re-apply our setting
      if (siteTheme !== expectedTheme) {
        console.log("[AI Chat Translator] Theme overridden by site, re-applying:", expectedTheme)
        adapter?.setTheme?.(expectedTheme)
        document.documentElement.classList.toggle("lf-dark", expectedTheme === "dark")
      }
    })
  }
}

async function init(): Promise<void> {
  adapter = detectAdapter()
  if (!adapter) {
    console.log("[AI Chat Translator] No matching site adapter found")
    return
  }

  const settings = await getSettings()
  const allProviders = ["edge", "google-free", "ai", "universal-http"]
  const primaryProvider = settings.provider
  const fallbackProviders = allProviders.filter((p) => p !== primaryProvider)
  translator = new TranslatorManager({
    providers: [primaryProvider, ...fallbackProviders],
    fallbackEnabled: settings.fallbackEnabled,
  })
  translationManager = new TranslationManager(translator)

  completionDetector = adapter.createCompletionDetector()

  console.log(`[AI Chat Translator] Initialized for ${adapter.name}`)

  // Apply theme
  applyTheme(settings.theme, settings.takeOverSiteTheme)

  // Watch for settings changes from popup
  storage.watch({
    "app-settings": (change) => {
      const oldVal = { provider: "", fallbackEnabled: true, theme: "system" as ThemeMode, takeOverSiteTheme: true, ...change.oldValue }
      const newVal = { provider: "", fallbackEnabled: true, theme: "system" as ThemeMode, takeOverSiteTheme: true, ...change.newValue }

      // Provider changes
      if (newVal.provider !== oldVal.provider || newVal.fallbackEnabled !== oldVal.fallbackEnabled) {
        console.log("[AI Chat Translator] Provider settings changed, re-creating translator")
        const allProviders = ["edge", "google-free", "ai", "universal-http"]
        const primaryProvider = newVal.provider
        const fallbackProviders = allProviders.filter((p) => p !== primaryProvider)
        translator = new TranslatorManager({
          providers: [primaryProvider, ...fallbackProviders],
          fallbackEnabled: newVal.fallbackEnabled,
        })
        translationManager = new TranslationManager(translator)
        console.log(`[AI Chat Translator] Translator re-created with provider: ${primaryProvider}`)
      }

      // Theme changes
      if (newVal.theme !== oldVal.theme || newVal.takeOverSiteTheme !== oldVal.takeOverSiteTheme) {
        console.log("[AI Chat Translator] Theme changed:", newVal.theme, "takeOver:", newVal.takeOverSiteTheme)
        applyTheme(newVal.theme, newVal.takeOverSiteTheme)
      }
    }
  })

  const startHooks = () => {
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

  // Re-hook on SPA navigation
  onUrlChange(() => {
    console.log("[AI Chat Translator] SPA navigation detected, re-hooking...")
    setTimeout(startHooks, 1500)
  })

  // Listen for clear-cache message from popup
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.type === "clear-cache") {
      clearCache().then(() => {
        console.log("[AI Chat Translator] Cache cleared via popup")
        sendResponse({ success: true })
      }).catch((err) => {
        console.error("[AI Chat Translator] Failed to clear cache:", err)
        sendResponse({ success: false, error: String(err) })
      })
      return true // keep message channel open for async response
    }
  })
}

init()
