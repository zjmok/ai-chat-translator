import type { SiteAdapter, CompletionDetector } from "./types"
import { DebounceCompletionDetector } from "./types"
import { TRANSLATED_ATTR, MESSAGE_ID_ATTR } from "./constants"

class ChatGPTCompletionDetector implements CompletionDetector {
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
          console.log("[AI Chat Translator] ChatGPTCompletionDetector: content stable")
          resolve()
        }, 800)
      }

      const poll = () => {
        const now = Date.now()
        if (!startTime) startTime = now

        if (now - startTime > 45000) { clear(); console.log("[AI Chat Translator] ChatGPTCompletionDetector: total timeout"); resolve(); return }
        if (!element.isConnected) { clear(); console.log("[AI Chat Translator] ChatGPTCompletionDetector: element detached"); resolve(); return }

        const content = getContent()

        if (content !== lastContent) {
          lastContent = content
          if (!content.trim()) { requestAnimationFrame(poll); return }
          const stopButton = document.querySelector('[data-testid="stop-button"]')
          if (stopButton) {
            requestAnimationFrame(poll)
            return
          }
          console.log("[AI Chat Translator] ChatGPTCompletionDetector: stop button gone, scheduling debounce")
          schedule()
        }

        requestAnimationFrame(poll)
      }

      poll()
    })
  }
}

export class ChatGPTAdapter implements SiteAdapter {
  readonly name = "chatgpt"

  isMatch(): boolean {
    return window.location.hostname.includes("chatgpt.com") ||
      window.location.hostname.includes("chat.openai.com")
  }

  getInputElement(): HTMLElement | null {
    // ChatGPT uses textarea with id="prompt-textarea" (newer versions)
    // or contenteditable div (older versions)
    const textarea = document.querySelector("#prompt-textarea")
    if (textarea) return textarea as HTMLElement
    return document.querySelector('[contenteditable="true"][data-placeholder]')
  }

  getInputText(): string {
    const input = this.getInputElement()
    if (!input) return ""
    if (input instanceof HTMLTextAreaElement || input instanceof HTMLInputElement) {
      return (input.value ?? "")
    }
    // For contenteditable divs: walk DOM children directly.
    // Each <div>/<p> child = one line, joined by \n.
    // This preserves the user's exact input without innerText's extra blank lines
    // or textContent's missing newlines.
    const lines: string[] = []
    for (const child of input.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        const text = child.textContent || ""
        if (text) lines.push(text)
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        lines.push((child as HTMLElement).textContent || "")
      }
    }
    return lines.join("\n")
  }

  setInputText(text: string): void {
    const input = this.getInputElement()
    if (!input) return

    if (input instanceof HTMLTextAreaElement || input instanceof HTMLInputElement) {
      const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
        window.HTMLTextAreaElement.prototype, "value"
      )?.set ?? Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype, "value"
      )?.set
      nativeInputValueSetter?.call(input, text)
      input.dispatchEvent(new Event("input", { bubbles: true }))
      input.dispatchEvent(new Event("change", { bubbles: true }))
    } else if (input.isContentEditable) {
      // Focus and use execCommand - ProseMirror recognizes execCommand operations
      input.focus()
      document.execCommand("selectAll", false)
      document.execCommand("insertText", false, text)
    }
    console.log("[AI Chat Translator] setInputText done, new text:", this.getInputText().substring(0, 50))
  }

  sendMessage(): void {
    const sendButton = document.querySelector('[data-testid="send-button"]') ??
      document.querySelector('button[aria-label="Send prompt"]')

    console.log("[AI Chat Translator] sendMessage:", {
      found: !!sendButton,
      disabled: sendButton instanceof HTMLButtonElement ? sendButton.disabled : 'N/A',
      ariaDisabled: sendButton?.getAttribute("aria-disabled"),
    })

    if (sendButton instanceof HTMLButtonElement && !sendButton.disabled) {
      sendButton.click()
    } else if (sendButton) {
      // Button might be disabled because ProseMirror state not updated
      // Try dispatching click event directly
      console.log("[AI Chat Translator] Send button disabled, trying dispatchEvent")
      sendButton.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))
    }
  }

  getResponseElements(): Element[] {
    // ChatGPT response messages are in [data-message-author-role="assistant"]
    return Array.from(document.querySelectorAll('[data-message-author-role="assistant"]'))
  }

  getResponseText(element: Element): string {
    // Get the markdown content from the response
    const content = element.querySelector(".markdown") ?? element
    return content.textContent ?? ""
  }

  getCopyButton(element: Element): Element | null {
    return element.querySelector('button[data-testid="copy-turn-action-button"]') ??
      element.querySelector('button[aria-label*="Copy"]') ??
      element.querySelector('button[aria-label*="copy"]')
  }

  isTranslated(element: Element): boolean {
    return element.hasAttribute(TRANSLATED_ATTR)
  }

  markTranslated(element: Element, id: string): void {
    element.setAttribute(TRANSLATED_ATTR, id)
  }

  getMessageId(element: Element): string {
    // Use existing id or generate from content hash
    const existingId = element.getAttribute(MESSAGE_ID_ATTR)
    if (existingId) return existingId

    // Try to get ChatGPT's internal message id
    const messageId = element.getAttribute("data-message-id") ??
      element.closest("[data-message-id]")?.getAttribute("data-message-id")

    if (messageId) {
      element.setAttribute(MESSAGE_ID_ATTR, messageId)
      return messageId
    }

    // Fallback: hash of content
    const content = this.getResponseText(element)
    const id = `msg-${content.length}-${content.substring(0, 50).replace(/\s/g, "_")}`
    element.setAttribute(MESSAGE_ID_ATTR, id)
    return id
  }

  observeMessages(callback: (element: Element, role: "user" | "assistant") => void): () => void {
    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (node instanceof Element) {
            // Check if this is a new assistant message
            const assistantMsg = node.matches?.('[data-message-author-role="assistant"]')
              ? node
              : node.querySelector?.('[data-message-author-role="assistant"]')

            if (assistantMsg) {
              console.log("[AI Chat Translator] New assistant message detected, isTranslated:", this.isTranslated(assistantMsg))
              if (!this.isTranslated(assistantMsg)) {
                callback(assistantMsg, "assistant")
              }
            }

            // Check if this is a new user message
            const userMsg = node.matches?.('[data-message-author-role="user"]')
              ? node
              : node.querySelector?.('[data-message-author-role="user"]')

            if (userMsg && !userMsg.querySelector(".lf-translation-overlay")) {
              console.log("[AI Chat Translator] New user message detected")
              callback(userMsg, "user")
            }
          }
        }
      }
    })

    // Try to observe only the conversation container, fallback to body
    const conversationContainer = document.querySelector('[class*="react-scroll-to-bottom"]') ??
      document.querySelector('main') ??
      document.body

    console.log("[AI Chat Translator] Observing messages in:", conversationContainer.tagName, conversationContainer.className?.substring(0, 50))

    observer.observe(conversationContainer, {
      childList: true,
      subtree: true,
    })

    return () => observer.disconnect()
  }

  getTheme(): "light" | "dark" {
    return document.documentElement.classList.contains("dark") ? "dark" : "light"
  }

  setTheme(theme: "light" | "dark"): void {
    document.documentElement.classList.remove("light", "dark")
    document.documentElement.classList.add(theme)
  }

  createCompletionDetector(): CompletionDetector {
    return new ChatGPTCompletionDetector(new DebounceCompletionDetector())
  }

  getSendButton(): Element | null {
    return document.querySelector('[data-testid="send-button"]') ??
      document.querySelector('button[aria-label="Send prompt"]')
  }

  getResponseHTML(element: Element): string {
    const content = element.querySelector(".markdown") ?? element
    return content.innerHTML ?? ""
  }

  getUserMessageElements(): Element[] {
    return Array.from(document.querySelectorAll('[data-message-author-role="user"]'))
  }

  observeTheme(callback: (theme: "light" | "dark") => void): () => void {
    const observer = new MutationObserver(() => {
      const theme = document.documentElement.classList.contains("dark") ? "dark" : "light"
      callback(theme)
    })
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    })
    return () => observer.disconnect()
  }
}
