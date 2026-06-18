/**
 * 主题管理。
 *
 * 将用户选择的主题（系统/浅色/深色）应用到扩展 UI，
 * 并可选接管站点主题。
 */
import type { SiteAdapter } from "../adapters/types"
import type { ThemeMode } from "../storage/settings"
import { ctx } from "./context"

let unobserveTheme: (() => void) | null = null
let systemThemeMediaQuery: MediaQueryList | null = null
let systemThemeHandler: ((e: MediaQueryListEvent) => void) | null = null
let currentThemeMode: ThemeMode = "system"
let currentTakeOverSiteTheme: boolean = true

function getSystemTheme(): "light" | "dark" {
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
}

export function applyTheme(themeMode: ThemeMode, takeOverSiteTheme: boolean = true): void {
  currentThemeMode = themeMode
  currentTakeOverSiteTheme = takeOverSiteTheme

  // 清理上一次的系统主题监听
  if (systemThemeMediaQuery && systemThemeHandler) {
    systemThemeMediaQuery.removeEventListener("change", systemThemeHandler)
    systemThemeMediaQuery = null
    systemThemeHandler = null
  }

  // 清理上一次的站点主题监听
  if (unobserveTheme) {
    unobserveTheme()
    unobserveTheme = null
  }

  const theme = themeMode === "system" ? getSystemTheme() : themeMode

  document.documentElement.classList.toggle("lf-dark", theme === "dark")

  const adapter = ctx.adapter
  if (takeOverSiteTheme && adapter?.setTheme) {
    adapter.setTheme(theme)
  }

  // 系统主题模式下，监听系统主题变化实时同步
  if (themeMode === "system") {
    systemThemeMediaQuery = window.matchMedia("(prefers-color-scheme: dark)")
    systemThemeHandler = (e: MediaQueryListEvent) => {
      const newTheme = e.matches ? "dark" : "light"
      console.log("[LF] theme-system-change: new=%s", newTheme)
      document.documentElement.classList.toggle("lf-dark", e.matches)
      if (currentTakeOverSiteTheme) {
        adapter?.setTheme?.(newTheme)
      }
    }
    systemThemeMediaQuery.addEventListener("change", systemThemeHandler)
  }

  // 接管站点主题时，监听站点主题变化并强制覆盖回期望主题
  if (takeOverSiteTheme && adapter?.observeTheme) {
    unobserveTheme = adapter.observeTheme((siteTheme) => {
      const expectedTheme = currentThemeMode === "system" ? getSystemTheme() : currentThemeMode
      if (siteTheme !== expectedTheme) {
        console.log("[LF] theme-override-detected: site=%s expected=%s reapplying", siteTheme, expectedTheme)
        adapter?.setTheme?.(expectedTheme)
        document.documentElement.classList.toggle("lf-dark", expectedTheme === "dark")
      }
    })
  }
}
