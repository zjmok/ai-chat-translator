import { useEffect, useState, useCallback, useRef } from "react"
import type { AppSettings, TranslationMode, ThemeMode, AIProviderSettings, UniversalHTTPSettings } from "./storage/settings"
import { getSettings, saveSettings, getAIProviderSettings, saveAIProviderSettings, getUniversalHTTPSettings, saveUniversalHTTPSettings, DEFAULT_AI_PROMPT_TEMPLATE, DEFAULT_UNIVERSAL_HTTP_SETTINGS } from "./storage/settings"
import type { Language } from "./providers/types"
import { fetchOpenAIApiModels, testOpenAIApiConnection } from "./providers/openai-api"

const LANGUAGES: { value: Language; label: string }[] = [
  { value: "auto", label: "自动检测" },
  { value: "zh", label: "简体中文" },
  { value: "zh-hant", label: "繁體中文" },
  { value: "yue", label: "粤语 (HK)" },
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
  { value: "edge", label: "Edge 翻译" },
  { value: "google", label: "Google 翻译" },
  { value: "openai-api", label: "OpenAI API" },
  { value: "universal-http", label: "自定义 HTTP" },
]

const THEMES = [
  { value: "system", label: "跟随系统" },
  { value: "light", label: "浅色模式" },
  { value: "dark", label: "深色模式" },
]

function AISettingsModal({ onClose, theme }: { onClose: () => void; theme: ThemeMode }) {
  const [settings, setSettings] = useState<AIProviderSettings>({ baseUrl: "", apiKey: "", model: "", promptTemplate: DEFAULT_AI_PROMPT_TEMPLATE })
  const [models, setModels] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null)
  const [showDropdown, setShowDropdown] = useState(false)
  const [customModel, setCustomModel] = useState(false)
  const [showAdvanced, setShowAdvanced] = useState(false)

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
      const list = await fetchOpenAIApiModels()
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
      const result = await testOpenAIApiConnection()
      setTestResult({ ok: true, msg: `连接成功: ${result}` })
    } catch (e: any) {
      setTestResult({ ok: false, msg: e.message })
    } finally {
      setTesting(false)
    }
  }, [])

  const isDark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches)
  const bgColor = isDark ? "#1e1e1e" : "#fff"
  const textColor = isDark ? "#e0e0e0" : "#333"
  const borderColor = isDark ? "#404040" : "#ddd"
  const labelColor = isDark ? "#aaa" : "#666"
  const mutedColor = isDark ? "#888" : "#999"
  const inputBg = isDark ? "#2a2a2a" : "#fff"
  const btnBg = isDark ? "#333" : "#f5f5f5"

  const inputStyle: React.CSSProperties = {
    width: "100%",
    padding: "6px 8px",
    borderRadius: 4,
    border: `1px solid ${borderColor}`,
    fontSize: 13,
    boxSizing: "border-box",
    background: inputBg,
    color: textColor,
  }

  const btnStyle: React.CSSProperties = {
    padding: "5px 10px",
    borderRadius: 4,
    border: `1px solid ${borderColor}`,
    background: btnBg,
    fontSize: 12,
    cursor: "pointer",
    color: textColor,
  }

  return (
    <div style={{
      position: "fixed", top: 0, left: 0, right: 0, bottom: 0,
      background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center",
      justifyContent: "center", zIndex: 99999,
    }} onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div style={{
        background: bgColor, borderRadius: 12, width: 440, maxHeight: "90vh",
        boxShadow: "0 20px 60px rgba(0,0,0,0.3)",
        fontFamily: "system-ui, sans-serif",
        display: "flex", flexDirection: "column",
      }}>
        <div style={{ padding: "12px 16px", borderBottom: `1px solid ${borderColor}`, display: "flex", justifyContent: "space-between", alignItems: "center", flexShrink: 0 }}>
          <span style={{ fontSize: 15, fontWeight: 600, color: textColor }}>OpenAI API 设置</span>
          <button onClick={onClose} style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer", color: mutedColor }}>&times;</button>
        </div>

        <div style={{ padding: "12px 16px", overflowY: "auto", flex: 1 }}>
          <div style={{ marginBottom: 8 }}>
            <label style={{ display: "block", fontSize: 12, color: labelColor, marginBottom: 4 }}>Base URL</label>
            <input
              value={settings.baseUrl}
              onChange={(e) => update({ baseUrl: e.target.value })}
              placeholder="https://api.openai.com"
              style={inputStyle}
            />
          </div>

          <div style={{ marginBottom: 8 }}>
            <label style={{ display: "block", fontSize: 12, color: labelColor, marginBottom: 4 }}>API Key</label>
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
              <label style={{ fontSize: 12, color: labelColor, lineHeight: "28px" }}>Model</label>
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

          <div style={{ marginBottom: 8 }}>
            <button onClick={() => setShowAdvanced(!showAdvanced)} style={{ ...btnStyle, marginBottom: 4 }}>
              {showAdvanced ? "收起高级设置" : "展开高级设置"}
            </button>
          </div>

          {showAdvanced && (
            <div style={{ marginBottom: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                <label style={{ fontSize: 12, color: labelColor }}>提示词模板</label>
                <button onClick={() => update({ promptTemplate: DEFAULT_AI_PROMPT_TEMPLATE })} style={{ ...btnStyle, fontSize: 11, padding: "2px 8px" }}>
                  重置
                </button>
              </div>
              <textarea
                value={settings.promptTemplate}
                onChange={(e) => update({ promptTemplate: e.target.value })}
                style={{ ...inputStyle, minHeight: 80, resize: "vertical", fontFamily: "monospace", fontSize: 12 }}
              />
                  <div style={{ fontSize: 11, color: mutedColor, marginTop: 4, lineHeight: 1.5 }}>
                  可用变量: {"{{text}}"} 原文, {"{{targetLang}}"} 目标语言
                  </div>
            </div>
          )}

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

function UniversalHTTPSettingsModal({ onClose, theme }: { onClose: () => void; theme: ThemeMode }) {
  const [settings, setSettings] = useState<UniversalHTTPSettings>({
    url: "", method: "POST",
    headers: '{\n  "Content-Type": "application/json"\n}',
    bodyTemplate: '{\n  "text": "{{text}}",\n  "source": "{{sourceLang}}",\n  "target": "{{targetLang}}"\n}',
    responsePath: "",
  })
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null)
  const [showResponseHelp, setShowResponseHelp] = useState(false)

  useEffect(() => {
    getUniversalHTTPSettings().then(setSettings)
  }, [])

  const update = async (partial: Partial<UniversalHTTPSettings>) => {
    const updated = { ...settings, ...partial }
    setSettings(updated)
    await saveUniversalHTTPSettings(partial)
  }

  const handleTest = useCallback(async () => {
    setTesting(true)
    setTestResult(null)
    try {
      const { testUniversalHTTPConnection } = await import("./providers/universal-http")
      const result = await testUniversalHTTPConnection()
      setTestResult({ ok: true, msg: `成功: ${result}` })
    } catch (e: any) {
      setTestResult({ ok: false, msg: e.message })
    } finally {
      setTesting(false)
    }
  }, [settings])

  const isDark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches)
  const bgColor = isDark ? "#1e1e1e" : "#fff"
  const textColor = isDark ? "#e0e0e0" : "#333"
  const borderColor = isDark ? "#404040" : "#ddd"
  const labelColor = isDark ? "#aaa" : "#666"
  const mutedColor = isDark ? "#888" : "#999"
  const inputBg = isDark ? "#2a2a2a" : "#fff"
  const btnBg = isDark ? "#333" : "#f5f5f5"

  const inputStyle: React.CSSProperties = {
    width: "100%", padding: "6px 8px", borderRadius: 4,
    border: `1px solid ${borderColor}`, fontSize: 13,
    boxSizing: "border-box", background: inputBg, color: textColor,
  }

  const textareaStyle: React.CSSProperties = {
    ...inputStyle, minHeight: 60, resize: "vertical",
    fontFamily: "monospace", fontSize: 12,
  }

  const btnStyle: React.CSSProperties = {
    padding: "5px 10px", borderRadius: 4,
    border: `1px solid ${borderColor}`, background: btnBg,
    fontSize: 12, cursor: "pointer", color: textColor,
  }

  return (
    <div style={{
      position: "fixed", top: 0, left: 0, right: 0, bottom: 0,
      background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center",
      justifyContent: "center", zIndex: 99999,
    }} onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div style={{
        background: bgColor, borderRadius: 12, width: 480, maxHeight: "90vh",
        boxShadow: "0 20px 60px rgba(0,0,0,0.3)", fontFamily: "system-ui, sans-serif",
        display: "flex", flexDirection: "column",
      }}>
        <div style={{ padding: "12px 16px", borderBottom: `1px solid ${borderColor}`, display: "flex", justifyContent: "space-between", alignItems: "center", flexShrink: 0 }}>
          <span style={{ fontSize: 15, fontWeight: 600, color: textColor }}>自定义 HTTP 设置</span>
          <button onClick={onClose} style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer", color: mutedColor }}>&times;</button>
        </div>

        <div style={{ padding: "12px 16px", overflowY: "auto", flex: 1 }}>
          <div style={{
            background: isDark ? "#3a3000" : "#fff8d6", border: `1px solid ${isDark ? "#665500" : "#f0d94e"}`,
            borderRadius: 6, padding: "8px 10px", marginBottom: 12, fontSize: 12, color: isDark ? "#f0d94e" : "#8a6d00",
            lineHeight: 1.5,
          }}>
            不知道如何填写? 把
            <a
              href="https://github.com/zjmok/ai-chat-translator/blob/main/skills/translation-engine-config/SKILL.md"
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: isDark ? "#ffd700" : "#c49b00", fontWeight: 600, textDecoration: "underline", cursor: "pointer" }}
            > skill </a>
            丢给 AI, 然后再把翻译 API 文档、接口说明、curl 示例、请求/响应 JSON 示例、其它代码示例中的任意一种丢给 AI
          </div>
          <div style={{ marginBottom: 8 }}>
            <label style={{ display: "block", fontSize: 12, color: labelColor, marginBottom: 4 }}>API URL</label>
            <input
              value={settings.url}
              onChange={(e) => update({ url: e.target.value })}
              placeholder="https://api.example.com/translate"
              style={inputStyle}
            />
          </div>

          <>
              <div style={{ marginBottom: 8 }}>
                <label style={{ display: "block", fontSize: 12, color: labelColor, marginBottom: 4 }}>HTTP Method</label>
                <select
                  value={settings.method}
                  onChange={(e) => update({ method: e.target.value })}
                  style={{ ...inputStyle, appearance: "auto" }}
                >
                  <option value="POST">POST</option>
                  <option value="GET">GET</option>
                  <option value="PUT">PUT</option>
                </select>
              </div>

              <div style={{ marginBottom: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                  <label style={{ fontSize: 12, color: labelColor }}>Headers (JSON)</label>
                  <button onClick={() => update({ headers: DEFAULT_UNIVERSAL_HTTP_SETTINGS.headers })} style={{ ...btnStyle, fontSize: 11, padding: "2px 8px" }}>
                    重置
                  </button>
                </div>
                <textarea
                  value={settings.headers}
                  onChange={(e) => update({ headers: e.target.value })}
                  style={textareaStyle}
                />
              </div>

              <div style={{ marginBottom: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                  <label style={{ fontSize: 12, color: labelColor }}>Body Template (JSON)</label>
                  <button onClick={() => update({ bodyTemplate: DEFAULT_UNIVERSAL_HTTP_SETTINGS.bodyTemplate })} style={{ ...btnStyle, fontSize: 11, padding: "2px 8px" }}>
                    重置
                  </button>
                </div>
                <textarea
                  value={settings.bodyTemplate}
                  onChange={(e) => update({ bodyTemplate: e.target.value })}
                  style={{ ...textareaStyle, minHeight: 80 }}
                />
                 <div style={{ fontSize: 11, color: mutedColor, marginTop: 2 }}>
                  可用变量: {"{{text}}"} 原文, {"{{targetLang}}"} 目标语言
                </div>
              </div>

              <div style={{ marginBottom: 8 }}>
                <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12, color: labelColor, marginBottom: 4 }}>
                  Response Path
                  <span
                    onClick={() => setShowResponseHelp(true)}
                    style={{
                      display: "inline-flex", alignItems: "center", justifyContent: "center",
                      width: 12, height: 12, borderRadius: "50%", border: `1px solid ${mutedColor}`,
                      fontSize: 9, lineHeight: "10px", cursor: "pointer", color: mutedColor,
                      fontWeight: 600,
                    }}
                    title="查看响应示例"
                  >?</span>
                </label>
                <input
                  value={settings.responsePath}
                  onChange={(e) => update({ responsePath: e.target.value })}
                  placeholder="data.translation"
                  style={inputStyle}
                />
                <div style={{ fontSize: 11, color: mutedColor, marginTop: 2 }}>
                  JSON 响应中翻译结果的路径，如: translation / choices[0].message.content / data[0].translatedText
                </div>
              </div>
            </>

          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
            <button onClick={handleTest} disabled={testing} style={{ ...btnStyle, background: "#4a9eff", color: "#fff", border: "1px solid #4a9eff" }}>
              {testing ? "测试中..." : "测试连接"}
            </button>
            {testResult && (
              <span style={{
                fontSize: 12,
                color: testResult.ok ? "#22c55e" : "#ef4444",
                wordBreak: "break-all",
              }}>
                {testResult.msg.length > 50 ? testResult.msg.substring(0, 50) + "..." : testResult.msg}
              </span>
            )}
          </div>

          {showResponseHelp && (
            <div style={{
              position: "fixed", top: 0, left: 0, right: 0, bottom: 0,
              background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center",
              justifyContent: "center", zIndex: 99999,
            }} onClick={(e) => { if (e.target === e.currentTarget) setShowResponseHelp(false) }}>
              <div style={{
                background: bgColor, borderRadius: 12, width: 440, maxHeight: "80vh", overflow: "auto",
                boxShadow: "0 20px 60px rgba(0,0,0,0.3)", fontFamily: "monospace", fontSize: 12, padding: 20, color: textColor,
              }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                  <span style={{ fontSize: 15, fontWeight: 600 }}>Response Path 示例</span>
                  <button onClick={() => setShowResponseHelp(false)} style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer", color: mutedColor }}>&times;</button>
                </div>

                <div style={{ marginBottom: 16 }}>
                  <div style={{ fontWeight: 600, marginBottom: 6, color: "#4a9eff" }}>阿里云 (DashScope Qwen-MT)</div>
                  <div style={{ background: inputBg, borderRadius: 6, padding: 10, marginBottom: 6 }}>
                    <div style={{ color: mutedColor, marginBottom: 4 }}>响应结构:</div>
                    {`{
  "output": {
    "choices": [
      { "message": { "content": "你好" } }
    ]
  }
}`}
                  </div>
                  <div style={{ display: "flex", gap: 4 }}>
                    <span style={{ color: mutedColor }}>Response Path:</span>
                    <span style={{ color: "#22c55e", fontWeight: 600 }}>output.choices[0].message.content</span>
                  </div>
                </div>

                <div style={{ marginBottom: 8 }}>
                  <div style={{ fontWeight: 600, marginBottom: 6, color: "#4a9eff" }}>Edge (微软翻译)</div>
                  <div style={{ background: inputBg, borderRadius: 6, padding: 10, marginBottom: 6 }}>
                    <div style={{ color: mutedColor, marginBottom: 4 }}>响应结构:</div>
                    {`[
  { "translations": [{ "text": "Hello" }] }
]`}
                  </div>
                  <div style={{ display: "flex", gap: 4 }}>
                    <span style={{ color: mutedColor }}>Response Path:</span>
                    <span style={{ color: "#22c55e", fontWeight: 600 }}>[0].translations[0].text</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function PlaygroundExcludedSitesModal({ onClose, theme }: { onClose: () => void; theme: ThemeMode }) {
  const [sites, setSites] = useState<string[]>([])
  const [inputValue, setInputValue] = useState("")
  const [currentTabPattern, setCurrentTabPattern] = useState<string | null>(null)
  const [hint, setHint] = useState<string | null>(null)

  useEffect(() => {
    getSettings().then((s) => setSites(s.playgroundExcludedSites || []))
    detectCurrentTabSite()
  }, [])

  const detectCurrentTabSite = async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
      if (!tab?.url) return
      const url = new URL(tab.url)
      const protocol = url.protocol
      if (["chrome:", "edge:", "about:", "chrome-extension:"].some((p) => protocol.startsWith(p))) return
      const hostname = url.hostname
      if (!hostname) return
      setCurrentTabPattern(hostnameToPattern(hostname))
    } catch {}
  }

  const hostnameToPattern = (hostname: string): string => {
    // IP address (v4 or v6) — no wildcard
    const isIPv4 = /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)
    const isIPv6 = hostname.includes(":") || hostname === "localhost"
    if (isIPv4 || isIPv6) return hostname
    // Regular domain: use *.baseDomain
    const parts = hostname.split(".")
    if (parts.length <= 2) return `*.${hostname}`
    // e.g. chat.openai.com → *.openai.com
    return `*.${parts.slice(-2).join(".")}`
  }

  const isDark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches)
  const bgColor = isDark ? "#1e1e1e" : "#fff"
  const textColor = isDark ? "#e0e0e0" : "#333"
  const borderColor = isDark ? "#404040" : "#ddd"
  const labelColor = isDark ? "#aaa" : "#666"
  const mutedColor = isDark ? "#888" : "#999"
  const inputBg = isDark ? "#2a2a2a" : "#fff"
  const tagBg = isDark ? "#333" : "#f0f0f0"
  const btnBg = isDark ? "#333" : "#f5f5f5"
  const warnBg = isDark ? "#3a3000" : "#fff8d6"
  const warnBorder = isDark ? "#665500" : "#f0d94e"
  const warnText = isDark ? "#f0d94e" : "#8a6d00"

  const showHint = (msg: string) => {
    setHint(msg)
    setTimeout(() => setHint(null), 3000)
  }

  const addSite = async (value?: string) => {
    const val = (value ?? inputValue).trim().toLowerCase()
    if (!val) return
    if (sites.includes(val)) {
      showHint(`"${val}" 已在排除列表中`)
      return
    }
    const updated = [...sites, val]
    setSites(updated)
    setInputValue("")
    await saveSettings({ playgroundExcludedSites: updated })
  }

  const addCurrentSite = async () => {
    if (!currentTabPattern) return
    await addSite(currentTabPattern)
  }

  const removeSite = async (site: string) => {
    const updated = sites.filter((s) => s !== site)
    setSites(updated)
    await saveSettings({ playgroundExcludedSites: updated })
  }

  const btnStyle: React.CSSProperties = {
    padding: "6px 12px", borderRadius: 4, border: `1px solid ${borderColor}`,
    background: btnBg, fontSize: 12, cursor: "pointer", color: textColor,
  }

  return (
    <div style={{
      position: "fixed", top: 0, left: 0, right: 0, bottom: 0,
      background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center",
      justifyContent: "center", zIndex: 99999,
    }} onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div style={{
        background: bgColor, borderRadius: 12, width: 360, maxHeight: "90vh",
        boxShadow: "0 20px 60px rgba(0,0,0,0.3)",
        fontFamily: "system-ui, sans-serif",
        display: "flex", flexDirection: "column",
      }}>
        <div style={{ padding: "12px 16px", borderBottom: `1px solid ${borderColor}`, display: "flex", justifyContent: "space-between", alignItems: "center", flexShrink: 0 }}>
          <span style={{ fontSize: 15, fontWeight: 600, color: textColor }}>Playground 排除网站</span>
          <button onClick={onClose} style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer", color: mutedColor }}>&times;</button>
        </div>
        <div style={{ padding: "12px 16px", overflowY: "auto", flex: 1 }}>
          {hint && (
            <div style={{
              background: warnBg, border: `1px solid ${warnBorder}`, borderRadius: 6,
              padding: "6px 10px", marginBottom: 10, fontSize: 12, color: warnText,
            }}>{hint}</div>
          )}
          {sites.length > 0 && (
            <div style={{ marginBottom: 12 }}>
              <label style={{ display: "block", fontSize: 12, color: labelColor, marginBottom: 6 }}>已排除网站</label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {sites.map((site) => (
                  <span key={site} style={{
                    display: "inline-flex", alignItems: "center", gap: 4,
                    padding: "4px 8px", borderRadius: 4, background: tagBg, fontSize: 12, color: textColor,
                  }}>
                    {site}
                    <button onClick={() => removeSite(site)} style={{
                      background: "none", border: "none", cursor: "pointer", color: mutedColor,
                      fontSize: 14, padding: 0, lineHeight: 1,
                    }}>&times;</button>
                  </span>
                ))}
              </div>
            </div>
          )}
          <div style={{ marginBottom: 10 }}>
            <label style={{ display: "block", fontSize: 12, color: labelColor, marginBottom: 4 }}>添加排除网站</label>
            <div style={{ display: "flex", gap: 6 }}>
              <input
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") addSite() }}
                placeholder="*.example.com"
                style={{
                  flex: 1, padding: "6px 8px", borderRadius: 4,
                  border: `1px solid ${borderColor}`, fontSize: 13,
                  boxSizing: "border-box", background: inputBg, color: textColor,
                }}
              />
              <button onClick={() => addSite()} style={{
                padding: "6px 12px", borderRadius: 4, border: `1px solid ${borderColor}`,
                background: "#4a9eff", color: "#fff", fontSize: 12, cursor: "pointer",
              }}>添加</button>
            </div>
          </div>
          {currentTabPattern && (
            <div style={{ marginBottom: 8 }}>
              <button onClick={addCurrentSite} style={{
                ...btnStyle,
                width: "100%", textAlign: "center" as const,
                background: isDark ? "#2a2a2a" : "#f8f8f8",
              }}>
                添加当前网站: {currentTabPattern}
              </button>
            </div>
          )}
          <div style={{ fontSize: 11, color: mutedColor, marginTop: 4, lineHeight: 1.6 }}>
            支持 * 通配符，如 *.example.com 或 example.com/*<br />
            内置忽略：chrome: / edge: / about: / chrome-extension:
          </div>
        </div>
      </div>
    </div>
  )
}

function IndexPopup() {
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [showAISettings, setShowAISettings] = useState(false)
  const [showUniversalHTTPSettings, setShowUniversalHTTPSettings] = useState(false)
  const [showPlaygroundExcludedSites, setShowPlaygroundExcludedSites] = useState(false)
  const [showThemeMenu, setShowThemeMenu] = useState(false)
  const [showSettingsMenu, setShowSettingsMenu] = useState(false)
  const [aiConfigured, setAiConfigured] = useState(false)
  const [universalHttpConfigured, setUniversalHttpConfigured] = useState(false)
  const themeMenuRef = useRef<HTMLDivElement>(null)
  const settingsMenuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    getSettings().then(setSettings)
  }, [])

  useEffect(() => {
    getAIProviderSettings().then((s) => {
      setAiConfigured(!!(s.baseUrl && s.apiKey && s.model))
    })
    getUniversalHTTPSettings().then((s) => {
      setUniversalHttpConfigured(!!s.url)
    })
  }, [showAISettings, showUniversalHTTPSettings])

  // Close menus when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (themeMenuRef.current && !themeMenuRef.current.contains(e.target as Node)) {
        setShowThemeMenu(false)
      }
      if (settingsMenuRef.current && !settingsMenuRef.current.contains(e.target as Node)) {
        setShowSettingsMenu(false)
      }
    }
    document.addEventListener("mousedown", handleClickOutside)
    return () => document.removeEventListener("mousedown", handleClickOutside)
  }, [])

  if (!settings) {
    return <div style={{ padding: 16 }}>Loading...</div>
  }

  const update = async (partial: Partial<AppSettings>) => {
    const updated = { ...settings, ...partial }
    setSettings(updated)
    await saveSettings(partial)
  }

  const getThemeIcon = (theme: ThemeMode) => {
    switch (theme) {
      case "system": return "💻"
      case "light": return "☀️"
      case "dark": return "🌙"
    }
  }

  const isPopupDark = settings.theme === "dark" || (settings.theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches)
  const mutedColor = isPopupDark ? "#888" : "#999"

  const getThemeBg = () => {
    if (settings.theme === "dark") return "#1e1e1e"
    if (settings.theme === "light") return "#ffffff"
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "#1e1e1e" : "#ffffff"
  }

  const getThemeText = () => {
    if (settings.theme === "dark") return "#e0e0e0"
    if (settings.theme === "light") return "#333333"
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "#e0e0e0" : "#333333"
  }

  const getThemeBorder = () => {
    if (settings.theme === "dark") return "#404040"
    if (settings.theme === "light") return "#ddd"
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "#404040" : "#ddd"
  }

  const REPO = "zjmok/ai-chat-translator"

  return (
    <div style={{ width: 360, padding: 16, fontFamily: "system-ui, sans-serif", background: getThemeBg(), color: getThemeText() }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
        <h2 style={{ margin: 0, fontSize: 18 }}>AI Chat Translator</h2>
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          {/* Theme Menu */}
          <div ref={themeMenuRef} style={{ position: "relative" }}>
            <button
              onClick={() => {
                setShowThemeMenu(!showThemeMenu)
                setShowSettingsMenu(false)
              }}
              style={{
                background: "none",
                border: "none",
                fontSize: 18,
                cursor: "pointer",
                padding: "4px 8px",
                borderRadius: 4,
                color: getThemeText(),
              }}
              title="切换主题"
            >
              {getThemeIcon(settings.theme)}
            </button>
            {showThemeMenu && (
              <div style={{
                position: "absolute",
                right: 0,
                top: "100%",
                background: getThemeBg(),
                border: `1px solid ${getThemeBorder()}`,
                borderRadius: 6,
                padding: "4px 0",
                zIndex: 1001,
                minWidth: 120,
                boxShadow: "0 2px 8px rgba(0,0,0,0.15)",
              }}>
                {THEMES.map((t) => (
                  <button
                    key={t.value}
                    onClick={() => {
                      update({ theme: t.value as ThemeMode })
                      setShowThemeMenu(false)
                    }}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      width: "100%",
                      padding: "8px 12px",
                      border: "none",
                      background: settings.theme === t.value ? (getThemeBorder()) : "none",
                      color: getThemeText(),
                      cursor: "pointer",
                      fontSize: 13,
                      textAlign: "left",
                    }}
                  >
                    <span>{getThemeIcon(t.value as ThemeMode)}</span>
                    <span>{t.label}</span>
                  </button>
                ))}
                <div style={{ borderTop: `1px solid ${getThemeBorder()}`, margin: "4px 0" }} />
                <label style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 2,
                  padding: "8px 12px",
                  fontSize: 13,
                  color: getThemeText(),
                  cursor: "pointer",
                }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <input
                      type="checkbox"
                      checked={settings.takeOverSiteTheme}
                      onChange={(e) => {
                        e.stopPropagation()
                        update({ takeOverSiteTheme: e.target.checked })
                      }}
                      onClick={(e) => e.stopPropagation()}
                    />
                    <span>接管网站</span>
                  </div>
                </label>
                <div style={{ fontSize: 11, color: getThemeText(), opacity: 0.6, padding: "0px 12px 8px" }}>取消需要刷新页面</div>
              </div>
            )}
          </div>

          {/* Settings Menu */}
          <div ref={settingsMenuRef} style={{ position: "relative" }}>
            <button
              onClick={() => {
                setShowSettingsMenu(!showSettingsMenu)
                setShowThemeMenu(false)
              }}
              style={{
                background: "none",
                border: "none",
                fontSize: 18,
                cursor: "pointer",
                padding: "4px 8px",
                borderRadius: 4,
                color: getThemeText(),
              }}
              title="设置"
            >
              ⚙
            </button>
            {showSettingsMenu && (
              <div style={{
                position: "absolute",
                right: 0,
                top: "100%",
                background: getThemeBg(),
                border: `1px solid ${getThemeBorder()}`,
                borderRadius: 6,
                padding: "4px 0",
                zIndex: 1001,
                minWidth: 140,
                boxShadow: "0 2px 8px rgba(0,0,0,0.15)",
              }}>
                <button
                  onClick={async () => {
                    if (confirm("确定要清除所有翻译缓存吗？")) {
                      // Clear popup's own IndexedDB
                      const { clearCache } = await import("./storage/cache")
                      await clearCache()
                      // Notify content script in the active tab to clear its IndexedDB
                      try {
                        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
                        if (tab?.id) {
                          await chrome.tabs.sendMessage(tab.id, { type: "clear-cache" })
                        }
                      } catch (e) {
                        console.log("[LF popup] No content script responding:", e)
                      }
                      alert("缓存已清除")
                    }
                    setShowSettingsMenu(false)
                  }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    width: "100%",
                    padding: "8px 12px",
                    border: "none",
                    background: "none",
                    color: getThemeText(),
                    cursor: "pointer",
                    fontSize: 13,
                    textAlign: "left",
                  }}
                >
                  清除缓存
                </button>
                <button
                  onClick={() => {
                    window.open(`https://github.com/${REPO}/issues`, "_blank")
                    setShowSettingsMenu(false)
                  }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    width: "100%",
                    padding: "8px 12px",
                    border: "none",
                    background: "none",
                    color: getThemeText(),
                    cursor: "pointer",
                    fontSize: 13,
                    textAlign: "left",
                  }}
                >
                  反馈问题
                </button>
                <button
                  onClick={() => {
                    window.open(`https://github.com/${REPO}`, "_blank")
                    setShowSettingsMenu(false)
                  }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    width: "100%",
                    padding: "8px 12px",
                    border: "none",
                    background: "none",
                    color: getThemeText(),
                    cursor: "pointer",
                    fontSize: 13,
                    textAlign: "left",
                  }}
                >
                  源码仓库
                </button>
                <button
                  onClick={() => {
                    window.open(`https://github.com/${REPO}/releases`, "_blank")
                    setShowSettingsMenu(false)
                  }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    width: "100%",
                    padding: "8px 12px",
                    border: "none",
                    background: "none",
                    color: getThemeText(),
                    cursor: "pointer",
                    fontSize: 13,
                    textAlign: "left",
                  }}
                >
                  检查更新
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div style={{ fontSize: 12, color: "#888", marginBottom: 12 }}>
        支持:
        <a href="https://chatgpt.com" target="_blank" rel="noopener noreferrer" style={{ color: "#4a9eff", textDecoration: "none", margin: "0 4px" }}>ChatGPT</a>
        <a href="https://claude.ai" target="_blank" rel="noopener noreferrer" style={{ color: "#4a9eff", textDecoration: "none", margin: "0 4px" }}>Claude</a>
        <a href="https://gemini.google.com" target="_blank" rel="noopener noreferrer" style={{ color: "#4a9eff", textDecoration: "none", margin: "0 4px" }}>Gemini</a>
      </div>

      <div style={{ marginBottom: 12 }}>
        <label style={{ display: "block", fontSize: 12, color: "#666", marginBottom: 4 }}>
          翻译模式
        </label>
        <select
          value={settings.translationMode}
          onChange={(e) => update({ translationMode: e.target.value as TranslationMode })}
          style={{ width: "100%", padding: 6, borderRadius: 4, border: `1px solid ${getThemeBorder()}`, background: getThemeBg(), color: getThemeText() }}>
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
            style={{ width: "100%", padding: 6, borderRadius: 4, border: `1px solid ${getThemeBorder()}`, background: getThemeBg(), color: getThemeText() }}>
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
            style={{ width: "100%", padding: 6, borderRadius: 4, border: `1px solid ${getThemeBorder()}`, background: getThemeBg(), color: getThemeText() }}>
            {LANGUAGES.filter((l) => l.value !== "auto").map((l) => (
              <option key={l.value} value={l.value}>{l.label}</option>
            ))}
          </select>
        </div>
      </div>

      <div style={{ marginBottom: 12 }}>
        <label style={{ display: "block", fontSize: 12, color: "#666", marginBottom: 4 }}>
          翻译引擎
          {settings.provider === "openai-api" && !aiConfigured && (
            <span style={{ color: "#ef4444", marginLeft: 6, fontSize: 11 }}>未配置</span>
          )}
          {settings.provider === "universal-http" && !universalHttpConfigured && (
            <span style={{ color: "#ef4444", marginLeft: 6, fontSize: 11 }}>未配置</span>
          )}
        </label>
        <div style={{ display: "flex", gap: 6 }}>
          <select
            value={settings.provider}
            onChange={(e) => update({ provider: e.target.value })}
            style={{ flex: 1, padding: 6, borderRadius: 4, border: `1px solid ${getThemeBorder()}`, background: getThemeBg(), color: getThemeText() }}>
            {PROVIDERS.map((p) => (
              <option key={p.value} value={p.value}>{p.label}</option>
            ))}
          </select>
          {settings.provider === "openai-api" && (
            <button
              onClick={() => setShowAISettings(true)}
              style={{
                padding: "6px 12px", borderRadius: 4,
                border: aiConfigured ? "1px solid #4a9eff" : "2px solid #ef4444",
                background: "#4a9eff", color: "#fff", fontSize: 12, cursor: "pointer",
              }}
            >
              配置
            </button>
          )}
          {settings.provider === "universal-http" && (
            <button
              onClick={() => setShowUniversalHTTPSettings(true)}
              style={{
                padding: "6px 12px", borderRadius: 4,
                border: universalHttpConfigured ? "1px solid #4a9eff" : "2px solid #ef4444",
                background: "#4a9eff", color: "#fff", fontSize: 12, cursor: "pointer",
              }}
            >
              配置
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
          翻译失败时自动降级到备用引擎（按列表顺序）
        </label>
      </div>

      <div style={{ marginBottom: 12 }}>
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
          <input
            type="checkbox"
            checked={settings.translateVariants}
            onChange={(e) => update({ translateVariants: e.target.checked })}
          />
          翻译语言变体 (例: 简 ⇄ 繁)
        </label>
      </div>

      <div style={{ borderTop: `1px solid ${getThemeBorder()}`, margin: "12px 0" }} />

      <div style={{ marginBottom: 12 }}>
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
          <input
            type="checkbox"
            checked={settings.playgroundEnabled}
            onChange={(e) => update({ playgroundEnabled: e.target.checked })}
          />
          Translation Playground
          <button
            onClick={() => setShowPlaygroundExcludedSites(true)}
            disabled={!settings.playgroundEnabled}
            style={{
              padding: "2px 6px", borderRadius: 4,
              border: `1px solid ${getThemeBorder()}`,
              background: settings.playgroundEnabled ? getThemeBg() : "transparent",
              fontSize: 12, cursor: settings.playgroundEnabled ? "pointer" : "default",
              color: settings.playgroundEnabled ? getThemeText() : mutedColor,
              marginLeft: "auto",
              opacity: settings.playgroundEnabled ? 1 : 0.4,
            }}
          >排除网站</button>
        </label>
        <div style={{ fontSize: 11, color: "#888", marginTop: 2, marginLeft: 22 }}>
          在任意网页显示翻译悬浮按钮
        </div>
      </div>

      <div style={{ borderTop: `1px solid ${getThemeBorder()}`, margin: "12px 0" }} />

      <div style={{ fontSize: 11, color: "#888", lineHeight: 1.5 }}>
        <div>v0.0.1 · AGPL-3.0</div>
        <div style={{ marginTop: 4 }}>翻译结果由第三方引擎提供，仅供参考</div>
      </div>

      {showAISettings && <AISettingsModal onClose={() => setShowAISettings(false)} theme={settings.theme} />}
      {showUniversalHTTPSettings && <UniversalHTTPSettingsModal onClose={() => setShowUniversalHTTPSettings(false)} theme={settings.theme} />}
      {showPlaygroundExcludedSites && <PlaygroundExcludedSitesModal onClose={() => setShowPlaygroundExcludedSites(false)} theme={settings.theme} />}
    </div>
  )
}

export default IndexPopup
