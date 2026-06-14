import type { SiteAdapter, CompletionDetector } from "./types"
import { DebounceCompletionDetector } from "./types"
import { TRANSLATED_ATTR, MESSAGE_ID_ATTR } from "./constants"
import { insertBeforeWithReplace, insertAfterWithReplace } from "./overlay-utils"

class ClaudeCompletionDetector implements CompletionDetector {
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
          console.log("[AI Chat Translator] ClaudeCompletionDetector: content stable")
          resolve()
        }, 800)
      }

      const poll = () => {
        const now = Date.now()
        if (!startTime) startTime = now

        if (now - startTime > 45000) { clear(); console.log("[AI Chat Translator] ClaudeCompletionDetector: total timeout"); resolve(); return }
        if (!element.isConnected) { clear(); console.log("[AI Chat Translator] ClaudeCompletionDetector: element detached"); resolve(); return }

        // Check if send button is disabled (still generating)
        const sendBtn = document.querySelector('button[aria-label="Send message"]')
        if (sendBtn && (sendBtn.disabled || sendBtn.getAttribute("aria-disabled") === "true")) {
          // Still generating, reset debounce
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

export class ClaudeAdapter implements SiteAdapter {
  readonly name = "claude"

  isMatch(): boolean {
    return window.location.hostname.includes("claude.ai")
  }

  // ─── Input ───────────────────────────────────────────────

  getInputElement(): HTMLElement | null {
    // TipTap ProseMirror editor
    const editor = document.querySelector(
      'div[contenteditable="true"][data-testid="chat-input"]'
    )
    return editor as HTMLElement | null
  }

  getInputText(): string {
    const input = this.getInputElement()
    if (!input) return ""

    const lines: string[] = []
    for (const child of input.children) {
      const text = child.textContent || ""
      if (text) lines.push(text)
    }
    // If no children, try textContent directly
    if (lines.length === 0) return input.textContent || ""
    return lines.join("\n")
  }

  setInputText(text: string): void {
    const input = this.getInputElement()
    if (!input) return

    if (input.isContentEditable) {
      input.focus()
      document.execCommand("selectAll", false)
      document.execCommand("insertText", false, text)
      // Dispatch input event so TipTap/ProseMirror + React detect the change
      // and enable the send button
      input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }))
    }
  }

  sendMessage(): void {
    const sendBtn = document.querySelector('button[aria-label="Send message"]')
    if (!sendBtn) return

    if (sendBtn instanceof HTMLButtonElement && !sendBtn.disabled) {
      sendBtn.click()
    } else {
      // Button may be disabled because React state hasn't synced yet
      sendBtn.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))
    }
  }

  // ─── Response ────────────────────────────────────────────

  getResponseElements(): Element[] {
    // Each assistant turn is wrapped in a div[data-is-streaming]
    const turns = document.querySelectorAll('div[data-is-streaming]')
    if (turns.length > 0) return Array.from(turns)

    // Fallback: .font-claude-response containers
    return Array.from(document.querySelectorAll(".font-claude-response"))
  }

  getResponseText(element: Element): string {
    // Get only content paragraphs, exclude tool use titles
    const paragraphs = element.querySelectorAll(".font-claude-response-body")
    if (paragraphs.length > 0) {
      return Array.from(paragraphs).map(p => p.textContent ?? "").join("\n\n")
    }
    // Fallback: get all text from response container
    const responseEl = element.querySelector(".font-claude-response") ?? element
    return responseEl.textContent ?? ""
  }

  getCopyButton(element: Element): Element | null {
    // DOM: div.group > div.contents > div[data-is-streaming]
    //      div.group > div[role="group"][aria-label="Message actions"] > copy button
    // Start from the data-is-streaming element and walk up to find the actions
    const streamingEl = element.closest("[data-is-streaming]") ?? element
    // Walk up to find the sibling actions row
    let parent: Element | null = streamingEl.parentElement
    while (parent) {
      const actions = parent.querySelector(':scope > div[role="group"][aria-label="Message actions"]')
      if (actions) {
        return actions.querySelector('button[aria-label="Copy"]') ??
          actions.querySelector('button[data-testid="action-bar-copy"]') ?? null
      }
      parent = parent.parentElement
    }
    return null
  }

  isTranslated(element: Element): boolean {
    return element.hasAttribute(TRANSLATED_ATTR)
  }

  markTranslated(element: Element, id: string): void {
    element.setAttribute(TRANSLATED_ATTR, id)
  }

  getMessageId(element: Element): string {
    const existingId = element.getAttribute(MESSAGE_ID_ATTR)
    if (existingId) return existingId

    // Use data-is-streaming attribute or content hash
    const content = this.getResponseText(element)
    const id = `claude-${content.length}-${content.substring(0, 50).replace(/\s/g, "_")}`
    element.setAttribute(MESSAGE_ID_ATTR, id)
    return id
  }

  // ─── Observe ─────────────────────────────────────────────

  observeMessages(
    callback: (element: Element, role: "user" | "assistant") => void
  ): () => void {
    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (!(node instanceof Element)) continue

          // User message: data-user-message-bubble
          const userBubble = node.matches?.("[data-user-message-bubble]")
            ? node
            : node.querySelector?.("[data-user-message-bubble]")

          if (userBubble) {
            const userMsg = userBubble.querySelector('[data-testid="user-message"]') ?? userBubble
            if (!userMsg.querySelector(".lf-translation-overlay")) {
              callback(userMsg, "user")
            }
          }

          // Assistant message: data-is-streaming
          const modelTurn = node.matches?.("[data-is-streaming]")
            ? node
            : node.querySelector?.("[data-is-streaming]")

          if (modelTurn && !this.isTranslated(modelTurn)) {
            callback(modelTurn, "assistant")
          }
        }
      }
    })

    const container =
      document.querySelector("main") ??
      document.body

    observer.observe(container, {
      childList: true,
      subtree: true,
    })

    return () => observer.disconnect()
  }

  // ─── Overlay placement ───────────────────────────────────

  /**
   * Insert translation overlay above the action buttons.
   *
   * - assistant: insert BEFORE div[role="group"][aria-label="Message actions"]
   * - user: insert AFTER the user message bubble
   */
  insertOverlay(element: Element, overlay: HTMLElement, role: "user" | "assistant"): void {
    if (role === "assistant") {
      // Walk up from data-is-streaming to find the sibling actions row
      const streamingEl = element.closest("[data-is-streaming]") ?? element
      let parent: Element | null = streamingEl.parentElement
      while (parent) {
        const actions = parent.querySelector(':scope > div[role="group"][aria-label="Message actions"]')
        if (actions) {
          insertBeforeWithReplace(actions, overlay)
          return
        }
        parent = parent.parentElement
      }

      // Fallback: after the response element
      insertAfterWithReplace(element, overlay)
      return
    }

    // User: insert after the message bubble
    const bubble = element.closest("[data-user-message-bubble]") ?? element
    insertAfterWithReplace(bubble, overlay)
  }

  getTheme(): "light" | "dark" {
    return document.documentElement.getAttribute("data-mode") === "dark" ? "dark" : "light"
  }

  setTheme(theme: "light" | "dark"): void {
    document.documentElement.setAttribute("data-mode", theme)
    // Also update the cds-root element
    const cdsRoot = document.querySelector(".cds-root")
    if (cdsRoot) {
      cdsRoot.setAttribute("data-mode", theme)
    }
  }

  createCompletionDetector(): CompletionDetector {
    return new ClaudeCompletionDetector(new DebounceCompletionDetector())
  }

  getSendButton(): Element | null {
    return document.querySelector('button[aria-label="Send message"]')
  }

  getResponseHTML(element: Element): string {
    const contentParagraphs = element.querySelectorAll(".font-claude-response-body")
    if (contentParagraphs.length > 0) {
      return Array.from(contentParagraphs).map(p => p.outerHTML).join("\n")
    }
    const markdownContent = element.querySelector(".font-claude-response") ??
      element.querySelector(".markdown") ?? element
    return markdownContent.innerHTML ?? ""
  }

  getUserMessageElements(): Element[] {
    return Array.from(document.querySelectorAll("[data-user-message-bubble]"))
  }

  observeTheme(callback: (theme: "light" | "dark") => void): () => void {
    const observer = new MutationObserver(() => {
      const theme = document.documentElement.getAttribute("data-mode") === "dark" ? "dark" : "light"
      callback(theme)
    })
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-mode"],
    })
    return () => observer.disconnect()
  }
}
