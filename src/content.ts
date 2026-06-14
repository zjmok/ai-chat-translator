import type { SiteAdapter } from "./adapters/types"
import { ChatGPTAdapter } from "./adapters/chatgpt"
import { TranslatorManager } from "./providers/manager"
import { DebounceDetector, ChatGPTCompletionDetector } from "./utils/completion"
import { protectText, restoreText, normalizeMarkdown, denormalizeMarkdown, chunkText } from "./utils"
import { getCachedTranslation, setCachedTranslation } from "./storage/cache"
import { getSettings } from "./storage/settings"
import { createTranslationOverlay, insertTranslationOverlay, htmlToMarkdown } from "./utils/overlay"
import type { Language } from "./providers/types"
import { normalizeLanguage } from "./providers/types"
import type { CompletionDetector } from "./utils/completion"
import "./utils/overlay.css"

let adapter: SiteAdapter | null = null
let translator: TranslatorManager | null = null
let completionDetector: CompletionDetector | null = null
let isTranslatingInput = false
let isSendingByExtension = false
let lastUserOriginalText: string = ""

/**
 * Create and show a confirmation modal for semi-auto mode
 * Returns the edited text if confirmed, or null if cancelled
 */
function showTranslationConfirmModal(
  originalText: string,
  translatedText: string,
  sourceLang: string,
  targetLang: string
): Promise<{ text: string; action: "send" | "edit" } | null> {
  return new Promise((resolve) => {
    const overlay = document.createElement("div")
    overlay.className = "lf-confirm-modal-overlay"

    const modal = document.createElement("div")
    modal.className = "lf-confirm-modal"

    const langLabel = `${sourceLang.toUpperCase()} → ${targetLang.toUpperCase()}`

    modal.innerHTML = `
      <div class="lf-confirm-header">
        <span class="lf-confirm-title">🌐 ${langLabel}</span>
      </div>
      <div class="lf-confirm-body">
        <div class="lf-confirm-label">原文</div>
        <div class="lf-confirm-text">${originalText}</div>
        <div class="lf-confirm-label-row">
          <span class="lf-confirm-label">翻译</span>
          <button class="lf-btn-reset">重置</button>
        </div>
        <textarea class="lf-confirm-textarea" rows="4">${translatedText}</textarea>
      </div>
      <div class="lf-confirm-footer">
        <button class="lf-btn lf-btn-send">发送</button>
        <button class="lf-btn lf-btn-cancel">取消</button>
      </div>
    `

    overlay.appendChild(modal)
    document.body.appendChild(overlay)

    const textarea = modal.querySelector(".lf-confirm-textarea") as HTMLTextAreaElement
    const resetBtn = modal.querySelector(".lf-btn-reset")!
    const sendBtn = modal.querySelector(".lf-btn-send")!
    const cancelBtn = modal.querySelector(".lf-btn-cancel")!

    const cleanup = (result: { text: string; action: "send" | "edit" } | null) => {
      overlay.remove()
      resolve(result)
    }

    resetBtn.addEventListener("click", () => {
      textarea.value = translatedText
      textarea.focus()
    })

    sendBtn.addEventListener("click", () => {
      cleanup({ text: textarea.value, action: "send" })
    })

    cancelBtn.addEventListener("click", () => cleanup(null))
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) cleanup(null)
    })

    textarea.focus()
    textarea.select()
  })
}

function detectAdapter(): SiteAdapter | null {
  const adapters: SiteAdapter[] = [new ChatGPTAdapter()]
  for (const a of adapters) {
    if (a.isMatch()) return a
  }
  return null
}

async function translateText(text: string, source: Language, target: Language): Promise<string> {
  if (!translator) throw new Error("Translator not initialized")

  const { protectedText, segments } = protectText(text)

  const cached = await getCachedTranslation(protectedText, source, target, translator.getAvailableProviders()[0])
  if (cached) {
    return restoreText(cached.translatedText, segments)
  }

  const chunks = chunkText(protectedText)
  const translatedChunks: string[] = []

  for (const chunk of chunks) {
    const result = await translator.translate({
      text: chunk,
      sourceLanguage: source,
      targetLanguage: target,
    })

    await setCachedTranslation({
      originalText: chunk,
      translatedText: result.translatedText,
      sourceLanguage: result.sourceLanguage,
      targetLanguage: result.targetLanguage,
      provider: result.provider,
    })

    translatedChunks.push(result.translatedText)
  }

  const translatedProtected = translatedChunks.join("\n\n")
  return restoreText(translatedProtected, segments)
}

async function handleInputTranslation(inputText: string): Promise<void> {
  if (!adapter || isTranslatingInput) {
    console.log("[Lingua Flow] handleInputTranslation skipped:", { adapter: !!adapter, isTranslatingInput })
    return
  }

  if (!inputText.trim()) {
    console.log("[Lingua Flow] Input text is empty, sending original")
    adapter.sendMessage()
    return
  }

  const settings = await getSettings()
  console.log("[Lingua Flow] Translating:", { native: settings.nativeLanguage, site: settings.siteLanguage, mode: settings.translationMode, text: inputText.substring(0, 50) })

  isTranslatingInput = true
  try {
    // Save original text before translation
    lastUserOriginalText = inputText

    // Input: auto-detect source → site language
    const translated = await translateText(inputText, "auto", settings.siteLanguage)
    console.log("[Lingua Flow] Translated:", translated.substring(0, 100))

    // Semi-auto mode: show confirmation modal
    if (settings.translationMode === "semi-auto") {
      const result = await showTranslationConfirmModal(
        inputText,
        translated,
        settings.nativeLanguage,
        settings.siteLanguage
      )
      if (result === null) {
        // User cancelled
        isTranslatingInput = false
        return
      }
      // Use edited or original translated text
      adapter.setInputText(result.text)
    } else {
      // Auto mode: use translated text directly
      adapter.setInputText(translated)
    }

    await new Promise(resolve => setTimeout(resolve, 100))
    isSendingByExtension = true
    adapter.sendMessage()
    isSendingByExtension = false
  } catch (error) {
    console.error("[Lingua Flow] Input translation failed:", error)
    isSendingByExtension = true
    adapter.sendMessage()
    isSendingByExtension = false
  } finally {
    isTranslatingInput = false
  }
}

async function handleOutputTranslation(element: Element): Promise<void> {
  if (!adapter) return

  const settings = await getSettings()
  if (settings.translationMode === "off") return
  if (adapter.isTranslated(element)) {
    console.log("[Lingua Flow] Output already translated, skipping")
    return
  }

  const messageId = adapter.getMessageId(element)

  // Wait for content to appear (message may be an empty placeholder initially)
  let responseText = adapter.getResponseText(element)
  if (!responseText.trim()) {
    console.log("[Lingua Flow] Empty message, waiting for content...")
    await new Promise<void>((resolve) => {
      const checkContent = () => {
        const text = adapter!.getResponseText(element)
        if (text.trim()) {
          resolve()
        } else {
          setTimeout(checkContent, 500)
        }
      }
      setTimeout(resolve, 30000)
      checkContent()
    })
    responseText = adapter.getResponseText(element)
  }

  console.log("[Lingua Flow] handleOutputTranslation:", { messageId, textLen: responseText.length, text: responseText.substring(0, 50) })
  if (!responseText.trim()) return

  console.log("[Lingua Flow] Waiting for completion...")
  if (completionDetector) {
    await completionDetector.waitForCompletion(
      element,
      () => adapter!.getResponseText(element)
    )
  }

  const finalText = adapter.getResponseText(element)
  console.log("[Lingua Flow] Final text after completion:", finalText.substring(0, 80))
  if (!finalText.trim()) return

  try {
    // === STEP 1: Get original HTML and convert to Markdown ===
    const markdownContent = element.querySelector(".markdown")
    const originalHTML = markdownContent?.innerHTML ?? ""
    const markdownForTranslation = originalHTML ? htmlToMarkdown(originalHTML) : finalText
    console.log("[Lingua Flow] STEP1 originalHTML length:", originalHTML.length, "first 200:", JSON.stringify(originalHTML.substring(0, 200)))
    console.log("[Lingua Flow] STEP1 markdown:", JSON.stringify(markdownForTranslation.substring(0, 200)))

    // === STEP 1.5: Normalize Markdown syntax to prevent translation from stripping spaces ===
    const normalizedMarkdown = normalizeMarkdown(markdownForTranslation)
    console.log("[Lingua Flow] STEP1.5 normalized:", JSON.stringify(normalizedMarkdown.substring(0, 200)))

    // === STEP 2: Protect code blocks, math, etc. ===
    const { protectedText, segments } = protectText(normalizedMarkdown)
    console.log("[Lingua Flow] STEP2 protectedText:", JSON.stringify(protectedText.substring(0, 200)))
    console.log("[Lingua Flow] STEP2 segments count:", segments.length, segments.map(s => s.type))

    // === STEP 3: Translate ===
    const result = await translator.translate({
      text: protectedText,
      sourceLanguage: "auto",
      targetLanguage: settings.nativeLanguage,
    })
    console.log("[Lingua Flow] STEP3 raw translated:", JSON.stringify(result.translatedText.substring(0, 200)))
    console.log("[Lingua Flow] STEP3 detected source:", result.sourceLanguage)

    // Skip if the response is already in the user's native language
    const detectedLang = normalizeLanguage(result.sourceLanguage)
    if (detectedLang === settings.nativeLanguage) {
      console.log("[Lingua Flow] Response already in native language, skipping translation")
      adapter.markTranslated(element, messageId)
      return
    }

    // === STEP 4: Restore protected segments and denormalize Markdown ===
    const restoredText = restoreText(result.translatedText, segments)
    const translated = denormalizeMarkdown(restoredText)
    console.log("[Lingua Flow] STEP4 restored translated:", JSON.stringify(translated.substring(0, 200)))

    // === STEP 5: Create overlay (translatedText is Markdown, will be rendered to HTML) ===
    const overlay = createTranslationOverlay({
      sourceLanguage: result.sourceLanguage,
      targetLanguage: settings.nativeLanguage,
      translatedText: translated,
      originalHTML,
    })
    console.log("[Lingua Flow] STEP5 overlay created, children:", overlay.children.length, "innerHTML length:", overlay.innerHTML.length)

    // === STEP 6: Insert overlay ===
    insertTranslationOverlay(element, overlay)
    console.log("[Lingua Flow] STEP6 overlay inserted after element")
    adapter.markTranslated(element, messageId)
  } catch (error) {
    console.error("[Lingua Flow] Output translation failed:", error)
    const markdownContent = element.querySelector(".markdown")
    const originalHTML = markdownContent?.innerHTML ?? ""
    const overlay = createTranslationOverlay({
      sourceLanguage: settings.siteLanguage,
      targetLanguage: settings.nativeLanguage,
      translatedText: "",
      originalHTML,
      failed: true,
    })
    insertTranslationOverlay(element, overlay)
    adapter.markTranslated(element, messageId)
  }
}

function hookInputEvents(): void {
  if (!adapter) return

  const inputElement = adapter.getInputElement()
  if (!inputElement) {
    console.log("[Lingua Flow] Input element not found, retrying in 1s...")
    setTimeout(hookInputEvents, 1000)
    return
  }

  console.log("[Lingua Flow] Input element found:", inputElement.tagName, inputElement.id)

  // Intercept at document level (capture phase) to beat React's delegated listeners.
  document.addEventListener("keydown", async (e: Event) => {
    const ke = e as KeyboardEvent
    if (ke.key !== "Enter" || ke.shiftKey || ke.isComposing) return

    const target = ke.target as HTMLElement
    const input = adapter!.getInputElement()
    if (!input || (target !== input && !input.contains(target))) return

    const inputText = adapter!.getInputText()
    console.log("[Lingua Flow] Enter intercepted, input:", JSON.stringify(inputText.substring(0, 100)))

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
  const sendButton = document.querySelector('[data-testid="send-button"]') ??
    document.querySelector('button[aria-label="Send prompt"]')

  if (!sendButton) {
    setTimeout(hookSendButton, 1000)
    return
  }

  console.log("[Lingua Flow] Send button hooked")

  document.addEventListener("click", async (e: Event) => {
    if (isSendingByExtension) return

    const target = e.target as HTMLElement
    const btn = document.querySelector('[data-testid="send-button"]') ??
      document.querySelector('button[aria-label="Send prompt"]')
    if (!btn || (target !== btn && !btn.contains(target))) return

    const inputText = adapter!.getInputText()
    console.log("[Lingua Flow] Send button click intercepted, input:", JSON.stringify(inputText.substring(0, 100)))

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

  // Use the saved original text before translation
  const originalText = lastUserOriginalText
  if (!originalText || originalText.length < 2) return

  console.log("[Lingua Flow] handleUserMessageTranslation:", originalText.substring(0, 50))

  try {
    // Display the original text (before translation) in the overlay
    const overlay = createTranslationOverlay({
      sourceLanguage: "auto",
      targetLanguage: settings.siteLanguage,
      translatedText: originalText,
      align: "right",
    })

    element.after(overlay)

    // Clear after use
    lastUserOriginalText = ""
  } catch (error) {
    console.error("[Lingua Flow] User message translation failed:", error)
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

  const elements = adapter.getResponseElements()
  for (const element of elements) {
    if (!adapter.isTranslated(element)) {
      await handleOutputTranslation(element)
    }
  }
}

let unobserveResponses: (() => void) | null = null

async function init(): Promise<void> {
  adapter = detectAdapter()
  if (!adapter) {
    console.log("[Lingua Flow] No matching site adapter found")
    return
  }

  const settings = await getSettings()
  translator = new TranslatorManager({
    providers: [settings.provider],
    fallbackEnabled: settings.fallbackEnabled,
  })

  const debounceDetector = new DebounceDetector()
  if (adapter.name === "chatgpt") {
    completionDetector = new ChatGPTCompletionDetector(debounceDetector)
  } else {
    completionDetector = debounceDetector
  }

  console.log(`[Lingua Flow] Initialized for ${adapter.name}`)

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
      console.log("[Lingua Flow] SPA navigation detected, re-hooking...")
      setTimeout(startHooks, 1500)
    }
  }, 1000)
}

init()
