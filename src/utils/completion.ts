export interface CompletionDetector {
  /**
   * Called when message content changes during streaming.
   * Returns true if the message is considered complete.
   */
  check(element: Element, content: string): boolean

  /** Reset detector state for a new message */
  reset(): void

  /** Wait for message completion (debounce + timeout) */
  waitForCompletion(element: Element, getContent: () => string): Promise<void>
}

/**
 * Level 1: Debounce-based detection.
 * If content hasn't changed for `debounceMs`, consider it complete.
 */
export class DebounceDetector implements CompletionDetector {
  private timer: ReturnType<typeof setTimeout> | null = null
  private lastContent = ""
  private debounceMs: number
  private startTime = 0
  private timeoutMs: number
  private resolveComplete: (() => void) | null = null

  constructor(debounceMs = 800, timeoutMs = 30000) {
    this.debounceMs = debounceMs
    this.timeoutMs = timeoutMs
  }

  check(_element: Element, content: string): boolean {
    const now = Date.now()

    // Initialize on first call
    if (!this.startTime) {
      this.startTime = now
    }

    // Level 3: Timeout protection
    if (now - this.startTime > this.timeoutMs) {
      return true
    }

    // Content changed, reset debounce timer
    if (content !== this.lastContent) {
      this.lastContent = content
      if (this.timer) {
        clearTimeout(this.timer)
        this.timer = null
      }

      // Return false but start debounce timer
      this.timer = setTimeout(() => {
        if (this.resolveComplete) {
          this.resolveComplete()
        }
      }, this.debounceMs)

      return false
    }

    // Content unchanged - check if debounce period elapsed
    // This is handled by the timer, so return false for synchronous check
    return false
  }

  /**
   * Wait for completion using debounce + timeout.
   * More reliable than synchronous check for streaming content.
   */
  waitForCompletion(element: Element, getContent: () => string): Promise<void> {
    console.log("[AI Chat Translator] waitForCompletion: start polling")
    return new Promise((resolve) => {
      this.reset()
      this.resolveComplete = resolve
      let initialPoll = true

      const poll = () => {
        const content = getContent()
        const now = Date.now()

        if (!this.startTime) this.startTime = now

        // Timeout
        if (now - this.startTime > this.timeoutMs) {
          console.log("[AI Chat Translator] waitForCompletion: timeout")
          resolve()
          return
        }

        if (content !== this.lastContent) {
          initialPoll = false
          this.lastContent = content
          if (this.timer) clearTimeout(this.timer)
          this.timer = setTimeout(() => {
            console.log("[AI Chat Translator] waitForCompletion: debounce fired")
            resolve()
          }, this.debounceMs)
        } else if (initialPoll && !content) {
          initialPoll = false
          console.log("[AI Chat Translator] waitForCompletion: empty content, resolving immediately")
          resolve()
          return
        }

        initialPoll = false
        requestAnimationFrame(poll)
      }

      poll()
    })
  }

  reset(): void {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
    this.lastContent = ""
    this.startTime = 0
    this.resolveComplete = null
  }
}

/**
 * Level 2: Site-specific detection.
 * Checks for UI indicators that streaming has completed.
 */
export class ChatGPTCompletionDetector implements CompletionDetector {
  private debounceDetector: DebounceDetector

  constructor(debounceDetector: DebounceDetector) {
    this.debounceDetector = debounceDetector
  }

  check(element: Element, content: string): boolean {
    // Check for "Stop generating" button - if present, still generating
    const stopButton = document.querySelector('[data-testid="stop-button"]')
    if (stopButton) {
      return false
    }

    // Fallback to debounce detection
    return this.debounceDetector.check(element, content)
  }

  reset(): void {
    this.debounceDetector.reset()
  }

  waitForCompletion(element: Element, getContent: () => string): Promise<void> {
    return this.debounceDetector.waitForCompletion(element, getContent)
  }
}
