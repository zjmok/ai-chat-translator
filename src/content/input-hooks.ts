/**
 * 输入事件钩子。
 *
 * 监听 AI 站点输入框的 Enter 键和发送按钮点击，
 * 在消息发送前触发输入翻译。
 */
import { getSettings } from "../storage/settings"
import { ctx } from "./context"
import { handleInputTranslation } from "./input-translator"

export function hookInputEvents(): void {
  const adapter = ctx.adapter
  if (!adapter) return

  const inputElement = adapter.getInputElement()
  if (!inputElement) {
    console.log("[LF] hook-input: element-not-found, retrying...")
    setTimeout(hookInputEvents, 1000)
    return
  }

  console.log("[LF] hook-input: element=%s", inputElement.tagName)

  // 捕获阶段监听 Enter 键，确保在站点原生处理前拦截
  document.addEventListener("keydown", async (e: Event) => {
    const ke = e as KeyboardEvent
    // 忽略 Shift+Enter（换行）和输入法组合状态
    if (ke.key !== "Enter" || ke.shiftKey || ke.isComposing) return

    const target = ke.target as HTMLElement
    const input = ctx.adapter!.getInputElement()
    if (!input || (target !== input && !input.contains(target))) return

    const inputText = ctx.adapter!.getInputText()
    console.log("[LF] input-enter: text=%s", inputText.substring(0, 200))

    // 阻止站点原生发送，由扩展接管
    ke.preventDefault()
    ke.stopPropagation()
    ke.stopImmediatePropagation()

    const settings = await getSettings()
    if (settings.translationMode === "off") {
      ctx.adapter!.sendMessage()
      return
    }

    await handleInputTranslation(inputText)
  }, true)

  hookSendButton()
}

function hookSendButton(): void {
  const sendButton = ctx.adapter?.getSendButton()

  if (!sendButton) {
    console.log("[LF] hook-sendbtn: not-found, retrying...")
    setTimeout(hookSendButton, 1000)
    return
  }

  console.log("[LF] hook-sendbtn: found")

  // 捕获阶段监听发送按钮点击
  document.addEventListener("click", async (e: Event) => {
    // 扩展自身触发的发送直接放行
    if (ctx.isSendingByExtension) return

    const target = e.target as HTMLElement
    const btn = ctx.adapter?.getSendButton()
    if (!btn || (target !== btn && !btn.contains(target))) return

    const inputText = ctx.adapter!.getInputText()
    console.log("[LF] input-sendbtn: text=%s", inputText.substring(0, 200))

    e.preventDefault()
    e.stopPropagation()
    e.stopImmediatePropagation()

    const settings = await getSettings()
    if (settings.translationMode === "off") {
      ctx.isSendingByExtension = true
      ctx.adapter!.sendMessage()
      ctx.isSendingByExtension = false
      return
    }

    await handleInputTranslation(inputText)
  }, true)
}
