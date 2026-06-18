/**
 * 扩展运行时上下文（集中管理）。
 *
 * 替代 content.ts 中分散的模块级 `let` 变量，
 * 持有 adapter、translator、completion detector 及运行时标志，
 * 并为 SPA 导航提供显式的生命周期重置方法。
 */
import type { SiteAdapter, CompletionDetector } from "../adapters/types"
import type { TranslatorManager } from "../providers/manager"
import type { TranslationManager } from "../translation/manager"
import type { UILanguage } from "../i18n"
import { getDefaultUILanguage } from "../i18n"

class ExtensionContext {
  adapter: SiteAdapter | null = null
  translator: TranslatorManager | null = null
  translationManager: TranslationManager | null = null
  completionDetector: CompletionDetector | null = null

  /** 输入翻译进行中标志（防止重入） */
  isTranslatingInput = false

  /**
   * 扩展自身触发 sendMessage() 时置 true。
   * 用于区分扩展触发的发送与用户点击发送，
   * 避免点击处理器重复翻译。
   */
  isSendingByExtension = false

  /** 最近一次用户原文（用于用户消息 overlay 回查） */
  lastUserOriginalText = ""

  /** 当前界面语言（从设置同步） */
  uiLanguage: UILanguage = getDefaultUILanguage()

  /** SPA 导航时重置瞬态状态（保留 adapter/translator） */
  resetForNavigation(): void {
    this.isTranslatingInput = false
    this.isSendingByExtension = false
    this.lastUserOriginalText = ""
  }
}

/** content script 各模块共享的单例 */
export const ctx = new ExtensionContext()
