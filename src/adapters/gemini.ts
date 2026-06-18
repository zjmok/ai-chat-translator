import type { SiteAdapter, CompletionDetector } from "./types"
import { DebounceCompletionDetector } from "./types"
import { TRANSLATED_ATTR, MESSAGE_ID_ATTR, USER_TEXT_KEY } from "./constants"
import { insertBeforeWithReplace, insertAfterWithReplace } from "./overlay-utils"

class GeminiCompletionDetector implements CompletionDetector {
  private debounceDetector: DebounceCompletionDetector

  constructor(debounceDetector: DebounceCompletionDetector) {
    this.debounceDetector = debounceDetector
  }

  waitForCompletion(element: Element, getContent: () => string): Promise<void> {
    return new Promise((resolve) => {
      let debounceTimer: ReturnType<typeof setTimeout> | null = null
      let startTime = 0
      let lastContent = ""

      const clear = () => {
        if (debounceTimer) { clearTimeout(debounceTimer); debounceTimer = null }
      }

      const schedule = () => {
        clear()
        debounceTimer = setTimeout(() => {

          resolve()
        }, 800)
      }

      const poll = () => {
        const now = Date.now()
        if (!startTime) startTime = now

        if (now - startTime > 45000) { clear(); resolve(); return }
        if (!element.isConnected) { clear(); resolve(); return }

        // Check if response footer exists (action buttons appear when complete)
        const modelResponse = element.closest("model-response")
        const hasFooter = modelResponse?.querySelector(".response-container-footer")

        if (!hasFooter) {
          // Footer not yet rendered, response still in progress, reset debounce
          clear()
          lastContent = ""
          requestAnimationFrame(poll)
          return
        }

        const content = getContent()

        if (content !== lastContent) {
          lastContent = content
          if (!content.trim()) { requestAnimationFrame(poll); return }
          schedule()
        } else if (content.trim()) {
          requestAnimationFrame(poll)
        } else {
          requestAnimationFrame(poll)
        }
      }

      poll()
    })
  }
}

export class GeminiAdapter implements SiteAdapter {
  readonly name = "gemini"

  /** Buffered user messages waiting for response stability */
  private pendingUserMessages: Element[] = []

  /** Extract the clean message text from a user-query element, excluding
   *  Angular screen-reader labels and action-button text. */
  private getUserMessageText(element: Element): string {
    const queryTextLines = element.querySelectorAll(".query-text-line")
    if (queryTextLines.length > 0) {
      return Array.from(queryTextLines)
        .map(el => el.textContent?.trim() || "")
        .filter(t => t.length > 0)
        .join("\n")
    }
    return element.textContent?.trim() || ""
  }

  isMatch(): boolean {
    return window.location.hostname.includes("gemini.google.com")
  }

  getInputElement(): HTMLElement | null {
    const editor = document.querySelector(
      'rich-textarea .ql-editor[contenteditable="true"]'
    )
    if (editor) return editor as HTMLElement

    const fallback = document.querySelector(
      '[contenteditable="true"][data-placeholder]'
    )
    return fallback as HTMLElement | null
  }

  getInputText(): string {
    const input = this.getInputElement()
    if (!input) return ""

    const lines: string[] = []
    for (const child of input.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        const text = child.textContent || ""
        if (text) lines.push(text)
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        const el = child as HTMLElement
        const text = el.textContent || ""
        lines.push(text)
      }
    }
    return lines.join("\n")
  }

  setInputText(text: string): void {
    const input = this.getInputElement()
    if (!input) return

    if (input.isContentEditable) {
      input.focus()
      document.execCommand("selectAll", false)
      document.execCommand("insertText", false, text)
      // Dispatch input event so Quill/Angular detect the change
      input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }))
    }

  }

  sendMessage(): void {
    const sendButton =
      document.querySelector('[data-test-id="send-button-container"] button') ??
      document.querySelector('gem-icon-button.send-button button') ??
      document.querySelector('.send-button-container button')
    if (sendButton instanceof HTMLButtonElement && !sendButton.disabled) {
      sendButton.click()
    } else if (sendButton) {
      sendButton.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))
    }
  }

  getResponseElements(): Element[] {
    const messageContents = document.querySelectorAll(
      'model-response message-content'
    )
    if (messageContents.length > 0) {
      return Array.from(messageContents)
    }

    const structuredContents = document.querySelectorAll(
      'model-response structured-content-container.model-response-text'
    )
    if (structuredContents.length > 0) {
      return Array.from(structuredContents)
    }

    return Array.from(document.querySelectorAll('.markdown.markdown-main-panel'))
  }

  getResponseText(element: Element): string {
    const markdownEl = element.querySelector(".markdown.markdown-main-panel") ??
      element.querySelector(".markdown") ?? element
    return markdownEl.textContent ?? ""
  }

  // No getCopyButton �?clicking the copy button triggers Gemini's
  // "Copied to clipboard" toast. Use htmlToMarkdown fallback instead.

  isTranslated(element: Element): boolean {
    return element.hasAttribute(TRANSLATED_ATTR)
  }

  markTranslated(element: Element, id: string): void {
    element.setAttribute(TRANSLATED_ATTR, id)
  }

  getMessageId(element: Element): string {
    const existingId = element.getAttribute(MESSAGE_ID_ATTR)
    if (existingId) return existingId

    const elId = element.id
    if (elId && elId.startsWith("message-content-id-")) {
      const msgId = elId.replace("message-content-id-", "")
      element.setAttribute(MESSAGE_ID_ATTR, msgId)
      return msgId
    }

    const markdownEl = element.querySelector(".markdown")
    if (markdownEl?.id) {
      const mdId = markdownEl.id.replace("model-response-message-content", "")
      if (mdId) {
        element.setAttribute(MESSAGE_ID_ATTR, mdId)
        return mdId
      }
    }

    const content = this.getResponseText(element)
    const id = `gemini-${content.length}-${content.substring(0, 50).replace(/\s/g, "_")}`
    element.setAttribute(MESSAGE_ID_ATTR, id)
    return id
  }

  /**
   * Observe messages with delayed user overlay insertion.
   *
   * Gemini's Angular re-renders DOM when model-response appears,
   * destroying any overlay inserted in user-query.
   * Solution: buffer user messages and only emit them when the
   * assistant response is detected �?by then the DOM is stable.
   */
  observeMessages(
    callback: (element: Element, role: "user" | "assistant") => void
  ): () => void {
    const cleanups: (() => void)[] = []

    // Helper: reprocess user-query elements that lost their overlays due to
    // Angular re-rendering in-place (paginator click, response regeneration).
    const reprocessUserMessages = (): void => {
      const userQueries = document.querySelectorAll("user-query")
      for (const userQuery of userQueries) {
        if (!userQuery.querySelector(".lf-translation-overlay")) {
          // Store clean message text so content.ts can find original via cache
          const cleanText = this.getUserMessageText(userQuery)
          if (cleanText) {
            (userQuery as HTMLElement).dataset[USER_TEXT_KEY] = cleanText
          }
          callback(userQuery, "user")
        }
      }
    }

    // Main observer: detect new model-response / user-query nodes
    const mainObserver = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (!(node instanceof Element)) continue

          // Detect user-query: buffer it, don't emit immediately
          const userMsg = node.matches?.("user-query")
            ? node
            : node.querySelector?.("user-query")

          if (userMsg && !userMsg.querySelector(".lf-translation-overlay")) {

            this.pendingUserMessages.push(userMsg)
          }

          // Detect model-response: emit it, and also emit buffered user messages
          const modelMsg = node.matches?.("model-response")
            ? this.resolveResponseElement(node)
            : node.querySelector?.("model-response")
              ? this.resolveResponseElement(node.querySelector("model-response"))
              : null

          if (modelMsg && !this.isTranslated(modelMsg)) {

            // Emit all buffered user messages first
            const pending = this.pendingUserMessages.splice(0)
            for (const userElement of pending) {
              if (userElement.isConnected) {
                callback(userElement, "user")
              }
            }

            // Then emit the assistant message
            callback(modelMsg, "assistant")

            // Catch user-query elements that were re-rendered in-place
            // (not added as new nodes) and lost their overlays.
            reprocessUserMessages()
          }
        }
      }
    })

    const conversationContainer =
      document.querySelector(".conversation-container") ??
      document.querySelector("main") ??
      document.body

    mainObserver.observe(conversationContainer, {
      childList: true,
      subtree: true,
    })
    cleanups.push(() => mainObserver.disconnect())

    // Watch paginator clicks for multi-page response switching
    const handleClick = (e: Event) => {
      const target = e.target as Element
      const paginatorBtn = target.closest("mat-paginator button")
      if (!paginatorBtn) return

      const modelResponse = paginatorBtn.closest("model-response")
      if (!modelResponse) return

      const messageContent = modelResponse.querySelector("message-content")
      if (!messageContent) return

      // Wait for Angular to finish updating the DOM after paginator click,
      // then remove old overlay and re-translate.
      // Use MutationObserver + debounce to detect when DOM is stable.
      const markdownEl = messageContent.querySelector(".markdown.markdown-main-panel") ?? messageContent
      let debounceTimer: ReturnType<typeof setTimeout> | null = null
      const waitObserver = new MutationObserver(() => {
        if (debounceTimer) clearTimeout(debounceTimer)
        debounceTimer = setTimeout(() => {
          waitObserver.disconnect()
          debounceTimer = null

          // Remove old overlay
          const overlay = modelResponse.querySelector(".lf-translation-overlay")
          if (overlay) overlay.remove()

          // Clear translation mark
          messageContent.removeAttribute(TRANSLATED_ATTR)

          // Re-translate assistant
          callback(messageContent, "assistant")

          // Re-process user messages that were re-rendered in-place
          reprocessUserMessages()
        }, 400)
      })

      waitObserver.observe(markdownEl, {
        childList: true,
        subtree: true,
        characterData: true,
      })

      // Safety timeout: force re-translate after 3s even if DOM didn't settle
      setTimeout(() => {
        waitObserver.disconnect()
        if (debounceTimer) { clearTimeout(debounceTimer); debounceTimer = null }

        // Only proceed if not already re-translated
        if (!messageContent.hasAttribute(TRANSLATED_ATTR)) {
          const overlay = modelResponse.querySelector(".lf-translation-overlay")
          if (overlay) overlay.remove()
          messageContent.removeAttribute(TRANSLATED_ATTR)
          callback(messageContent, "assistant")

          // Re-process user messages that were re-rendered in-place
          reprocessUserMessages()
        }
      }, 3000)
    }

    conversationContainer.addEventListener("click", handleClick)
    cleanups.push(() => conversationContainer.removeEventListener("click", handleClick))

    return () => {
      for (const cleanup of cleanups) {
        cleanup()
      }
    }
  }

  private resolveResponseElement(node: Element): Element {
    const messageContent = node.querySelector("message-content")
    return messageContent ?? node
  }

  /**
   * Insert translation overlay above the action buttons.
   *
   * - assistant: insert BEFORE .response-container-footer (copy/regenerate buttons)
   * - user: insert BEFORE .luminous-actions-container (copy/edit buttons)
   */
  insertOverlay(element: Element, overlay: HTMLElement, role: "user" | "assistant"): void {
    if (role === "assistant") {
      const modelResponse = element.closest("model-response")
      const footer = modelResponse?.querySelector(".response-container-footer")
      if (footer) {
        insertBeforeWithReplace(footer, overlay)
        return
      }
      if (modelResponse) {
        insertAfterWithReplace(modelResponse, overlay)
        return
      }
    } else if (role === "user") {
      const userQuery = element.closest("user-query") ?? element
      const actions = userQuery.querySelector(".luminous-actions-container")
      if (actions) {
        insertBeforeWithReplace(actions, overlay)
        return
      }
      insertAfterWithReplace(userQuery, overlay)
      return
    }

    insertAfterWithReplace(element, overlay)
  }

  getTheme(): "light" | "dark" {
    return document.body.classList.contains("dark-theme") ? "dark" : "light"
  }

  setTheme(theme: "light" | "dark"): void {
    document.body.classList.remove("light-theme", "dark-theme")
    document.body.classList.add(`${theme}-theme`)
  }

  createCompletionDetector(): CompletionDetector {
    return new GeminiCompletionDetector(new DebounceCompletionDetector())
  }

  getSendButton(): Element | null {
    return document.querySelector('[data-test-id="send-button-container"] button') ??
      document.querySelector('gem-icon-button.send-button button') ??
      document.querySelector('.send-button-container button')
  }

  getResponseHTML(element: Element): string {
    const markdownEl = element.querySelector(".markdown.markdown-main-panel") ??
      element.querySelector(".markdown") ?? element
    return markdownEl.innerHTML ?? ""
  }

  getUserMessageElements(): Element[] {
    return Array.from(document.querySelectorAll("user-query"))
  }

  observeTheme(callback: (theme: "light" | "dark") => void): () => void {
    const observer = new MutationObserver(() => {
      const theme = document.body.classList.contains("dark-theme") ? "dark" : "light"
      callback(theme)
    })
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ["class"],
    })
    return () => observer.disconnect()
  }
}
