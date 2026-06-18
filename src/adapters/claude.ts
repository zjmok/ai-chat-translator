import type { SiteAdapter, CompletionDetector } from "./types"
import { BaseCompletionDetector } from "./types"
import { TRANSLATED_ATTR, MESSAGE_ID_ATTR } from "./constants"
import { insertBeforeWithReplace, insertAfterWithReplace } from "../utils/overlay"
import { readContentEditableText } from "./input-utils"

class ClaudeCompletionDetector extends BaseCompletionDetector {
  constructor() {
    super(800, 120000) // Claude 回复可能较长，总超时放宽到 120 秒
  }

  protected isStreaming(element: Element): boolean {
    // 主检测：data-is-streaming 属性
    const streamingEl = element.closest("[data-is-streaming]") ?? element
    if (streamingEl.getAttribute("data-is-streaming") === "true") return true

    // 备用检测：生成期间发送按钮被禁用
    const sendBtn = document.querySelector<HTMLButtonElement>('button[aria-label="Send message"]')
    if (sendBtn && (sendBtn.disabled || sendBtn.getAttribute("aria-disabled") === "true")) {
      return true
    }

    return false
  }
}

export class ClaudeAdapter implements SiteAdapter {
  readonly name = "claude"

  isMatch(): boolean {
    return window.location.hostname.includes("claude.ai")
  }

  // ─── 输入 ───────────────────────────────────────────────

  getInputElement(): HTMLElement | null {
    // TipTap ProseMirror 编辑器
    const editor = document.querySelector(
      'div[contenteditable="true"][data-testid="chat-input"]'
    )
    return editor as HTMLElement | null
  }

  getInputText(): string {
    const input = this.getInputElement()
    if (!input) return ""
    return readContentEditableText(input)
  }

  setInputText(text: string): void {
    const input = this.getInputElement()
    if (!input) return

    if (input.isContentEditable) {
      input.focus()
      document.execCommand("selectAll", false)
      document.execCommand("insertText", false, text)
      // 派发 input 事件，让 TipTap/ProseMirror + React 检测变化并启用发送按钮
      input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }))
    }
  }

  sendMessage(): void {
    const sendBtn = document.querySelector('button[aria-label="Send message"]')
    if (!sendBtn) return

    if (sendBtn instanceof HTMLButtonElement && !sendBtn.disabled) {
      sendBtn.click()
    } else {
      // 按钮可能因 React 状态尚未同步而禁用
      sendBtn.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))
    }
  }

  // ─── 回复 ────────────────────────────────────────────────

  getResponseElements(): Element[] {
    // 每个 assistant 轮次包装在 div[data-is-streaming] 中
    const turns = document.querySelectorAll('div[data-is-streaming]')
    if (turns.length > 0) return Array.from(turns)

    // 兜底：.font-claude-response 容器
    return Array.from(document.querySelectorAll(".font-claude-response"))
  }

  getResponseText(element: Element): string {
    // 优先取 .standard-markdown，排除工具调用区域
    const markdownEl = element.querySelector(".standard-markdown")
    if (markdownEl) {
      return markdownEl.textContent ?? ""
    }
    // 兜底：从 .font-claude-response-body 段落取文本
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

    // 使用 data-is-streaming 属性或内容哈希
    const content = this.getResponseText(element)
    const id = `claude-${content.length}-${content.substring(0, 50).replace(/\s/g, "_")}`
    element.setAttribute(MESSAGE_ID_ATTR, id)
    return id
  }

  // ─── 观察 ───────────────────────────────────────────────

  observeMessages(
    callback: (element: Element, role: "user" | "assistant") => void
  ): () => void {
    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (!(node instanceof Element)) continue

          // 用户消息：data-user-message-bubble
          const userBubble = node.matches?.("[data-user-message-bubble]")
            ? node
            : node.querySelector?.("[data-user-message-bubble]")

          if (userBubble) {
            const userMsg = userBubble.querySelector('[data-testid="user-message"]') ?? userBubble
            if (!userMsg.querySelector(".lf-translation-overlay")) {
              callback(userMsg, "user")
            }
          }

          // assistant 消息：data-is-streaming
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

  // ─── Overlay 放置 ───────────────────────────────────────────

  /**
   * 在操作按钮上方插入翻译 overlay。
   *
   * - assistant：插入到 div[role="group"][aria-label="Message actions"] 之前
   * - user：插入到用户消息气泡之后
   */
  insertOverlay(element: Element, overlay: HTMLElement, role: "user" | "assistant"): void {
    if (role === "assistant") {
      // 从 data-is-streaming 向上查找兄弟操作行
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

      // 兜底：插入到回复元素之后
      insertAfterWithReplace(element, overlay)
      return
    }

    // 用户：插入到消息气泡之后
    const bubble = element.closest("[data-user-message-bubble]") ?? element
    insertAfterWithReplace(bubble, overlay)
  }

  getTheme(): "light" | "dark" {
    return document.documentElement.getAttribute("data-mode") === "dark" ? "dark" : "light"
  }

  setTheme(theme: "light" | "dark"): void {
    document.documentElement.setAttribute("data-mode", theme)
    // 同步更新 cds-root 元素
    const cdsRoot = document.querySelector(".cds-root")
    if (cdsRoot) {
      cdsRoot.setAttribute("data-mode", theme)
    }
  }

  createCompletionDetector(): CompletionDetector {
    return new ClaudeCompletionDetector()
  }

  getSendButton(): Element | null {
    return document.querySelector('button[aria-label="Send message"]')
  }

  getResponseHTML(element: Element): string {
    // 优先取 .standard-markdown，获取排除工具调用区域的干净内容
    // DOM 结构：.font-claude-response > [grid] > [rows] > .standard-markdown
    // 工具调用（如 "Check product self-knowledge skill"）位于兄弟元素中，不在 .standard-markdown 内
    const markdownContent = element.querySelector(".standard-markdown") ??
      element.querySelector(".font-claude-response") ??
      element.querySelector(".markdown") ?? element
    let html = markdownContent.innerHTML ?? ""

    // Claude 专用 HTML 预处理（Turndown 转换前）：
    // 1. 移除代码块语言标签 div
    //    DOM：div[role="group"][aria-label="python code"] > div.text-text-500 > "python"
    //    这些标签是 <pre> 的兄弟元素，Turndown 会将其输出为纯文本段落
    html = html.replace(
      /<div[^>]*class="[^"]*text-text-500[^"]*"[^>]*>\s*\w+\s*<\/div>/gi,
      ""
    )

    // 2. 解码 Turndown 不处理的 HTML 实体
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
