import type { SiteAdapter, CompletionDetector } from "./types"
import { BaseCompletionDetector } from "./types"
import { TRANSLATED_ATTR, MESSAGE_ID_ATTR, USER_TEXT_KEY } from "./constants"
import { insertBeforeWithReplace, insertAfterWithReplace } from "../utils/overlay"
import { readContentEditableText } from "./input-utils"

class GeminiCompletionDetector extends BaseCompletionDetector {
  protected isStreaming(element: Element): boolean {
    // Gemini 仅在回复完成后渲染 .response-container-footer
    const modelResponse = element.closest("model-response")
    return !modelResponse?.querySelector(".response-container-footer")
  }
}

export class GeminiAdapter implements SiteAdapter {
  readonly name = "gemini"

  /** 等待响应稳定的待处理用户消息缓冲 */
  private pendingUserMessages: Element[] = []

  /**
   * 从 user-query 元素提取干净的消息文本，
   * 排除 Angular 屏幕阅读器标签和操作按钮文本。
   */
  private getUserMessageText(element: Element): string {
    const queryTextLines = element.querySelectorAll(".query-text-line")
    if (queryTextLines.length > 0) {
      return Array.from(queryTextLines)
        .map(el => el.textContent?.trim() || "")
        .filter(t => t.length > 0)
        .join("\n")
    }
    return element.textContent?.trim() || ""
  }

  isMatch(): boolean {
    return window.location.hostname.includes("gemini.google.com")
  }

  getInputElement(): HTMLElement | null {
    const editor = document.querySelector(
      'rich-textarea .ql-editor[contenteditable="true"]'
    )
    if (editor) return editor as HTMLElement

    const fallback = document.querySelector(
      '[contenteditable="true"][data-placeholder]'
    )
    return fallback as HTMLElement | null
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
      // 派发 input 事件，让 Quill/Angular 检测到变化
      input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }))
    }
  }

  sendMessage(): void {
    const sendButton =
      document.querySelector('[data-test-id="send-button-container"] button') ??
      document.querySelector('gem-icon-button.send-button button') ??
      document.querySelector('.send-button-container button')
    if (sendButton instanceof HTMLButtonElement && !sendButton.disabled) {
      sendButton.click()
    } else if (sendButton) {
      sendButton.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))
    }
  }

  getResponseElements(): Element[] {
    const messageContents = document.querySelectorAll(
      'model-response message-content'
    )
    if (messageContents.length > 0) {
      return Array.from(messageContents)
    }

    const structuredContents = document.querySelectorAll(
      'model-response structured-content-container.model-response-text'
    )
    if (structuredContents.length > 0) {
      return Array.from(structuredContents)
    }

    return Array.from(document.querySelectorAll('.markdown.markdown-main-panel'))
  }

  getResponseText(element: Element): string {
    const markdownEl = element.querySelector(".markdown.markdown-main-panel") ??
      element.querySelector(".markdown") ?? element
    return markdownEl.textContent ?? ""
  }

  // 不实现 getCopyButton：点击复制按钮会触发 Gemini 的 "Copied to clipboard" toast。
  // 改用 htmlToMarkdown 降级方案。

  isTranslated(element: Element): boolean {
    return element.hasAttribute(TRANSLATED_ATTR)
  }

  markTranslated(element: Element, id: string): void {
    element.setAttribute(TRANSLATED_ATTR, id)
  }

  getMessageId(element: Element): string {
    const existingId = element.getAttribute(MESSAGE_ID_ATTR)
    if (existingId) return existingId

    const elId = element.id
    if (elId && elId.startsWith("message-content-id-")) {
      const msgId = elId.replace("message-content-id-", "")
      element.setAttribute(MESSAGE_ID_ATTR, msgId)
      return msgId
    }

    const markdownEl = element.querySelector(".markdown")
    if (markdownEl?.id) {
      const mdId = markdownEl.id.replace("model-response-message-content", "")
      if (mdId) {
        element.setAttribute(MESSAGE_ID_ATTR, mdId)
        return mdId
      }
    }

    const content = this.getResponseText(element)
    const id = `gemini-${content.length}-${content.substring(0, 50).replace(/\s/g, "_")}`
    element.setAttribute(MESSAGE_ID_ATTR, id)
    return id
  }

  /**
   * 观察消息，延迟插入用户 overlay。
   *
   * Gemini 的 Angular 在 model-response 出现时会重渲染 DOM，
   * 销毁 user-query 中已插入的 overlay。
   * 方案：缓冲用户消息，仅在检测到 assistant 响应时才发出——
   * 此时 DOM 已稳定。
   */
  observeMessages(
    callback: (element: Element, role: "user" | "assistant") => void
  ): () => void {
    const cleanups: (() => void)[] = []

    // 辅助函数：重新处理因 Angular 原地重渲染（分页器点击、回复重新生成）
    // 而丢失 overlay 的 user-query 元素。
    const reprocessUserMessages = (): void => {
      const userQueries = document.querySelectorAll("user-query")
      for (const userQuery of userQueries) {
        if (!userQuery.querySelector(".lf-translation-overlay")) {
          // 存储干净的消息文本，content.ts 可通过缓存找到原文
          const cleanText = this.getUserMessageText(userQuery)
          if (cleanText) {
            (userQuery as HTMLElement).dataset[USER_TEXT_KEY] = cleanText
          }
          callback(userQuery, "user")
        }
      }
    }

    // 主观察器：检测新的 model-response / user-query 节点
    const mainObserver = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (!(node instanceof Element)) continue

          // 检测 user-query：缓冲，不立即发出
          const userMsg = node.matches?.("user-query")
            ? node
            : node.querySelector?.("user-query")

          if (userMsg && !userMsg.querySelector(".lf-translation-overlay")) {

            this.pendingUserMessages.push(userMsg)
          }

          // 检测 model-response：发出它，并发出缓冲的用户消息
          const modelMsg = node.matches?.("model-response")
            ? this.resolveResponseElement(node)
            : node.querySelector?.("model-response")
              ? this.resolveResponseElement(node.querySelector("model-response"))
              : null

          if (modelMsg && !this.isTranslated(modelMsg)) {

            // 先发出所有缓冲的用户消息
            const pending = this.pendingUserMessages.splice(0)
            for (const userElement of pending) {
              if (userElement.isConnected) {
                callback(userElement, "user")
              }
            }

            // 再发出 assistant 消息
            callback(modelMsg, "assistant")

            // 捕获被原地重渲染（非新增节点）导致 overlay 丢失的 user-query
            reprocessUserMessages()
          }
        }
      }
    })

    const conversationContainer =
      document.querySelector(".conversation-container") ??
      document.querySelector("main") ??
      document.body

    mainObserver.observe(conversationContainer, {
      childList: true,
      subtree: true,
    })
    cleanups.push(() => mainObserver.disconnect())

    // 监听分页器点击，处理多页响应切换
    const handleClick = (e: Event) => {
      const target = e.target as Element
      const paginatorBtn = target.closest("mat-paginator button")
      if (!paginatorBtn) return

      const modelResponse = paginatorBtn.closest("model-response")
      if (!modelResponse) return

      const messageContent = modelResponse.querySelector("message-content")
      if (!messageContent) return

      // 等待 Angular 在分页器点击后完成 DOM 更新，
      // 然后移除旧 overlay 并重新翻译。
      // 使用 MutationObserver + 防抖检测 DOM 稳定。
      const markdownEl = messageContent.querySelector(".markdown.markdown-main-panel") ?? messageContent
      let debounceTimer: ReturnType<typeof setTimeout> | null = null
      const waitObserver = new MutationObserver(() => {
        if (debounceTimer) clearTimeout(debounceTimer)
        debounceTimer = setTimeout(() => {
          waitObserver.disconnect()
          debounceTimer = null

          // 移除旧 overlay
          const overlay = modelResponse.querySelector(".lf-translation-overlay")
          if (overlay) overlay.remove()

          // 清除翻译标记
          messageContent.removeAttribute(TRANSLATED_ATTR)

          // 重新翻译 assistant
          callback(messageContent, "assistant")

          // 重新处理被原地重渲染的 user 消息
          reprocessUserMessages()
        }, 400)
      })

      waitObserver.observe(markdownEl, {
        childList: true,
        subtree: true,
        characterData: true,
      })

      // 安全超时：即使 DOM 未稳定，3 秒后强制重新翻译
      setTimeout(() => {
        waitObserver.disconnect()
        if (debounceTimer) { clearTimeout(debounceTimer); debounceTimer = null }

        // 仅在尚未重新翻译时执行
        if (!messageContent.hasAttribute(TRANSLATED_ATTR)) {
          const overlay = modelResponse.querySelector(".lf-translation-overlay")
          if (overlay) overlay.remove()
          messageContent.removeAttribute(TRANSLATED_ATTR)
          callback(messageContent, "assistant")

          // 重新处理被原地重渲染的 user 消息
          reprocessUserMessages()
        }
      }, 3000)
    }

    conversationContainer.addEventListener("click", handleClick)
    cleanups.push(() => conversationContainer.removeEventListener("click", handleClick))

    return () => {
      for (const cleanup of cleanups) {
        cleanup()
      }
    }
  }

  private resolveResponseElement(node: Element): Element {
    const messageContent = node.querySelector("message-content")
    return messageContent ?? node
  }

  /**
   * 在操作按钮上方插入翻译 overlay。
   *
   * - assistant：插入到 .response-container-footer（复制/重新生成按钮）之前
   * - user：插入到 .luminous-actions-container（复制/编辑按钮）之前
   */
  insertOverlay(element: Element, overlay: HTMLElement, role: "user" | "assistant"): void {
    if (role === "assistant") {
      const modelResponse = element.closest("model-response")
      const footer = modelResponse?.querySelector(".response-container-footer")
      if (footer) {
        insertBeforeWithReplace(footer, overlay)
        return
      }
      if (modelResponse) {
        insertAfterWithReplace(modelResponse, overlay)
        return
      }
    } else if (role === "user") {
      const userQuery = element.closest("user-query") ?? element
      const actions = userQuery.querySelector(".luminous-actions-container")
      if (actions) {
        insertBeforeWithReplace(actions, overlay)
        return
      }
      insertAfterWithReplace(userQuery, overlay)
      return
    }

    insertAfterWithReplace(element, overlay)
  }

  getTheme(): "light" | "dark" {
    return document.body.classList.contains("dark-theme") ? "dark" : "light"
  }

  setTheme(theme: "light" | "dark"): void {
    document.body.classList.remove("light-theme", "dark-theme")
    document.body.classList.add(`${theme}-theme`)
  }

  createCompletionDetector(): CompletionDetector {
    return new GeminiCompletionDetector()
  }

  getSendButton(): Element | null {
    return document.querySelector('[data-test-id="send-button-container"] button') ??
      document.querySelector('gem-icon-button.send-button button') ??
      document.querySelector('.send-button-container button')
  }

  getResponseHTML(element: Element): string {
    const markdownEl = element.querySelector(".markdown.markdown-main-panel") ??
      element.querySelector(".markdown") ?? element
    return markdownEl.innerHTML ?? ""
  }

  getUserMessageElements(): Element[] {
    return Array.from(document.querySelectorAll("user-query"))
  }

  observeTheme(callback: (theme: "light" | "dark") => void): () => void {
    const observer = new MutationObserver(() => {
      const theme = document.body.classList.contains("dark-theme") ? "dark" : "light"
      callback(theme)
    })
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ["class"],
    })
    return () => observer.disconnect()
  }
}
