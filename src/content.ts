import type { SiteAdapter } from "./adapters/types"
import { ChatGPTAdapter } from "./adapters/chatgpt"
import { GeminiAdapter } from "./adapters/gemini"
import { ClaudeAdapter } from "./adapters/claude"
import { TranslatorManager } from "./providers/manager"
import { clearCache } from "./storage/cache"
import { getSettings, storage, type AppSettings } from "./storage/settings"
import { onUrlChange } from "./utils/navigation"
import { TranslationManager } from "./translation/manager"
import { Playground } from "./playground"
import { ctx } from "./content/context"
import { applyTheme } from "./content/theme-manager"
import { hookInputEvents } from "./content/input-hooks"
import { handleOutputTranslation, handleUserMessageTranslation } from "./content/output-translator"
import "./utils/overlay.css"

/** 检测当前站点匹配的适配器 */
function detectAdapter(): SiteAdapter | null {
  const adapters: SiteAdapter[] = [new ChatGPTAdapter(), new GeminiAdapter(), new ClaudeAdapter()]
  for (const a of adapters) {
    if (a.isMatch()) return a
  }
  return null
}

let unobserveResponses: (() => void) | null = null

/** 监听新增消息，按角色分发到对应翻译流程 */
function observeResponses(): () => void {
  const adapter = ctx.adapter
  if (!adapter) return () => {}

  return adapter.observeMessages((element, role) => {
    if (role === "assistant") {
      console.log("[LF] observe: new-assistant-message")
      handleOutputTranslation(element)
    } else if (role === "user") {
      console.log("[LF] observe: new-user-message")
      handleUserMessageTranslation(element)
    }
  })
}

/** 处理页面已存在的消息（首次加载或 SPA 导航后） */
async function processExistingMessages(): Promise<void> {
  const adapter = ctx.adapter
  if (!adapter) return

  const elements = adapter.getResponseElements()
  console.log("[LF] process-existing: found=%d assistant-messages", elements.length)
  for (const element of elements) {
    if (!adapter.isTranslated(element)) {
      await handleOutputTranslation(element)
    }
  }

  const settings = await getSettings()
  if (settings.translationMode === "off") return

  const userBubbles = adapter.getUserMessageElements()
  console.log("[LF] process-existing: found=%d user-messages", userBubbles.length)
  for (const bubble of userBubbles) {
    await handleUserMessageTranslation(bubble)
  }
}

/** 扩展初始化主入口 */
async function init(): Promise<void> {
  const settings = await getSettings()
  ctx.uiLanguage = settings.uiLanguage

  // 初始化 TranslationManager（主流程与 Playground 共享）
  const allProviders = ["edge", "google", "openai-api", "universal-http"]
  const primaryProvider = settings.provider
  const fallbackProviders = allProviders.filter((p) => p !== primaryProvider)
  ctx.translator = new TranslatorManager({
    providers: [primaryProvider, ...fallbackProviders],
    fallbackEnabled: settings.fallbackEnabled,
  })
  ctx.translationManager = new TranslationManager(ctx.translator)
  console.log("[LF] init: provider=%s fallback=%s", primaryProvider, settings.fallbackEnabled)

  // 初始化 Playground（所有页面可用）
  if (Playground.isPageAllowed() && !(await Playground.isExcludedByUser())) {
    const playground = Playground.getInstance()
    playground.setTranslationManager(ctx.translationManager)
    playground.init()
  }

  ctx.adapter = detectAdapter()
  if (!ctx.adapter) {
    console.log("[LF] init: no-adapter-match")
    return
  }

  console.log("[LF] init: adapter=%s", ctx.adapter.name)

  ctx.completionDetector = ctx.adapter.createCompletionDetector()
  applyTheme(settings.theme, settings.takeOverSiteTheme)

  // 监听设置变化，热更新 translator/theme/uiLanguage
  storage.watch({
    "app-settings": (change) => {
      const oldVal = (change.oldValue ?? {}) as Partial<AppSettings>
      const newVal = (change.newValue ?? {}) as Partial<AppSettings>

      // Provider 或容错开关变化：重建 TranslatorManager
      if (newVal.provider !== oldVal.provider || newVal.fallbackEnabled !== oldVal.fallbackEnabled) {
        console.log("[LF] settings-change: provider=%s fallback=%s", newVal.provider, newVal.fallbackEnabled)
        const allProviders = ["edge", "google", "openai-api", "universal-http"]
        const primaryProvider = newVal.provider!
        const fallbackProviders = allProviders.filter((p) => p !== primaryProvider)
        ctx.translator = new TranslatorManager({
          providers: [primaryProvider, ...fallbackProviders],
          fallbackEnabled: newVal.fallbackEnabled ?? true,
        })
        ctx.translationManager = new TranslationManager(ctx.translator)
        Playground.getInstance().setTranslationManager(ctx.translationManager)
      }

      // 主题变化：重新应用
      if (newVal.theme !== oldVal.theme || newVal.takeOverSiteTheme !== oldVal.takeOverSiteTheme) {
        console.log("[LF] settings-change: theme=%s takeOver=%s", newVal.theme, newVal.takeOverSiteTheme)
        applyTheme(newVal.theme ?? "system", newVal.takeOverSiteTheme ?? true)
      }

      // 界面语言变化：同步到 ctx
      if (newVal.uiLanguage !== oldVal.uiLanguage) {
        ctx.uiLanguage = newVal.uiLanguage!
      }
    }
  })

  // 启动事件钩子 + 消息观察 + 处理已有消息
  const startHooks = () => {
    console.log("[LF] start-hooks")
    hookInputEvents()
    if (unobserveResponses) unobserveResponses()
    unobserveResponses = observeResponses()
    setTimeout(processExistingMessages, 2000)
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", startHooks)
  } else {
    startHooks()
  }

  // SPA 导航：重置状态后重新挂钩
  onUrlChange(() => {
    console.log("[LF] spa-nav: re-hooking...")
    ctx.resetForNavigation()
    setTimeout(startHooks, 1500)
  })

  // 监听 popup 发来的清空缓存消息
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.type === "clear-cache") {
      clearCache().then(() => {
        console.log("[LF] cache-cleared: from-popup")
        sendResponse({ success: true })
      }).catch((err) => {
        console.log("[LF] cache-clear-error: %s", err)
        sendResponse({ success: false, error: String(err) })
      })
      return true
    }
  })
}

init()
