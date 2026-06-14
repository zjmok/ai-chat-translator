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

  /**
   * Get the Markdown text of a response element.
   * Preferred over htmlToMarkdown conversion because it uses
   * the site's native copy functionality which produces more accurate Markdown.
   * Falls back to getResponseText() if not available.
   */
  getResponseMarkdown?(element: Element): Promise<string>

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
}
