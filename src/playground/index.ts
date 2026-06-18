import type { Language } from "../providers/types"
import { SUPPORTED_LANGUAGES } from "../providers/types"
import type { TranslationManager } from "../translation/manager"
import { getLangLabel } from "../utils/lang"
import { getSettings, saveSettings, storage, type ThemeMode } from "../storage/settings"
import { translateMarkdown } from "../utils/markdown-ast"
import { t, type UILanguage } from "../i18n"
import "./playground.css"

// 内置忽略的协议：在这些页面不显示 Playground
const EXCLUDED_PROTOCOLS = ["chrome:", "edge:", "about:", "chrome-extension:"]

/**
 * 判断当前 URL 是否匹配用户配置的排除模式。
 * 支持主机名通配（*.example.com）和路径通配（example.com/*）。
 */
function matchSite(hostname: string, pathname: string, pattern: string): boolean {
  const p = pattern.trim().toLowerCase()
  if (!p) return false

  // 模式包含路径：分别匹配主机名和路径
  const slashIdx = p.indexOf("/")
  if (slashIdx >= 0) {
    const hostPart = p.substring(0, slashIdx)
    const pathPart = p.substring(slashIdx)
    return matchHostname(hostname, hostPart) && matchPath(pathname, pathPart)
  }

  // 仅主机名模式
  return matchHostname(hostname, p)
}

/** 主机名匹配：支持 *.example.com 前缀通配。 */
function matchHostname(hostname: string, pattern: string): boolean {
  const h = hostname.toLowerCase()
  if (pattern.startsWith("*.")) {
    const base = pattern.substring(2)
    return h === base || h.endsWith("." + base)
  }
  return h === pattern
}

/** 路径匹配：支持 /* 后缀通配。 */
function matchPath(pathname: string, pattern: string): boolean {
  const path = pathname.toLowerCase()
  if (pattern === "/*") return true
  if (pattern.endsWith("/*")) {
    return path === pattern.substring(0, pattern.length - 1) || path.startsWith(pattern.substring(0, pattern.length - 1))
  }
  return path === pattern
}

interface PlaygroundState {
  isOpen: boolean
  sourceLang: Language
  targetLang: Language
  sourceText: string
  translatedText: string
  translating: boolean
}

// 单例状态：保证全局只有一个 Playground 实例
let playgroundInstance: Playground | null = null
let playgroundInstantiated = false

/**
 * 翻译 Playground：浮窗式翻译面板，可在任意网页使用。
 *
 * 特性：
 * - 单例模式（运行时守卫防止绕过 getInstance 创建实例）
 * - 可拖拽悬浮按钮 + 可折叠翻译面板
 * - 监听设置变化动态显示/隐藏
 * - 跟随系统/手动主题
 */
export class Playground {
  private state: PlaygroundState
  private container: HTMLElement | null = null
  private floatingBtn: HTMLElement | null = null
  private panel: HTMLElement | null = null
  private translationManager: TranslationManager | null = null
  private uiLanguage: UILanguage = "en"

  // 拖拽状态：dragStarted 用于区分点击与拖拽，避免拖拽结束时误触点击
  private dragOffset = { x: 0, y: 0 }
  private isDragging = false
  private dragStarted = false
  private dragStartPos = { x: 0, y: 0 }
  private boundOnDragMove: (e: MouseEvent) => void
  private boundOnDragEnd: () => void
  private boundOnKeyDown: (e: KeyboardEvent) => void
  // 系统主题监听（仅在 theme=system 时挂载）
  private systemThemeMediaQuery: MediaQueryList | null = null
  private systemThemeHandler: ((e: MediaQueryListEvent) => void) | null = null

  private constructor() {
    // 运行时守卫：防止外部通过 new Playground() 绕过 getInstance
    if (playgroundInstantiated) {
      throw new Error("Playground is a singleton. Use Playground.getInstance() instead.")
    }
    playgroundInstantiated = true

    this.state = {
      isOpen: false,
      sourceLang: "auto",
      targetLang: "en",
      sourceText: "",
      translatedText: "",
      translating: false,
    }
    this.boundOnDragMove = this.onDragMove.bind(this)
    this.boundOnDragEnd = this.onDragEnd.bind(this)
    this.boundOnKeyDown = this.onKeyDown.bind(this)
  }

  /** 获取单例实例。 */
  static getInstance(): Playground {
    if (!playgroundInstance) {
      playgroundInstance = new Playground()
    }
    return playgroundInstance
  }

  /** 当前页面协议是否允许显示 Playground。 */
  static isPageAllowed(): boolean {
    return !EXCLUDED_PROTOCOLS.some((p) => location.protocol.startsWith(p))
  }

  /** 当前页面是否被用户加入排除列表。 */
  static async isExcludedByUser(): Promise<boolean> {
    const settings = await getSettings()
    const sites = settings.playgroundExcludedSites
    if (!sites || sites.length === 0) return false
    const hostname = location.hostname
    const pathname = location.pathname
    return sites.some((pattern) => matchSite(hostname, pathname, pattern))
  }

  /** 注入翻译管理器（由 content script 在初始化时调用）。 */
  setTranslationManager(tm: TranslationManager): void {
    this.translationManager = tm
  }

  /** 初始化：读取设置，按需渲染并监听设置变化。 */
  async init(): Promise<void> {
    const settings = await getSettings()
    this.state.sourceLang = "auto"
    this.state.targetLang = settings.playgroundTargetLang || settings.siteLanguage
    this.uiLanguage = settings.uiLanguage

    if (!settings.playgroundEnabled) {
      // 即使未启用也监听设置变化，便于动态显示
      this.watchSettings()
      return
    }

    this.render()
    this.applyTheme(settings.theme)
    this.watchSettings()
  }

  /**
   * 监听 chrome.storage 中 app-settings 的变化。
   * 响应主题、启用状态、排除列表、目标语言、界面语言的变更。
   */
  private watchSettings(): void {
    storage.watch({
      "app-settings": (change) => {
        const newVal = change.newValue as { theme?: ThemeMode; playgroundEnabled?: boolean; playgroundExcludedSites?: string[]; playgroundTargetLang?: Language; uiLanguage?: UILanguage } | undefined
        if (newVal?.theme) {
          this.applyTheme(newVal.theme)
        }
        if (newVal?.playgroundEnabled !== undefined) {
          this.setEnabled(newVal.playgroundEnabled)
        }
        if (newVal?.playgroundExcludedSites !== undefined) {
          // 排除列表变化后重新判断当前页面是否应显示
          const sites = newVal.playgroundExcludedSites
          const hostname = location.hostname
          const pathname = location.pathname
          const excluded = sites.some((pattern: string) => matchSite(hostname, pathname, pattern))
          if (excluded && this.container) {
            this.setEnabled(false)
          } else if (!excluded && newVal.playgroundEnabled && !this.container) {
            this.setEnabled(true)
          }
        }
        if (newVal?.playgroundTargetLang && newVal.playgroundTargetLang !== this.state.targetLang) {
          this.state.targetLang = newVal.playgroundTargetLang
          if (this.panel) {
            const targetSelect = this.panel.querySelector(".lf-pg-target-lang") as HTMLSelectElement
            if (targetSelect) {
              targetSelect.value = newVal.playgroundTargetLang
            }
          }
        }
        if (newVal?.uiLanguage && newVal.uiLanguage !== this.uiLanguage) {
          // 界面语言变化：重建面板以更新所有 i18n 文本
          this.uiLanguage = newVal.uiLanguage
          if (this.panel && this.container) {
            this.panel.remove()
            this.panel = null
            this.renderPanel()
            if (this.state.isOpen) {
              this.panel!.style.display = "flex"
            }
          }
        }
      }
    })
  }

  /** 动态启用/禁用 Playground（用于设置变化时）。 */
  private setEnabled(enabled: boolean): void {
    if (enabled && !this.container) {
      this.render()
      const applyCurrentTheme = async () => {
        const settings = await getSettings()
        this.applyTheme(settings.theme)
      }
      applyCurrentTheme()
    } else if (!enabled && this.container) {
      document.removeEventListener("keydown", this.boundOnKeyDown)
      this.container.remove()
      this.container = null
      this.floatingBtn = null
      this.panel = null
      this.state.isOpen = false
    }
  }

  /** 应用主题：system 模式下监听 prefers-color-scheme 变化。 */
  private applyTheme(themeMode: ThemeMode): void {
    // 清理上一次的系统主题监听
    if (this.systemThemeMediaQuery && this.systemThemeHandler) {
      this.systemThemeMediaQuery.removeEventListener("change", this.systemThemeHandler)
      this.systemThemeMediaQuery = null
      this.systemThemeHandler = null
    }

    const theme = themeMode === "system"
      ? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
      : themeMode

    document.documentElement.classList.toggle("lf-dark", theme === "dark")

    if (themeMode === "system") {
      this.systemThemeMediaQuery = window.matchMedia("(prefers-color-scheme: dark)")
      this.systemThemeHandler = (e) => {
        document.documentElement.classList.toggle("lf-dark", e.matches)
      }
      this.systemThemeMediaQuery.addEventListener("change", this.systemThemeHandler)
    }
  }

  /** 渲染容器 + 悬浮按钮 + 面板。 */
  private render(): void {
    if (this.container) return

    this.container = document.createElement("div")
    this.container.className = "lf-pg-root"

    this.renderFloatingButton()
    this.renderPanel()

    document.body.appendChild(this.container)
    document.addEventListener("keydown", this.boundOnKeyDown)
  }

  /** 渲染右下角悬浮按钮（可拖拽）。 */
  private renderFloatingButton(): void {
    this.floatingBtn = document.createElement("div")
    this.floatingBtn.className = "lf-pg-fab"
    this.floatingBtn.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>`
    this.floatingBtn.title = t("playground.title", this.uiLanguage)

    // 默认位置：右下角各 24px
    this.floatingBtn.style.right = "24px"
    this.floatingBtn.style.bottom = "24px"

    // 拖拽支持
    this.floatingBtn.addEventListener("mousedown", (e) => this.onDragStart(e))

    // 点击切换面板（拖拽时不触发）
    this.floatingBtn.addEventListener("click", () => {
      if (!this.dragStarted) {
        this.togglePanel()
      }
    })

    this.container!.appendChild(this.floatingBtn)
  }

  /** 拖拽开始：记录初始偏移，绑定全局移动/结束事件。 */
  private onDragStart(e: MouseEvent): void {
    if (!this.floatingBtn) return
    this.isDragging = false
    this.dragStarted = false
    this.dragStartPos = { x: e.clientX, y: e.clientY }
    const rect = this.floatingBtn.getBoundingClientRect()
    this.dragOffset = {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    }
    document.addEventListener("mousemove", this.boundOnDragMove)
    document.addEventListener("mouseup", this.boundOnDragEnd)
    e.preventDefault()
  }

  /** 拖拽移动：移动距离超过 5px 才视为拖拽，避免误触。 */
  private onDragMove(e: MouseEvent): void {
    if (!this.floatingBtn) return
    const dx = Math.abs(e.clientX - this.dragStartPos.x)
    const dy = Math.abs(e.clientY - this.dragStartPos.y)
    if (!this.isDragging) {
      if (dx < 5 && dy < 5) return
      this.isDragging = true
      this.dragStarted = true
    }

    const x = e.clientX - this.dragOffset.x
    const y = e.clientY - this.dragOffset.y

    // 切换为 left/top 定位，清除 right/bottom
    this.floatingBtn.style.left = x + "px"
    this.floatingBtn.style.top = y + "px"
    this.floatingBtn.style.right = "auto"
    this.floatingBtn.style.bottom = "auto"
  }

  /** 拖拽结束：解绑事件，延迟重置 dragStarted 以避免触发 click。 */
  private onDragEnd(): void {
    this.isDragging = false
    document.removeEventListener("mousemove", this.boundOnDragMove)
    document.removeEventListener("mouseup", this.boundOnDragEnd)
    // 延迟重置：让 click 事件先触发并看到 dragStarted=true
    setTimeout(() => { this.dragStarted = false }, 0)
  }

  /** 切换面板显示/隐藏。 */
  private togglePanel(): void {
    this.state.isOpen = !this.state.isOpen
    if (this.panel) {
      this.panel.style.display = this.state.isOpen ? "flex" : "none"
    }
    if (this.floatingBtn) {
      this.floatingBtn.classList.toggle("lf-pg-fab-active", this.state.isOpen)
    }
  }

  /** 键盘事件：Esc 关闭面板。 */
  private onKeyDown(e: KeyboardEvent): void {
    if (e.key === "Escape" && this.state.isOpen) {
      this.togglePanel()
    }
  }

  /** 渲染翻译面板（含原文输入、翻译按钮、结果区、操作按钮）。 */
  private renderPanel(): void {
    this.panel = document.createElement("div")
    this.panel.className = "lf-pg-panel"
    this.panel.style.display = "none"

    this.panel.innerHTML = `
      <div class="lf-pg-header">
        <span class="lf-pg-title">${t("playground.title", this.uiLanguage)}</span>
        <button class="lf-pg-close" title="${t("playground.close", this.uiLanguage)}">✕</button>
      </div>
      <div class="lf-pg-body">
        <div class="lf-pg-section">
          <textarea class="lf-pg-textarea lf-pg-source" placeholder="${t("playground.placeholder", this.uiLanguage)}"></textarea>
        </div>
        <button class="lf-pg-translate-btn">${t("playground.translate", this.uiLanguage)}</button>
        <div class="lf-pg-section lf-pg-result-section">
          <div class="lf-pg-result lf-pg-result-text" data-placeholder="${t("playground.resultPlaceholder", this.uiLanguage)}"></div>
        </div>
        <div class="lf-pg-actions">
          <select class="lf-pg-lang-select lf-pg-target-lang"></select>
          <div class="lf-pg-actions-right">
            <button class="lf-pg-action-btn lf-pg-copy-btn" title="${t("playground.copyTitle", this.uiLanguage)}">${t("playground.copy", this.uiLanguage)}</button>
            <button class="lf-pg-action-btn lf-pg-clear-btn" title="${t("playground.clearTitle", this.uiLanguage)}">${t("playground.clear", this.uiLanguage)}</button>
          </div>
        </div>
      </div>
    `

    // 填充目标语言下拉（排除 auto）
    const targetSelect = this.panel.querySelector(".lf-pg-target-lang") as HTMLSelectElement

    for (const lang of SUPPORTED_LANGUAGES) {
      if (lang === "auto") continue
      const label = getLangLabel(lang)
      targetSelect.add(new Option(label, lang))
    }
    targetSelect.value = this.state.targetLang

    // 事件绑定
    this.panel.querySelector(".lf-pg-close")!.addEventListener("click", () => this.togglePanel())
    this.panel.querySelector(".lf-pg-translate-btn")!.addEventListener("click", () => this.translate())
    this.panel.querySelector(".lf-pg-copy-btn")!.addEventListener("click", () => this.copyResult())
    this.panel.querySelector(".lf-pg-clear-btn")!.addEventListener("click", () => this.clear())

    // 目标语言变化时持久化
    targetSelect.addEventListener("change", async () => {
      this.state.targetLang = targetSelect.value as Language
      await saveSettings({ playgroundTargetLang: this.state.targetLang })
    })

    const sourceTextarea = this.panel.querySelector(".lf-pg-source") as HTMLTextAreaElement
    sourceTextarea.addEventListener("input", () => {
      this.state.sourceText = sourceTextarea.value
    })

    // Ctrl/Cmd+Enter 触发翻译
    sourceTextarea.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault()
        this.translate()
      }
    })

    this.container!.appendChild(this.panel)
  }

  /** 执行翻译：通过 translateMarkdown 走 AST 翻译管线。 */
  private async translate(): Promise<void> {
    if (this.state.translating) return
    const text = this.state.sourceText.trim()
    if (!text) return

    if (!this.translationManager) {
      this.state.translatedText = t("playground.errorNotInit", this.uiLanguage)
      this.updateResult()
      return
    }

    this.state.translating = true
    this.updateTranslatingState()

    try {
      const target = this.state.targetLang
      const translated = await translateMarkdown(text, async (texts) => {
        const { translations } = await this.translationManager!.translateBatch(texts, target)
        return translations
      })

      this.state.translatedText = translated
      this.updateResult()
    } catch (err) {
      console.log("[LF] playground-translate-error: %s", err)
      this.state.translatedText = `${t("playground.errorFailed", this.uiLanguage)}${err}`
      this.updateResult()
    } finally {
      this.state.translating = false
      this.updateTranslatingState()
    }
  }

  /** 更新结果区显示。 */
  private updateResult(): void {
    if (!this.panel) return
    const resultDiv = this.panel.querySelector(".lf-pg-result-text") as HTMLDivElement
    resultDiv.textContent = this.state.translatedText
  }

  /** 更新翻译按钮的 loading 状态。 */
  private updateTranslatingState(): void {
    if (!this.panel) return
    const btn = this.panel.querySelector(".lf-pg-translate-btn") as HTMLButtonElement
    btn.disabled = this.state.translating
    btn.textContent = this.state.translating ? t("playground.translating", this.uiLanguage) : t("playground.translate", this.uiLanguage)
    btn.classList.toggle("lf-pg-translate-btn-loading", this.state.translating)
  }

  /** 复制译文到剪贴板，并短暂提示"已复制"。 */
  private async copyResult(): Promise<void> {
    if (!this.state.translatedText) return
    try {
      await navigator.clipboard.writeText(this.state.translatedText)
      const btn = this.panel!.querySelector(".lf-pg-copy-btn") as HTMLButtonElement
      const original = btn.textContent
      btn.textContent = t("playground.copied", this.uiLanguage)
      setTimeout(() => { btn.textContent = original }, 1500)
    } catch {
      console.log("[LF] playground-copy-failed")
    }
  }

  /** 清空原文与译文。 */
  private clear(): void {
    this.state.sourceText = ""
    this.state.translatedText = ""
    if (!this.panel) return
    const sourceTextarea = this.panel.querySelector(".lf-pg-source") as HTMLTextAreaElement
    const resultDiv = this.panel.querySelector(".lf-pg-result-text") as HTMLDivElement
    sourceTextarea.value = ""
    resultDiv.textContent = ""
  }

  /** 从外部填充原文（如选中网页文本后唤起），并自动展开面板。 */
  setSourceText(text: string): void {
    this.state.sourceText = text
    if (!this.panel) return
    const sourceTextarea = this.panel.querySelector(".lf-pg-source") as HTMLTextAreaElement
    sourceTextarea.value = text
    if (!this.state.isOpen) {
      this.togglePanel()
    }
  }
}
