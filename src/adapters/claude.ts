import type { SiteAdapter } from "./types"

const TRANSLATED_ATTR = "data-lf-translated"
const MESSAGE_ID_ATTR = "data-lf-msg-id"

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

  /**
   * Get Markdown text by intercepting the copy button's clipboard write.
   * Claude's copy button writes clean Markdown to clipboard.
   */
  async getResponseMarkdown(element: Element): Promise<string> {
    // Find the copy button in this message's action bar
    const container = element.closest("[data-is-streaming]")?.parentElement
    const copyButton = container?.querySelector('button[aria-label="Copy"]') ??
      container?.querySelector('button[data-testid="action-bar-copy"]')

    if (!copyButton) {
      console.log("[LF claude] No copy button found, falling back to htmlToMarkdown")
      return null
    }

    try {
      let capturedText: string | null = null
      const originalWriteText = navigator.clipboard.writeText.bind(navigator.clipboard)

      const tempWriteText = async (text: string) => {
        capturedText = text
        return Promise.resolve()
      }

      navigator.clipboard.writeText = tempWriteText

      const copyHandler = (e: ClipboardEvent) => {
        const textData = e.clipboardData?.getData("text/plain")
        if (textData) {
          capturedText = textData
          e.preventDefault()
          e.stopPropagation()
        }
      }
      document.addEventListener("copy", copyHandler, true)

      copyButton.click()

      await new Promise(resolve => setTimeout(resolve, 100))

      navigator.clipboard.writeText = originalWriteText
      document.removeEventListener("copy", copyHandler, true)

      if (capturedText && capturedText.trim()) {
        console.log("[LF claude] Captured markdown from copy button:", {
          len: capturedText.length,
          preview: capturedText.substring(0, 200),
        })
        return capturedText
      }

      console.log("[LF claude] Copy button did not produce text, falling back")
      return null
    } catch (error) {
      console.log("[LF claude] Copy button interception failed:", error)
      return null
    }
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
      document.querySelector('[data-testid="conversation-panel"]') ??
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
      // Find the action buttons row and insert before it
      const actions = element.closest("[data-is-streaming]")
        ?.parentElement
        ?.querySelector('div[role="group"][aria-label="Message actions"]')

      if (actions) {
        this.insertBeforeWithReplace(actions, overlay)
        return
      }

      // Fallback: after the response element
      this.insertAfterWithReplace(element, overlay)
      return
    }

    // User: insert after the message bubble
    const bubble = element.closest("[data-user-message-bubble]") ?? element
    this.insertAfterWithReplace(bubble, overlay)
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
}
