import type { SiteAdapter } from "./types"

const TRANSLATED_ATTR = "data-lf-translated"
const MESSAGE_ID_ATTR = "data-lf-msg-id"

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
      document.querySelector('button.send-button') ??
      document.querySelector('[data-test-id="send-button-container"] button') ??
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

  // No getResponseMarkdown — clicking the copy button triggers Gemini's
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
        this.insertBeforeWithReplace(footer, overlay)
        return
      }
      if (modelResponse) {
        this.insertAfterWithReplace(modelResponse, overlay)
        return
      }
    } else if (role === "user") {
      const userQuery = element.closest("user-query") ?? element
      const actions = userQuery.querySelector(".luminous-actions-container")
      if (actions) {
        this.insertBeforeWithReplace(actions, overlay)
        return
      }
      this.insertAfterWithReplace(userQuery, overlay)
      return
    }

    this.insertAfterWithReplace(element, overlay)
  }

  private insertBeforeWithReplace(target: Element, overlay: HTMLElement): void {
    const prev = target.previousElementSibling
    if (prev?.classList.contains("lf-translation-overlay")) {
      prev.replaceWith(overlay)
    } else {
      target.before(overlay)
    }
  }

  private insertAfterWithReplace(target: Element, overlay: HTMLElement): void {
    const next = target.nextElementSibling
    if (next?.classList.contains("lf-translation-overlay")) {
      next.replaceWith(overlay)
    } else {
      target.after(overlay)
    }
  }

  getTheme(): "light" | "dark" {
    return document.body.classList.contains("dark-theme") ? "dark" : "light"
  }

  setTheme(theme: "light" | "dark"): void {
    document.body.classList.remove("light-theme", "dark-theme")
    document.body.classList.add(`${theme}-theme`)
  }
}
