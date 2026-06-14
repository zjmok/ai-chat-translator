export interface CompletionDetector {
  /** Wait for message content to appear and stabilize */
  waitForCompletion(element: Element, getContent: () => string): Promise<void>
}

/**
 * Debounce-based completion detection.
 * Waits for content to appear, then for it to stop changing.
 */
export class DebounceDetector implements CompletionDetector {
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

/**
 * Site-specific completion detection.
 * Checks for UI indicators that streaming has completed.
 */
/**
 * Claude-specific completion detection.
 * Checks send button state - disabled/loading means still generating.
 */
export class ClaudeCompletionDetector implements CompletionDetector {
  private debounceDetector: DebounceDetector

  constructor(debounceDetector: DebounceDetector) {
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

/**
 * Gemini-specific completion detection.
 * Checks for .response-container-footer presence as completion indicator.
 */
export class GeminiCompletionDetector implements CompletionDetector {
  private debounceDetector: DebounceDetector

  constructor(debounceDetector: DebounceDetector) {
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

export class ChatGPTCompletionDetector implements CompletionDetector {
  private debounceDetector: DebounceDetector

  constructor(debounceDetector: DebounceDetector) {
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
