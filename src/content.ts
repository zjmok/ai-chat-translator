import type { SiteAdapter } from "./adapters/types"
import { ChatGPTAdapter } from "./adapters/chatgpt"
import { GeminiAdapter } from "./adapters/gemini"
import { ClaudeAdapter } from "./adapters/claude"
import { TranslatorManager } from "./providers/manager"
import { DebounceDetector, ChatGPTCompletionDetector, ClaudeCompletionDetector, GeminiCompletionDetector } from "./utils/completion"
import { translateMarkdown } from "./utils/markdown-ast"
import { chunkText } from "./utils"
import { getCachedTranslation, setCachedTranslation, findOriginalByTranslated } from "./storage/cache"
import { getSettings, storage, type ThemeMode } from "./storage/settings"
import { createTranslationOverlay, insertTranslationOverlay, htmlToMarkdown, markdownToHtml, getLangLabel } from "./utils/overlay"
import type { Language } from "./providers/types"
import { normalizeLanguage, getLanguageGroup } from "./providers/types"
import type { CompletionDetector } from "./utils/completion"
import "./utils/overlay.css"

let adapter: SiteAdapter | null = null
let translator: TranslatorManager | null = null
let completionDetector: CompletionDetector | null = null
let isTranslatingInput = false
let isSendingByExtension = false
let lastUserOriginalText: string = ""

function getSendButton(): Element | null {
  // ChatGPT
  const chatgptBtn = document.querySelector('[data-testid="send-button"]') ??
    document.querySelector('button[aria-label="Send prompt"]')
  if (chatgptBtn) return chatgptBtn

  // Gemini
  const geminiBtn = document.querySelector('button.send-button') ??
    document.querySelector('[data-test-id="send-button-container"] button') ??
    document.querySelector('.send-button-container button')
  if (geminiBtn) return geminiBtn

  // Claude
  const claudeBtn = document.querySelector('button[aria-label="Send message"]')
  if (claudeBtn) return claudeBtn

  return null
}

function setSendButtonLoading(loading: boolean): void {
  const sendButton = getSendButton()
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
        <textarea class="lf-confirm-textarea" rows="4"></textarea>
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
    })

    sendBtn.addEventListener("click", () => {
      cleanup({ text: textarea.value, action: "send" })
    })

    sendOriginalBtn.addEventListener("click", () => {
      cleanup({ text: originalText, action: "send-original" })
    })

    cancelBtn.addEventListener("click", () => cleanup(null))

    const onKeydown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        document.removeEventListener("keydown", onKeydown)
        cleanup(null)
      }
    }
    document.addEventListener("keydown", onKeydown)
  })
}

/**
 * Extract original HTML from response element.
 * Uses .font-claude-response-body for Claude (excludes tool use titles),
 * falls back to .font-claude-response or .markdown for other sites.
 */
function extractOriginalHTML(element: Element): string {
  const contentParagraphs = element.querySelectorAll(".font-claude-response-body")
  if (contentParagraphs.length > 0) {
    return Array.from(contentParagraphs).map(p => p.outerHTML).join("\n")
  }
  const markdownContent = element.querySelector(".font-claude-response") ??
    element.querySelector(".markdown") ??
    element
  return markdownContent?.innerHTML ?? ""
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
  if (!translator) throw new Error("Translator not initialized")

  console.log("[LF input] translateInputText:", {
    source,
    target,
    inputLen: text.length,
    inputPreview: text.substring(0, 200),
  })

  let cacheKey = ""

  // Same pipeline as output: Markdown AST translate + tokensToMarkdown rebuild
  const translated = await translateMarkdown(text, async (texts) => {
    console.log("[LF input] translateMarkdown callback:", {
      textCount: texts.length,
      texts: texts.map((t, i) => ({ i, len: t.length, preview: t.substring(0, 80) })),
    })

    // Translate all text segments, potentially in chunks
    const allText = texts.join("\n\n__LF_SEP__\n\n")
    cacheKey = allText
    console.log("[LF input] joined text for translation:", {
      len: allText.length,
      preview: allText.substring(0, 200),
    })

    // Check cache first
    const cacheProvider = translator.getAvailableProviders()[0]
    const cached = await getCachedTranslation(allText, source, target, cacheProvider)
    if (cached) {
      console.log("[LF input] cache hit:", { source, target, textLen: text.length })
      const split = cached.translatedText.split("\n\n__LF_SEP__\n\n")
      console.log("[LF input] cache split result:", {
        count: split.length,
        expected: texts.length,
        results: split.map((t, i) => ({ i, len: t.length, preview: t.substring(0, 80) })),
      })
      return split
    }

    const chunks = chunkText(allText)
    console.log("[LF input] chunkText:", {
      chunkCount: chunks.length,
      chunks: chunks.map((c, i) => ({ i, len: c.length })),
    })

    const translatedChunks: string[] = []

    for (let ci = 0; ci < chunks.length; ci++) {
      const chunk = chunks[ci]
      console.log(`[LF input] translating chunk ${ci + 1}/${chunks.length}:`, {
        len: chunk.length,
        preview: chunk.substring(0, 150),
      })

      const result = await translator.translate({
        text: chunk,
        sourceLanguage: source,
        targetLanguage: target,
      })

      console.log(`[LF input] chunk ${ci + 1}/${chunks.length} translated:`, {
        provider: result.provider,
        from: result.sourceLanguage,
        to: result.targetLanguage,
        inputLen: chunk.length,
        outputLen: result.translatedText.length,
        outputPreview: result.translatedText.substring(0, 150),
      })

      translatedChunks.push(result.translatedText)
    }

    const fullTranslated = translatedChunks.join("\n\n")
    const split = fullTranslated.split("\n\n__LF_SEP__\n\n")
    console.log("[LF input] split translated text back:", {
      count: split.length,
      expected: texts.length,
      results: split.map((t, i) => ({ i, len: t.length, preview: t.substring(0, 80) })),
    })
    return split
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
        await setCachedTranslation({
          originalText: cacheKey || inputText,
          translatedText: result.text,
          sourceLanguage: "auto",
          targetLanguage: settings.siteLanguage,
          provider: translator?.getAvailableProviders()[0] ?? "unknown",
        })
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
    // Priority: 1) Site's native copy button (most accurate)
    //           2) htmlToMarkdown fallback (Turndown conversion)
    let markdownText: string
    const originalHTML = extractOriginalHTML(element)

    if (adapter.getResponseMarkdown) {
      console.log("[LF output] step0 - trying getResponseMarkdown (native copy button)")
      const nativeMarkdown = await adapter.getResponseMarkdown(element)
      if (nativeMarkdown) {
        markdownText = nativeMarkdown
        console.log("[LF output] step0 - got markdown from native copy button:", {
          len: markdownText.length,
          preview: markdownText.substring(0, 300),
        })
      } else {
        // Fallback to htmlToMarkdown
        markdownText = originalHTML ? htmlToMarkdown(originalHTML) : finalText
        console.log("[LF output] step0 - native copy failed, using htmlToMarkdown fallback:", {
          len: markdownText.length,
          preview: markdownText.substring(0, 300),
        })
      }
    } else {
      // No getResponseMarkdown method, use htmlToMarkdown
      markdownText = originalHTML ? htmlToMarkdown(originalHTML) : finalText
      console.log("[LF output] step0 - no getResponseMarkdown, using htmlToMarkdown:", {
        len: markdownText.length,
        preview: markdownText.substring(0, 300),
      })
    }

    // Use Markdown AST: translate only text nodes, structure is preserved
    let detectedSourceLang: string = "en"
    const translatedMarkdown = await translateMarkdown(markdownText, async (texts) => {
      console.log("[LF output] step2 - extractFromTokens:", {
        textCount: texts.length,
        texts: texts.map((t, i) => ({ i, len: t.length, preview: t.substring(0, 80) })),
      })

      const allText = texts.join("\n\n__LF_SEP__\n\n")
      console.log("[LF output] step3 - joined for translation:", {
        len: allText.length,
        preview: allText.substring(0, 300),
      })

      // Check cache (skip if retry)
      const cacheProvider = translator.getAvailableProviders()[0]
      if (!retry) {
        const cached = await getCachedTranslation(allText, "auto", settings.nativeLanguage, cacheProvider)
        if (cached) {
          console.log("[LF output] cache hit:", {
            translatedLen: cached.translatedText.length,
            translatedPreview: cached.translatedText.substring(0, 200),
            sourceLanguage: cached.sourceLanguage,
          })
          detectedSourceLang = cached.sourceLanguage
          const split = cached.translatedText.split("\n\n__LF_SEP__\n\n")
          console.log("[LF output] cache split result:", {
            count: split.length,
            expected: texts.length,
            results: split.map((t, i) => ({ i, len: t.length, preview: t.substring(0, 80) })),
          })
          return split
        }
      }

      const chunks = chunkText(allText)
      console.log("[LF output] step4 - chunkText:", {
        chunkCount: chunks.length,
        chunks: chunks.map((c, i) => ({ i, len: c.length })),
      })

      const translatedChunks: string[] = []

      for (let ci = 0; ci < chunks.length; ci++) {
        const chunk = chunks[ci]
        console.log(`[LF output] step5 - translating chunk ${ci + 1}/${chunks.length}:`, {
          len: chunk.length,
          preview: chunk.substring(0, 150),
        })

        const result = await translator.translate({
          text: chunk,
          sourceLanguage: "auto",
          targetLanguage: settings.nativeLanguage,
        })

        console.log(`[LF output] step6 - chunk ${ci + 1}/${chunks.length} translated:`, {
          provider: result.provider,
          from: result.sourceLanguage,
          to: result.targetLanguage,
          inputLen: chunk.length,
          outputLen: result.translatedText.length,
          outputPreview: result.translatedText.substring(0, 150),
        })

        detectedSourceLang = result.sourceLanguage

        translatedChunks.push(result.translatedText)
      }

      const fullTranslated = translatedChunks.join("\n\n")

      if (!retry) {
        await setCachedTranslation({
          originalText: allText,
          translatedText: fullTranslated,
          sourceLanguage: "auto",
          targetLanguage: settings.nativeLanguage,
          provider: cacheProvider,
        })
      }

      const split = fullTranslated.split("\n\n__LF_SEP__\n\n")
      console.log("[LF output] step7 - split translated text back:", {
        count: split.length,
        expected: texts.length,
        results: split.map((t, i) => ({ i, len: t.length, preview: t.substring(0, 80) })),
      })
      return split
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
    const originalHTML = extractOriginalHTML(element)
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
  const sendButton = getSendButton()

  if (!sendButton) {
    setTimeout(hookSendButton, 1000)
    return
  }

  console.log("[AI Chat Translator] Send button hooked")

  document.addEventListener("click", async (e: Event) => {
    if (isSendingByExtension) return

    const target = e.target as HTMLElement
    const btn = getSendButton()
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

  const userBubbles = document.querySelectorAll("[data-user-message-bubble]")
  for (const bubble of userBubbles) {
    await handleUserMessageTranslation(bubble)
  }
}

let unobserveResponses: (() => void) | null = null
let systemThemeMediaQuery: MediaQueryList | null = null
let systemThemeHandler: ((e: MediaQueryListEvent) => void) | null = null
let themeObserver: MutationObserver | null = null
let currentThemeMode: ThemeMode = "system"

function getSystemTheme(): "light" | "dark" {
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
}

function getThemeElement(): Element | null {
  if (adapter?.name === "gemini") return document.body
  return document.documentElement
}

function getCurrentTheme(): "light" | "dark" | null {
  const el = getThemeElement()
  if (!el) return null

  if (adapter?.name === "chatgpt") {
    return el.classList.contains("dark") ? "dark" : "light"
  } else if (adapter?.name === "gemini") {
    return el.classList.contains("dark-theme") ? "dark" : "light"
  } else if (adapter?.name === "claude") {
    return document.documentElement.getAttribute("data-mode") === "dark" ? "dark" : "light"
  }
  return null
}

function applyTheme(themeMode: ThemeMode): void {
  if (!adapter?.setTheme) return

  currentThemeMode = themeMode

  // Remove previous system theme listener
  if (systemThemeMediaQuery && systemThemeHandler) {
    systemThemeMediaQuery.removeEventListener("change", systemThemeHandler)
    systemThemeMediaQuery = null
    systemThemeHandler = null
  }

  // Remove previous observer
  if (themeObserver) {
    themeObserver.disconnect()
    themeObserver = null
  }

  const theme = themeMode === "system" ? getSystemTheme() : themeMode
  console.log("[AI Chat Translator] Applying theme:", theme)
  adapter.setTheme(theme)

  // Apply lf-dark class for CSS variables
  document.documentElement.classList.toggle("lf-dark", theme === "dark")

  // Listen for system theme changes if mode is "system"
  if (themeMode === "system") {
    systemThemeMediaQuery = window.matchMedia("(prefers-color-scheme: dark)")
    systemThemeHandler = (e: MediaQueryListEvent) => {
      console.log("[AI Chat Translator] System theme changed:", e.matches ? "dark" : "light")
      adapter?.setTheme?.(e.matches ? "dark" : "light")
    }
    systemThemeMediaQuery.addEventListener("change", systemThemeHandler)
  }

  // Watch for theme being overridden by the site
  startThemeObserver()
}

function startThemeObserver(): void {
  if (themeObserver) {
    themeObserver.disconnect()
  }

  const target = getThemeElement()
  if (!target) return

  themeObserver = new MutationObserver(() => {
    if (currentThemeMode === "off") return

    const currentTheme = getCurrentTheme()
    const expectedTheme = currentThemeMode === "system" ? getSystemTheme() : currentThemeMode

    // If theme was changed by the site, re-apply our setting
    if (currentTheme && currentTheme !== expectedTheme) {
      console.log("[AI Chat Translator] Theme overridden by site, re-applying:", expectedTheme)
      adapter?.setTheme?.(expectedTheme)
      // Re-apply lf-dark class for CSS variables
      document.documentElement.classList.toggle("lf-dark", expectedTheme === "dark")
    }
  })

  // Watch for class/attribute changes
  const config: MutationObserverInit = {
    attributes: true,
    attributeFilter: adapter?.name === "claude" ? ["data-mode"] : ["class"],
  }

  themeObserver.observe(target, config)
}

async function init(): Promise<void> {
  adapter = detectAdapter()
  if (!adapter) {
    console.log("[AI Chat Translator] No matching site adapter found")
    return
  }

  const settings = await getSettings()
  const allProviders = ["edge", "google-free", "ai"]
  const primaryProvider = settings.provider
  const fallbackProviders = allProviders.filter((p) => p !== primaryProvider)
  translator = new TranslatorManager({
    providers: [primaryProvider, ...fallbackProviders],
    fallbackEnabled: settings.fallbackEnabled,
  })

  const debounceDetector = new DebounceDetector()
  if (adapter.name === "chatgpt") {
    completionDetector = new ChatGPTCompletionDetector(debounceDetector)
  } else if (adapter.name === "claude") {
    completionDetector = new ClaudeCompletionDetector(debounceDetector)
  } else if (adapter.name === "gemini") {
    completionDetector = new GeminiCompletionDetector(debounceDetector)
  } else {
    completionDetector = debounceDetector
  }

  console.log(`[AI Chat Translator] Initialized for ${adapter.name}`)

  // Apply theme
  applyTheme(settings.theme)

  // Watch for settings changes from popup
  storage.watch({
    "app-settings": (change) => {
      const oldVal = { provider: "", fallbackEnabled: true, theme: "system" as ThemeMode, ...change.oldValue }
      const newVal = { provider: "", fallbackEnabled: true, theme: "system" as ThemeMode, ...change.newValue }

      // Provider changes
      if (newVal.provider !== oldVal.provider || newVal.fallbackEnabled !== oldVal.fallbackEnabled) {
        console.log("[AI Chat Translator] Provider settings changed, re-creating translator")
        const allProviders = ["edge", "google-free", "ai"]
        const primaryProvider = newVal.provider
        const fallbackProviders = allProviders.filter((p) => p !== primaryProvider)
        translator = new TranslatorManager({
          providers: [primaryProvider, ...fallbackProviders],
          fallbackEnabled: newVal.fallbackEnabled,
        })
        console.log(`[AI Chat Translator] Translator re-created with provider: ${primaryProvider}`)
      }

      // Theme changes
      if (newVal.theme !== oldVal.theme) {
        console.log("[AI Chat Translator] Theme changed:", newVal.theme)
        applyTheme(newVal.theme)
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

  // Re-hook on SPA navigation using lightweight URL polling
  let lastUrl = location.href
  setInterval(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href
      console.log("[AI Chat Translator] SPA navigation detected, re-hooking...")
      setTimeout(startHooks, 1500)
    }
  }, 1000)
}

init()
