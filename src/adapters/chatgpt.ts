import type { SiteAdapter, CompletionDetector } from "./types"
import { BaseCompletionDetector } from "./types"
import { TRANSLATED_ATTR, MESSAGE_ID_ATTR } from "./constants"
import { readContentEditableText } from "./input-utils"

class ChatGPTCompletionDetector extends BaseCompletionDetector {
  protected isStreaming(_element: Element): boolean {
    // ChatGPT 生成时显示停止按钮
    return !!document.querySelector('[data-testid="stop-button"]')
  }
}

export class ChatGPTAdapter implements SiteAdapter {
  readonly name = "chatgpt"

  isMatch(): boolean {
    return window.location.hostname.includes("chatgpt.com") ||
      window.location.hostname.includes("chat.openai.com")
  }

  getInputElement(): HTMLElement | null {
    // ChatGPT 新版用 textarea#prompt-textarea，旧版用 contenteditable div
    const textarea = document.querySelector("#prompt-textarea")
    if (textarea) return textarea as HTMLElement
    return document.querySelector('[contenteditable="true"][data-placeholder]')
  }

  getInputText(): string {
    const input = this.getInputElement()
    if (!input) return ""
    if (input instanceof HTMLTextAreaElement || input instanceof HTMLInputElement) {
      return (input.value ?? "")
    }
    return readContentEditableText(input)
  }

  setInputText(text: string): void {
    const input = this.getInputElement()
    if (!input) return

    if (input instanceof HTMLTextAreaElement || input instanceof HTMLInputElement) {
      // 使用原生 setter 触发 React 的 onChange
      const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
        window.HTMLTextAreaElement.prototype, "value"
      )?.set ?? Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype, "value"
      )?.set
      nativeInputValueSetter?.call(input, text)
      input.dispatchEvent(new Event("input", { bubbles: true }))
      input.dispatchEvent(new Event("change", { bubbles: true }))
    } else if (input.isContentEditable) {
      // ProseMirror 识别 execCommand 操作
      input.focus()
      document.execCommand("selectAll", false)
      document.execCommand("insertText", false, text)
    }
  }

  sendMessage(): void {
    const sendButton = document.querySelector('[data-testid="send-button"]') ??
      document.querySelector('button[aria-label="Send prompt"]')
    if (sendButton instanceof HTMLButtonElement && !sendButton.disabled) {
      sendButton.click()
    } else if (sendButton) {
      // 按钮可能因 ProseMirror 状态未更新而禁用，直接派发 click 事件
      console.log("[LF] chatgpt-send: button-disabled dispatching-click")
      sendButton.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))
    }
  }

  getResponseElements(): Element[] {
    // ChatGPT 回复消息位于 [data-message-author-role="assistant"]
    return Array.from(document.querySelectorAll('[data-message-author-role="assistant"]'))
  }

  getResponseText(element: Element): string {
    // 从回复中获取 markdown 内容
    const content = element.querySelector(".markdown") ?? element
    return content.textContent ?? ""
  }

  isTranslated(element: Element): boolean {
    return element.hasAttribute(TRANSLATED_ATTR)
  }

  markTranslated(element: Element, id: string): void {
    element.setAttribute(TRANSLATED_ATTR, id)
  }

  getMessageId(element: Element): string {
    // 优先用已有 id，否则从内容生成
    const existingId = element.getAttribute(MESSAGE_ID_ATTR)
    if (existingId) return existingId

    // 尝试获取 ChatGPT 内部消息 id
    const messageId = element.getAttribute("data-message-id") ??
      element.closest("[data-message-id]")?.getAttribute("data-message-id")

    if (messageId) {
      element.setAttribute(MESSAGE_ID_ATTR, messageId)
      return messageId
    }

    // 兜底：内容哈希
    const content = this.getResponseText(element)
    const id = `msg-${content.length}-${content.substring(0, 50).replace(/\s/g, "_")}`
    element.setAttribute(MESSAGE_ID_ATTR, id)
    return id
  }

  observeMessages(callback: (element: Element, role: "user" | "assistant") => void): () => void {
    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (node instanceof Element) {
            // 检查是否为新 assistant 消息
            const assistantMsg = node.matches?.('[data-message-author-role="assistant"]')
              ? node
              : node.querySelector?.('[data-message-author-role="assistant"]')

            if (assistantMsg) {

              if (!this.isTranslated(assistantMsg)) {
                callback(assistantMsg, "assistant")
              }
            }

            // 检查是否为新 user 消息
            const userMsg = node.matches?.('[data-message-author-role="user"]')
              ? node
              : node.querySelector?.('[data-message-author-role="user"]')

            if (userMsg && !userMsg.querySelector(".lf-translation-overlay")) {

              callback(userMsg, "user")
            }
          }
        }
      }
    })

    // 优先观察会话容器，兜底 body
    const conversationContainer = document.querySelector('[class*="react-scroll-to-bottom"]') ??
      document.querySelector('main') ??
      document.body

    observer.observe(conversationContainer, {
      childList: true,
      subtree: true,
    })

    return () => observer.disconnect()
  }

  getTheme(): "light" | "dark" {
    return document.documentElement.classList.contains("dark") ? "dark" : "light"
  }

  setTheme(theme: "light" | "dark"): void {
    document.documentElement.classList.remove("light", "dark")
    document.documentElement.classList.add(theme)
  }

  createCompletionDetector(): CompletionDetector {
    return new ChatGPTCompletionDetector()
  }

  getSendButton(): Element | null {
    return document.querySelector('[data-testid="send-button"]') ??
      document.querySelector('button[aria-label="Send prompt"]')
  }

  getResponseHTML(element: Element): string {
    const content = (element.querySelector(".markdown") ?? element).cloneNode(true) as HTMLElement

    // ChatGPT 用 CodeMirror 渲染代码块，DOM 结构：
    //   <pre> (外层包装，含 header bar)
    //     └─ <div class="cm-editor"> > <div class="cm-scroller"> > <pre class="cm-content"> > <code>
    //          <span>token</span><br><span>next line</span><br>...
    // <br> 标签在 textContent 中不产生 \n，导致 Turndown 将代码折叠为单行。
    // 修复：将 CodeMirror 块替换为干净的 <pre><code class="language-xxx"> 块。
    const outerPres = content.querySelectorAll("pre[data-start]")
    outerPres.forEach(outerPre => {
      const cmContent = outerPre.querySelector("pre.cm-content")
      const codeEl = cmContent?.querySelector("code")
      if (!codeEl) return

      // 从 header bar 提取语言
      const langEl = outerPre.querySelector("[class*='font-medium']") ??
        outerPre.querySelector(".items-center .text-sm")
      const lang = langEl?.textContent?.trim() || ""

      // 提取代码文本：<br> -> \n，再取 textContent
      const codeHtml = codeEl.innerHTML
      const codeText = codeHtml
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<\/?[^>]+(>|$)/g, "") // 剥离剩余标签
        .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")
        .replace(/&quot;/g, '"').replace(/&#39;/g, "'")

      // 创建干净的 <pre><code> 块
      const cleanPre = document.createElement("pre")
      const cleanCode = document.createElement("code")
      if (lang) cleanCode.className = `language-${lang.toLowerCase()}`
      cleanCode.textContent = codeText
      cleanPre.appendChild(cleanCode)

      outerPre.replaceWith(cleanPre)
    })

    return content.innerHTML ?? ""
  }

  getUserMessageElements(): Element[] {
    return Array.from(document.querySelectorAll('[data-message-author-role="user"]'))
  }

  observeTheme(callback: (theme: "light" | "dark") => void): () => void {
    const observer = new MutationObserver(() => {
      const theme = document.documentElement.classList.contains("dark") ? "dark" : "light"
      callback(theme)
    })
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    })
    return () => observer.disconnect()
  }
}
