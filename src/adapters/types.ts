export interface CompletionDetector {
  /** 等待消息内容出现并稳定（流式回复完成） */
  waitForCompletion(element: Element, getContent: () => string): Promise<void>
}

export interface SiteAdapter {
  /** 适配器唯一标识 */
  readonly name: string

  /** 检测当前页面是否匹配此适配器 */
  isMatch(): boolean

  /** 获取输入元素（textarea / contenteditable） */
  getInputElement(): HTMLElement | null

  /** 获取当前输入文本 */
  getInputText(): string

  /** 设置输入文本 */
  setInputText(text: string): void

  /** 模拟发送消息 */
  sendMessage(): void

  /** 获取所有 AI 回复消息元素 */
  getResponseElements(): Element[]

  /** 获取回复元素的文本内容 */
  getResponseText(element: Element): string

  /** 检查回复元素是否已翻译 */
  isTranslated(element: Element): boolean

  /** 标记元素为已翻译 */
  markTranslated(element: Element, id: string): void

  /** 获取消息元素的唯一标识 */
  getMessageId(element: Element): string

  /** 观察新消息出现并回调 */
  observeMessages(callback: (element: Element, role: "user" | "assistant") => void): () => void

  /**
   * 为回复元素插入翻译 overlay。
   * 可重写以自定义 overlay 放置位置。
   * 默认：插入到目标元素之后。
   */
  insertOverlay?(element: Element, overlay: HTMLElement, role: "user" | "assistant"): void

  /** 获取站点当前主题 */
  getTheme?(): "light" | "dark"

  /** 设置站点主题 */
  setTheme?(theme: "light" | "dark"): void

  /** 为此站点创建完成检测器 */
  createCompletionDetector(): CompletionDetector

  /** 获取发送按钮元素（用于 loading 状态） */
  getSendButton(): Element | null

  /** 获取回复元素的 HTML 内容（用于 htmlToMarkdown 降级） */
  getResponseHTML(element: Element): string

  /** 获取页面上所有用户消息元素（用于 processExistingMessages） */
  getUserMessageElements(): Element[]

  /** 观察站点主题变化并回调 */
  observeTheme?(callback: (theme: "light" | "dark") => void): () => void
}

/**
 * 完成检测器基类：防抖 + 总超时 + isConnected 守卫。
 *
 * 子类重写 `isStreaming(element)` 返回 true 表示回复仍在生成中
 * （如：停止按钮可见、流式属性已设置）。
 * 当 `isStreaming` 返回 false 且内容停止变化超过 `debounceMs` 时，
 * 完成事件被 resolve。
 */
export abstract class BaseCompletionDetector implements CompletionDetector {
  protected debounceMs: number
  protected totalTimeoutMs: number

  constructor(debounceMs = 800, totalTimeoutMs = 45000) {
    this.debounceMs = debounceMs
    this.totalTimeoutMs = totalTimeoutMs
  }

  /**
   * 返回 true 表示回复仍在流式生成中。
   * 为 true 时重置防抖计时器并继续轮询。
   */
  protected abstract isStreaming(element: Element): boolean

  waitForCompletion(element: Element, getContent: () => string): Promise<void> {
    return new Promise((resolve) => {
      let debounceTimer: ReturnType<typeof setTimeout> | null = null
      let startTime = 0
      let lastContent = ""

      const clearDebounce = () => {
        if (debounceTimer) {
          clearTimeout(debounceTimer)
          debounceTimer = null
        }
      }

      const scheduleDebounce = () => {
        clearDebounce()
        debounceTimer = setTimeout(() => {
          resolve()
        }, this.debounceMs)
      }

      const poll = () => {
        const now = Date.now()
        if (!startTime) startTime = now

        // 总超时：强制 resolve
        if (now - startTime > this.totalTimeoutMs) {
          clearDebounce()
          resolve()
          return
        }

        // 元素已从 DOM 移除：resolve
        if (!element.isConnected) {
          clearDebounce()
          resolve()
          return
        }

        // 站点专用流式检测：仍在流式生成则重置防抖
        if (this.isStreaming(element)) {
          clearDebounce()
          lastContent = ""
          requestAnimationFrame(poll)
          return
        }

        // 内容变化检测：变化则重新防抖
        const content = getContent()
        if (content !== lastContent) {
          lastContent = content
          if (content.trim()) {
            scheduleDebounce()
          }
        }

        requestAnimationFrame(poll)
      }

      poll()
    })
  }
}
