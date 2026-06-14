export interface CompletionDetector {
  /** Wait for message content to appear and stabilize */
  waitForCompletion(element: Element, getContent: () => string): Promise<void>
}

export interface SiteAdapter {
  /** Unique identifier for this adapter */
  readonly name: string

  /** Check if this adapter matches the current page */
  isMatch(): boolean

  /** Get the input element (textarea / contenteditable) */
  getInputElement(): HTMLElement | null

  /** Get the current input text */
  getInputText(): string

  /** Set the input text */
  setInputText(text: string): void

  /** Simulate sending the message */
  sendMessage(): void

  /** Get all AI response message elements */
  getResponseElements(): Element[]

  /** Get the text content of a response element */
  getResponseText(element: Element): string

  /** Check if a response element has already been translated */
  isTranslated(element: Element): boolean

  /** Mark an element as translated */
  markTranslated(element: Element, id: string): void

  /** Get a unique identifier for a message element */
  getMessageId(element: Element): string

  /** Observe new messages and call callback when they appear */
  observeMessages(callback: (element: Element, role: "user" | "assistant") => void): () => void

  /**
   * Insert a translation overlay for a response element.
   * Override to customize overlay placement per site.
   * Default: insert after the target element.
   */
  insertOverlay?(element: Element, overlay: HTMLElement, role: "user" | "assistant"): void

  /** Get the current theme of the site */
  getTheme?(): "light" | "dark"

  /** Set the theme of the site */
  setTheme?(theme: "light" | "dark"): void

  /** Create a completion detector for this site */
  createCompletionDetector(): CompletionDetector

  /** Get the send button element (for loading state) */
  getSendButton(): Element | null

  /** Get the HTML content of a response element (for htmlToMarkdown fallback) */
  getResponseHTML(element: Element): string

  /** Get all user message elements on the page (for processExistingMessages) */
  getUserMessageElements(): Element[]

  /** Get the copy button for a response element (for NativeCopyExtractor, optional) */
  getCopyButton?(element: Element): Element | null

  /** Observe site theme changes and call callback when they change */
  observeTheme?(callback: (theme: "light" | "dark") => void): () => void
}

/**
 * Debounce-based completion detection.
 * Waits for content to appear, then for it to stop changing.
 */
export class DebounceCompletionDetector implements CompletionDetector {
  private debounceMs: number
  private totalTimeoutMs: number

  constructor(debounceMs = 800, totalTimeoutMs = 45000) {
    this.debounceMs = debounceMs
    this.totalTimeoutMs = totalTimeoutMs
  }

  waitForCompletion(element: Element, getContent: () => string): Promise<void> {
    return new Promise((resolve) => {
      let debounceTimer: ReturnType<typeof setTimeout> | null = null
      let startTime = 0
      let lastContent = ""
      let hasHadContent = false

      const clearDebounce = () => {
        if (debounceTimer) {
          clearTimeout(debounceTimer)
          debounceTimer = null
        }
      }

      const scheduleDebounce = () => {
        clearDebounce()
        debounceTimer = setTimeout(() => {
          console.log("[AI Chat Translator] waitForCompletion: content stable")
          resolve()
        }, this.debounceMs)
      }

      const poll = () => {
        const now = Date.now()
        if (!startTime) startTime = now

        if (now - startTime > this.totalTimeoutMs) {
          clearDebounce()
          console.log("[AI Chat Translator] waitForCompletion: total timeout")
          resolve()
          return
        }

        if (!element.isConnected) {
          clearDebounce()
          console.log("[AI Chat Translator] waitForCompletion: element detached, resolving")
          resolve()
          return
        }

        const content = getContent()

        if (content !== lastContent) {
          lastContent = content
          if (content.trim()) {
            if (!hasHadContent) {
              console.log("[AI Chat Translator] waitForCompletion: content appeared")
            }
            hasHadContent = true
            scheduleDebounce()
          }
        }

        requestAnimationFrame(poll)
      }

      poll()
    })
  }
}
