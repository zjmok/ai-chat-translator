import { useEffect, useState } from "react"
import type { AppSettings, TranslationMode, DisplayMode } from "./storage/settings"
import { getSettings, saveSettings } from "./storage/settings"
import type { Language } from "./providers/types"

const LANGUAGES: { value: Language; label: string }[] = [
  { value: "auto", label: "自动检测" },
  { value: "zh", label: "中文" },
  { value: "en", label: "English" },
  { value: "ja", label: "日本語" },
  { value: "ko", label: "한국어" },
  { value: "de", label: "Deutsch" },
  { value: "fr", label: "Français" },
  { value: "es", label: "Español" },
  { value: "ru", label: "Русский" },
  { value: "pt", label: "Português" },
]

const TRANSLATION_MODES: { value: TranslationMode; label: string }[] = [
  { value: "auto", label: "自动模式" },
  { value: "semi-auto", label: "半自动模式" },
  { value: "off", label: "关闭" },
]

const DISPLAY_MODES: { value: DisplayMode; label: string }[] = [
  { value: "compact", label: "简洁模式" },
  { value: "expanded", label: "展开模式" },
  { value: "bilingual", label: "双语模式" },
]

const PROVIDERS = [
  { value: "google-free", label: "Google Free" },
  { value: "edge", label: "Edge Translator" },
]

function IndexPopup() {
  const [settings, setSettings] = useState<AppSettings | null>(null)

  useEffect(() => {
    getSettings().then(setSettings)
  }, [])

  if (!settings) {
    return <div style={{ padding: 16 }}>Loading...</div>
  }

  const update = async (partial: Partial<AppSettings>) => {
    const updated = { ...settings, ...partial }
    setSettings(updated)
    await saveSettings(partial)
  }

  return (
    <div style={{ width: 320, padding: 16, fontFamily: "system-ui, sans-serif" }}>
      <h2 style={{ margin: "0 0 16px 0", fontSize: 18 }}>🌐 Lingua Flow</h2>

      <div style={{ marginBottom: 12 }}>
        <label style={{ display: "block", fontSize: 12, color: "#666", marginBottom: 4 }}>
          翻译模式
        </label>
        <select
          value={settings.translationMode}
          onChange={(e) => update({ translationMode: e.target.value as TranslationMode })}
          style={{ width: "100%", padding: 6, borderRadius: 4, border: "1px solid #ddd" }}>
          {TRANSLATION_MODES.map((m) => (
            <option key={m.value} value={m.value}>{m.label}</option>
          ))}
        </select>
      </div>

      <div style={{ marginBottom: 12 }}>
        <label style={{ display: "block", fontSize: 12, color: "#666", marginBottom: 4 }}>
          显示模式
        </label>
        <select
          value={settings.displayMode}
          onChange={(e) => update({ displayMode: e.target.value as DisplayMode })}
          style={{ width: "100%", padding: 6, borderRadius: 4, border: "1px solid #ddd" }}>
          {DISPLAY_MODES.map((m) => (
            <option key={m.value} value={m.value}>{m.label}</option>
          ))}
        </select>
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        <div style={{ flex: 1 }}>
          <label style={{ display: "block", fontSize: 12, color: "#666", marginBottom: 4 }}>
            我的语言
          </label>
          <select
            value={settings.nativeLanguage}
            onChange={(e) => update({ nativeLanguage: e.target.value as Language })}
            style={{ width: "100%", padding: 6, borderRadius: 4, border: "1px solid #ddd" }}>
            {LANGUAGES.filter((l) => l.value !== "auto").map((l) => (
              <option key={l.value} value={l.value}>{l.label}</option>
            ))}
          </select>
        </div>
        <div style={{ flex: 1 }}>
          <label style={{ display: "block", fontSize: 12, color: "#666", marginBottom: 4 }}>
            网站语言
          </label>
          <select
            value={settings.siteLanguage}
            onChange={(e) => update({ siteLanguage: e.target.value as Language })}
            style={{ width: "100%", padding: 6, borderRadius: 4, border: "1px solid #ddd" }}>
            {LANGUAGES.filter((l) => l.value !== "auto").map((l) => (
              <option key={l.value} value={l.value}>{l.label}</option>
            ))}
          </select>
        </div>
      </div>

      <div style={{ marginBottom: 12 }}>
        <label style={{ display: "block", fontSize: 12, color: "#666", marginBottom: 4 }}>
          翻译引擎
        </label>
        <select
          value={settings.provider}
          onChange={(e) => update({ provider: e.target.value })}
          style={{ width: "100%", padding: 6, borderRadius: 4, border: "1px solid #ddd" }}>
          {PROVIDERS.map((p) => (
            <option key={p.value} value={p.value}>{p.label}</option>
          ))}
        </select>
      </div>

      <div style={{ marginBottom: 12 }}>
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
          <input
            type="checkbox"
            checked={settings.fallbackEnabled}
            onChange={(e) => update({ fallbackEnabled: e.target.checked })}
          />
          自动降级到备用引擎
        </label>
      </div>
    </div>
  )
}

export default IndexPopup
