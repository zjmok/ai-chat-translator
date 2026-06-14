import { useEffect, useState, useCallback } from "react"
import type { AppSettings, TranslationMode, AIProviderSettings } from "./storage/settings"
import { getSettings, saveSettings, getAIProviderSettings, saveAIProviderSettings } from "./storage/settings"
import type { Language } from "./providers/types"
import { fetchAIModels, testAIConnection } from "./providers/ai"

const LANGUAGES: { value: Language; label: string }[] = [
  { value: "auto", label: "自动检测" },
  { value: "zh", label: "中文" },
  { value: "zh-hant", label: "繁體中文" },
  { value: "yue", label: "粤语" },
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

const PROVIDERS = [
  { value: "edge", label: "Edge Translator" },
  { value: "google-free", label: "Google Free" },
  { value: "ai", label: "AI 翻译" },
]

function AISettingsModal({ onClose }: { onClose: () => void }) {
  const [settings, setSettings] = useState<AIProviderSettings>({ baseUrl: "", apiKey: "", model: "" })
  const [models, setModels] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null)
  const [showDropdown, setShowDropdown] = useState(false)
  const [customModel, setCustomModel] = useState(false)

  useEffect(() => {
    getAIProviderSettings().then(setSettings)
  }, [])

  const update = async (partial: Partial<AIProviderSettings>) => {
    const updated = { ...settings, ...partial }
    setSettings(updated)
    await saveAIProviderSettings(partial)
  }

  const handleFetchModels = useCallback(async () => {
    setLoading(true)
    setTestResult(null)
    try {
      const list = await fetchAIModels()
      setModels(list)
      setShowDropdown(true)
    } catch (e: any) {
      setTestResult({ ok: false, msg: e.message })
    } finally {
      setLoading(false)
    }
  }, [])

  const handleTest = useCallback(async () => {
    setTesting(true)
    setTestResult(null)
    try {
      const result = await testAIConnection()
      setTestResult({ ok: true, msg: `连接成功: ${result}` })
    } catch (e: any) {
      setTestResult({ ok: false, msg: e.message })
    } finally {
      setTesting(false)
    }
  }, [])

  const inputStyle: React.CSSProperties = {
    width: "100%",
    padding: "6px 8px",
    borderRadius: 4,
    border: "1px solid #ddd",
    fontSize: 13,
    boxSizing: "border-box",
  }

  const btnStyle: React.CSSProperties = {
    padding: "5px 10px",
    borderRadius: 4,
    border: "1px solid #ddd",
    background: "#f5f5f5",
    fontSize: 12,
    cursor: "pointer",
  }

  return (
    <div style={{
      position: "fixed", top: 0, left: 0, right: 0, bottom: 0,
      background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center",
      justifyContent: "center", zIndex: 99999,
    }} onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div style={{
        background: "#fff", borderRadius: 12, width: 440,
        boxShadow: "0 20px 60px rgba(0,0,0,0.3)",
        fontFamily: "system-ui, sans-serif",
      }}>
        <div style={{ padding: "12px 16px", borderBottom: "1px solid #e5e5e5", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: 15, fontWeight: 600 }}>AI 翻译设置</span>
          <button onClick={onClose} style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer", color: "#999" }}>&times;</button>
        </div>

        <div style={{ padding: "12px 16px" }}>
          <div style={{ marginBottom: 8 }}>
            <label style={{ display: "block", fontSize: 12, color: "#666", marginBottom: 4 }}>Base URL</label>
            <input
              value={settings.baseUrl}
              onChange={(e) => update({ baseUrl: e.target.value })}
              placeholder="https://api.openai.com"
              style={inputStyle}
            />
          </div>

          <div style={{ marginBottom: 8 }}>
            <label style={{ display: "block", fontSize: 12, color: "#666", marginBottom: 4 }}>API Key</label>
            <input
              type="password"
              value={settings.apiKey}
              onChange={(e) => update({ apiKey: e.target.value })}
              placeholder="sk-..."
              style={inputStyle}
            />
          </div>

          <div style={{ marginBottom: 8 }}>
            <div style={{ display: "flex", gap: 8, marginBottom: 4 }}>
              <label style={{ fontSize: 12, color: "#666", lineHeight: "28px" }}>Model</label>
              <button onClick={handleFetchModels} disabled={loading} style={{ ...btnStyle, marginLeft: "auto" }}>
                {loading ? "加载中..." : "拉取模型"}
              </button>
              <button onClick={() => { setCustomModel(!customModel); setShowDropdown(false) }} style={btnStyle}>
                {customModel ? "下拉选择" : "手动输入"}
              </button>
            </div>

            {customModel ? (
              <input
                value={settings.model}
                onChange={(e) => update({ model: e.target.value })}
                placeholder="输入模型 ID"
                style={inputStyle}
              />
            ) : (
              <div style={{ position: "relative" }}>
                <select
                  value={settings.model}
                  onChange={(e) => update({ model: e.target.value })}
                  style={{ ...inputStyle, appearance: "auto" }}
                >
                  <option value="">-- 选择模型 --</option>
                  {(models.length > 0 ? models : (settings.model ? [settings.model] : [])).map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
            <button onClick={handleTest} disabled={testing} style={{ ...btnStyle, background: "#4a9eff", color: "#fff", border: "1px solid #4a9eff" }}>
              {testing ? "测试中..." : "测试连接"}
            </button>
            {testResult && (
              <span style={{
                fontSize: 12,
                color: testResult.ok ? "#22c55e" : "#ef4444",
              }}>
                {testResult.msg.length > 30 ? testResult.msg.substring(0, 30) + "..." : testResult.msg}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function IndexPopup() {
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [showAISettings, setShowAISettings] = useState(false)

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
    <div style={{ width: 360, padding: 16, fontFamily: "system-ui, sans-serif" }}>
      <h2 style={{ margin: "0 0 16px 0", fontSize: 18 }}>AI Chat Translator</h2>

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

      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        <div style={{ flex: 1 }}>
          <label style={{ display: "block", fontSize: 12, color: "#666", marginBottom: 4 }}>
            输出翻译语言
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
            模型输入语言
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
        <div style={{ display: "flex", gap: 6 }}>
          <select
            value={settings.provider}
            onChange={(e) => update({ provider: e.target.value })}
            style={{ flex: 1, padding: 6, borderRadius: 4, border: "1px solid #ddd" }}>
            {PROVIDERS.map((p) => (
              <option key={p.value} value={p.value}>{p.label}</option>
            ))}
          </select>
          {settings.provider === "ai" && (
            <button
              onClick={() => setShowAISettings(true)}
              style={{
                padding: "6px 12px", borderRadius: 4, border: "1px solid #4a9eff",
                background: "#4a9eff", color: "#fff", fontSize: 12, cursor: "pointer",
              }}
            >
              设置
            </button>
          )}
        </div>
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

      <div style={{ marginBottom: 12 }}>
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
          <input
            type="checkbox"
            checked={settings.translateVariants}
            onChange={(e) => update({ translateVariants: e.target.checked })}
          />
          翻译语言变体（简体/繁体/粤语之间互相翻译）
        </label>
      </div>

      {showAISettings && <AISettingsModal onClose={() => setShowAISettings(false)} />}
    </div>
  )
}

export default IndexPopup
