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
          console.log("[LF] claude-wait: content-stable")
          resolve()
        }, 800)
      }

      const poll = () => {
        const now = Date.now()
        if (!startTime) startTime = now

        if (now - startTime > 120000) { clear(); resolve(); return }
        if (!element.isConnected) { clear(); resolve(); return }

        // Primary check: data-is-streaming attribute
        // Claude sets data-is-streaming="true" while generating, "false" when done
        const streamingEl = element.closest("[data-is-streaming]") ?? element
        const isStreaming = streamingEl.getAttribute("data-is-streaming")
        if (isStreaming === "true") {
          // Still streaming, reset debounce and keep polling
          if (debounceTimer) {
          }
          clear()
          lastContent = ""
          requestAnimationFrame(poll)
          return
        }

        // Secondary check: send button disabled state
        const sendBtn = document.querySelector('button[aria-label="Send message"]')
        const sendBtnDisabled = sendBtn && (sendBtn.disabled || sendBtn.getAttribute("aria-disabled") === "true")
        if (sendBtnDisabled) {
          // Still generating, reset debounce
          clear()
          lastContent = ""
          requestAnimationFrame(poll)
          return
        }

        // Streaming appears done �?use content stability debounce
        const content = getContent()

        if (content !== lastContent) {
          lastContent = content
          if (!content.trim()) { requestAnimationFrame(poll); return }
          schedule()
        } else if (content.trim()) {
          // Content unchanged, keep polling to catch late updates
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
    // Target .standard-markdown to exclude tool-use areas
    const markdownEl = element.querySelector(".standard-markdown")
    if (markdownEl) {
      return markdownEl.textContent ?? ""
    }
    // Fallback: get text from .font-claude-response-body paragraphs
    const paragraphs = element.querySelectorAll(".font-claude-response-body")
    if (paragraphs.length > 0) {
      return Array.from(paragraphs).map(p => p.textContent ?? "").join("\n\n")
    }
    const responseEl = element.querySelector(".font-claude-response") ?? element
    return responseEl.textContent ?? ""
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
    // Target .standard-markdown to get clean content excluding tool-use areas
    // The DOM structure is: .font-claude-response > [grid] > [rows] > .standard-markdown
    // Tool calls (like "Check product self-knowledge skill") are in sibling elements, not inside .standard-markdown
    const markdownContent = element.querySelector(".standard-markdown") ??
      element.querySelector(".font-claude-response") ??
      element.querySelector(".markdown") ?? element
    let html = markdownContent.innerHTML ?? ""

    // Claude-specific HTML preprocessing before Turndown conversion:
    // 1. Remove code block language label divs
    //    DOM: div[role="group"][aria-label="python code"] > div.text-text-500 > "python"
    //    These labels are siblings of <pre>, Turndown would output them as plain text paragraphs
    html = html.replace(
      /<div[^>]*class="[^"]*text-text-500[^"]*"[^>]*>\s*\w+\s*<\/div>/gi,
      ""
    )

    // 2. Decode HTML entities that Turndown doesn't handle
    html = html.replace(/&quot;/g, '"')
    html = html.replace(/&#39;/g, "'")
    html = html.replace(/&apos;/g, "'")
    html = html.replace(/&nbsp;/g, " ")

    return html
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
