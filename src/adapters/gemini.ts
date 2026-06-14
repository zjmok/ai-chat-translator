import type { SiteAdapter, CompletionDetector } from "./types"
import { DebounceCompletionDetector } from "./types"
import { TRANSLATED_ATTR, MESSAGE_ID_ATTR } from "./constants"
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
          console.log("[AI Chat Translator] GeminiCompletionDetector: content stable")
          resolve()
        }, 800)
      }

      const poll = () => {
        const now = Date.now()
        if (!startTime) startTime = now

        if (now - startTime > 45000) { clear(); console.log("[AI Chat Translator] GeminiCompletionDetector: total timeout"); resolve(); return }
        if (!element.isConnected) { clear(); console.log("[AI Chat Translator] GeminiCompletionDetector: element detached"); resolve(); return }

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
    console.log("[LF gemini] setInputText done, new text:", this.getInputText().substring(0, 50))
  }

  sendMessage(): void {
    const sendButton =
      document.querySelector('[data-test-id="send-button-container"] button') ??
      document.querySelector('gem-icon-button.send-button button') ??
      document.querySelector('.send-button-container button')

    console.log("[LF gemini] sendMessage:", {
      found: !!sendButton,
      disabled: sendButton instanceof HTMLButtonElement ? sendButton.disabled : "N/A",
      ariaDisabled: sendButton?.getAttribute("aria-disabled"),
    })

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

  // No getCopyButton — clicking the copy button triggers Gemini's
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
   * assistant response is detected — by then the DOM is stable.
   */
  observeMessages(
    callback: (element: Element, role: "user" | "assistant") => void
  ): () => void {
    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (!(node instanceof Element)) continue

          // Detect user-query: buffer it, don't emit immediately
          const userMsg = node.matches?.("user-query")
            ? node
            : node.querySelector?.("user-query")

          if (userMsg && !userMsg.querySelector(".lf-translation-overlay")) {
            console.log("[LF gemini] User message buffered, waiting for response")
            this.pendingUserMessages.push(userMsg)
          }

          // Detect model-response: emit it, and also emit buffered user messages
          const modelMsg = node.matches?.("model-response")
            ? this.resolveResponseElement(node)
            : node.querySelector?.("model-response")
              ? this.resolveResponseElement(node.querySelector("model-response"))
              : null

          if (modelMsg && !this.isTranslated(modelMsg)) {
            console.log("[LF gemini] Model message detected, emitting buffered user messages + assistant")

            // Emit all buffered user messages first
            const pending = this.pendingUserMessages.splice(0)
            for (const userElement of pending) {
              if (userElement.isConnected) {
                callback(userElement, "user")
              }
            }

            // Then emit the assistant message
            callback(modelMsg, "assistant")
          }
        }
      }
    })

    const conversationContainer =
      document.querySelector(".conversation-container") ??
      document.querySelector("main") ??
      document.body

    console.log(
      "[LF gemini] Observing messages in:",
      conversationContainer.tagName,
      conversationContainer.className?.substring(0, 50)
    )

    observer.observe(conversationContainer, {
      childList: true,
      subtree: true,
    })

    return () => observer.disconnect()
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
