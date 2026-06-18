import { useEffect, useState, useCallback, useRef } from "react"
import type { AppSettings, TranslationMode, ThemeMode, AIProviderSettings, UniversalHTTPSettings } from "./storage/settings"
import { getSettings, saveSettings, getAIProviderSettings, saveAIProviderSettings, getUniversalHTTPSettings, saveUniversalHTTPSettings, DEFAULT_AI_PROMPT_TEMPLATE, DEFAULT_UNIVERSAL_HTTP_SETTINGS } from "./storage/settings"
import type { Language } from "./providers/types"
import { SUPPORTED_LANGUAGES } from "./providers/types"
import { fetchOpenAIApiModels, testOpenAIApiConnection } from "./providers/openai-api"
import { t, UI_LANGUAGES, type UILanguage } from "./i18n"

// 翻译目标语言选项（与 SUPPORTED_LANGUAGES 同步，label 直接用语言代码）
const LANGUAGES: { value: Language; label: string }[] = SUPPORTED_LANGUAGES.map((lang) => ({
  value: lang,
  label: lang,
}))

// 翻译模式选项：label 为 i18n key 后缀（如 mode.auto）
const TRANSLATION_MODES: { value: TranslationMode; label: string }[] = [
  { value: "auto", label: "auto" },
  { value: "semi-auto", label: "semiAuto" },
  { value: "off", label: "off" },
]

// 翻译引擎选项：labelKey 为完整 i18n key
const PROVIDERS: { value: string; labelKey: string }[] = [
  { value: "edge", labelKey: "provider.edge" },
  { value: "google", labelKey: "provider.google" },
  { value: "openai-api", labelKey: "provider.openaiApi" },
  { value: "universal-http", labelKey: "provider.universalHttp" },
]

// 主题选项：label 为 i18n key 后缀（如 theme.system）
const THEMES = [
  { value: "system", label: "system" },
  { value: "light", label: "light" },
  { value: "dark", label: "dark" },
]

/** OpenAI 兼容 API 设置弹窗：配置 baseUrl/apiKey/model/promptTemplate，支持拉取模型与连接测试。 */
function AISettingsModal({ onClose, theme, uiLanguage }: { onClose: () => void; theme: ThemeMode; uiLanguage: UILanguage }) {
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

  // 拉取可用模型列表，失败时回显错误
  const handleFetchModels = useCallback(async () => {
    setLoading(true)
    setTestResult(null)
    try {
      const list = await fetchOpenAIApiModels()
      setModels(list)
      setShowDropdown(true)
    } catch (e: unknown) {
      setTestResult({ ok: false, msg: e instanceof Error ? e.message : String(e) })
    } finally {
      setLoading(false)
    }
  }, [])

  // 测试连接：发起一次最小翻译请求验证配置
  const handleTest = useCallback(async () => {
    setTesting(true)
    setTestResult(null)
    try {
      const result = await testOpenAIApiConnection()
      setTestResult({ ok: true, msg: `${t("ai.connectionSuccess", uiLanguage)}${result}` })
    } catch (e: unknown) {
      setTestResult({ ok: false, msg: e instanceof Error ? e.message : String(e) })
    } finally {
      setTesting(false)
    }
  }, [])

  // 根据主题计算颜色变量（深色/浅色两套）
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
          <span style={{ fontSize: 15, fontWeight: 600, color: textColor }}>{t("ai.title", uiLanguage)}</span>
          <button onClick={onClose} style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer", color: mutedColor }}>&times;</button>
        </div>

        <div style={{ padding: "12px 16px", overflowY: "auto", flex: 1 }}>
          <div style={{ marginBottom: 8 }}>
            <label style={{ display: "block", fontSize: 12, color: labelColor, marginBottom: 4 }}>{t("ai.baseUrl", uiLanguage)}</label>
            <input
              value={settings.baseUrl}
              onChange={(e) => update({ baseUrl: e.target.value })}
              placeholder="https://api.openai.com"
              style={inputStyle}
            />
          </div>

          <div style={{ marginBottom: 8 }}>
            <label style={{ display: "block", fontSize: 12, color: labelColor, marginBottom: 4 }}>{t("ai.apiKey", uiLanguage)}</label>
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
              <label style={{ fontSize: 12, color: labelColor, lineHeight: "28px" }}>{t("ai.model", uiLanguage)}</label>
              <button onClick={handleFetchModels} disabled={loading} style={{ ...btnStyle, marginLeft: "auto" }}>
                {loading ? t("ai.loading", uiLanguage) : t("ai.fetchModels", uiLanguage)}
              </button>
              <button onClick={() => { setCustomModel(!customModel); setShowDropdown(false) }} style={btnStyle}>
                {customModel ? t("ai.dropdown", uiLanguage) : t("ai.manualInput", uiLanguage)}
              </button>
            </div>

            {customModel ? (
              <input
                value={settings.model}
                onChange={(e) => update({ model: e.target.value })}
                placeholder={t("ai.manualInput", uiLanguage)}
                style={inputStyle}
              />
            ) : (
              <div style={{ position: "relative" }}>
                <select
                  value={settings.model}
                  onChange={(e) => update({ model: e.target.value })}
                  style={{ ...inputStyle, appearance: "auto" }}
                >
                  <option value="">{t("ai.selectModel", uiLanguage)}</option>
                  {(models.length > 0 ? models : (settings.model ? [settings.model] : [])).map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div style={{ marginBottom: 8 }}>
            <button onClick={() => setShowAdvanced(!showAdvanced)} style={{ ...btnStyle, marginBottom: 4 }}>
              {showAdvanced ? t("ai.collapse", uiLanguage) : t("ai.advanced", uiLanguage)}
            </button>
          </div>

          {showAdvanced && (
            <div style={{ marginBottom: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                <label style={{ fontSize: 12, color: labelColor }}>{t("ai.promptTemplate", uiLanguage)}</label>
                <button onClick={() => update({ promptTemplate: DEFAULT_AI_PROMPT_TEMPLATE })} style={{ ...btnStyle, fontSize: 11, padding: "2px 8px" }}>
                  {t("ai.reset", uiLanguage)}
                </button>
              </div>
              <textarea
                value={settings.promptTemplate}
                onChange={(e) => update({ promptTemplate: e.target.value })}
                style={{ ...inputStyle, minHeight: 80, resize: "vertical", fontFamily: "monospace", fontSize: 12 }}
              />
                  <div style={{ fontSize: 11, color: mutedColor, marginTop: 4, lineHeight: 1.5 }}>
                  {t("ai.availableVars", uiLanguage)}
                  </div>
            </div>
          )}

          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
            <button onClick={handleTest} disabled={testing} style={{ ...btnStyle, background: "#4a9eff", color: "#fff", border: "1px solid #4a9eff" }}>
              {testing ? t("ai.testing", uiLanguage) : t("ai.testConnection", uiLanguage)}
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

/** 自定义 HTTP 翻译服务设置弹窗：配置 URL/Method/Headers/Body/ResponsePath，支持示例查看与连接测试。 */
function UniversalHTTPSettingsModal({ onClose, theme, uiLanguage }: { onClose: () => void; theme: ThemeMode; uiLanguage: UILanguage }) {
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
      // 懒加载避免主 bundle 体积膨胀
      const { testUniversalHTTPConnection } = await import("./providers/universal-http")
      const result = await testUniversalHTTPConnection()
      setTestResult({ ok: true, msg: `${t("ai.connectionSuccess", uiLanguage)}${result}` })
    } catch (e: unknown) {
      setTestResult({ ok: false, msg: e instanceof Error ? e.message : String(e) })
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
          <span style={{ fontSize: 15, fontWeight: 600, color: textColor }}>{t("universal.title", uiLanguage)}</span>
          <button onClick={onClose} style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer", color: mutedColor }}>&times;</button>
        </div>

        <div style={{ padding: "12px 16px", overflowY: "auto", flex: 1 }}>
          <div style={{
            background: isDark ? "#3a3000" : "#fff8d6", border: `1px solid ${isDark ? "#665500" : "#f0d94e"}`,
            borderRadius: 6, padding: "8px 10px", marginBottom: 12, fontSize: 12, color: isDark ? "#f0d94e" : "#8a6d00",
            lineHeight: 1.5,
          }}>
            {(() => {
              const hintText = t("universal.hint", uiLanguage)
              const parts = hintText.split("{{skill}}")
              return (
                <>
                  {parts[0]}
                  <a
                    href="https://github.com/zjmok/ai-chat-translator/blob/main/skills/translation-engine-config/SKILL.md"
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: isDark ? "#ffd700" : "#c49b00", fontWeight: 600, textDecoration: "underline", cursor: "pointer" }}
                  > skill </a>
                  {parts[1]}
                </>
              )
            })()}
          </div>
          <div style={{ marginBottom: 8 }}>
            <label style={{ display: "block", fontSize: 12, color: labelColor, marginBottom: 4 }}>{t("universal.url", uiLanguage)}</label>
            <input
              value={settings.url}
              onChange={(e) => update({ url: e.target.value })}
              placeholder="https://api.example.com/translate"
              style={inputStyle}
            />
          </div>

          <>
              <div style={{ marginBottom: 8 }}>
                <label style={{ display: "block", fontSize: 12, color: labelColor, marginBottom: 4 }}>{t("universal.method", uiLanguage)}</label>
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
                  <label style={{ fontSize: 12, color: labelColor }}>{t("universal.headers", uiLanguage)}</label>
                  <button onClick={() => update({ headers: DEFAULT_UNIVERSAL_HTTP_SETTINGS.headers })} style={{ ...btnStyle, fontSize: 11, padding: "2px 8px" }}>
                    {t("ai.reset", uiLanguage)}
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
                  <label style={{ fontSize: 12, color: labelColor }}>{t("universal.bodyTemplate", uiLanguage)}</label>
                  <button onClick={() => update({ bodyTemplate: DEFAULT_UNIVERSAL_HTTP_SETTINGS.bodyTemplate })} style={{ ...btnStyle, fontSize: 11, padding: "2px 8px" }}>
                    {t("ai.reset", uiLanguage)}
                  </button>
                </div>
                <textarea
                  value={settings.bodyTemplate}
                  onChange={(e) => update({ bodyTemplate: e.target.value })}
                  style={{ ...textareaStyle, minHeight: 80 }}
                />
                 <div style={{ fontSize: 11, color: mutedColor, marginTop: 2 }}>
                  {t("universal.availableVars", uiLanguage)}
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
                    title={t("universal.showExample", uiLanguage)}
                  >?</span>
                </label>
                <input
                  value={settings.responsePath}
                  onChange={(e) => update({ responsePath: e.target.value })}
                  placeholder="data.translation"
                  style={inputStyle}
                />
                <div style={{ fontSize: 11, color: mutedColor, marginTop: 2 }}>
                  {t("universal.responsePathHelp", uiLanguage)}
                </div>
              </div>
            </>

          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
            <button onClick={handleTest} disabled={testing} style={{ ...btnStyle, background: "#4a9eff", color: "#fff", border: "1px solid #4a9eff" }}>
              {testing ? t("ai.testing", uiLanguage) : t("ai.testConnection", uiLanguage)}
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
                  <span style={{ fontSize: 15, fontWeight: 600 }}>{t("universal.exampleTitle", uiLanguage)}</span>
                  <button onClick={() => setShowResponseHelp(false)} style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer", color: mutedColor }}>&times;</button>
                </div>

                <div style={{ marginBottom: 16 }}>
                  <div style={{ fontWeight: 600, marginBottom: 6, color: "#4a9eff" }}>阿里云 (DashScope Qwen-MT)</div>
                  <div style={{ background: inputBg, borderRadius: 6, padding: 10, marginBottom: 6 }}>
                    <div style={{ color: mutedColor, marginBottom: 4 }}>{t("universal.responseStructure", uiLanguage)}</div>
                    {`{
  "output": {
    "choices": [
      { "message": { "content": "你好" } }
    ]
  }
}`}
                  </div>
                  <div style={{ display: "flex", gap: 4 }}>
                    <span style={{ color: mutedColor }}>{t("universal.responsePathLabel", uiLanguage)}</span>
                    <span style={{ color: "#22c55e", fontWeight: 600 }}>output.choices[0].message.content</span>
                  </div>
                </div>

                <div style={{ marginBottom: 8 }}>
                  <div style={{ fontWeight: 600, marginBottom: 6, color: "#4a9eff" }}>Edge (微软翻译)</div>
                  <div style={{ background: inputBg, borderRadius: 6, padding: 10, marginBottom: 6 }}>
                    <div style={{ color: mutedColor, marginBottom: 4 }}>{t("universal.responseStructure", uiLanguage)}</div>
                    {`[
  { "translations": [{ "text": "Hello" }] }
]`}
                  </div>
                  <div style={{ display: "flex", gap: 4 }}>
                    <span style={{ color: mutedColor }}>{t("universal.responsePathLabel", uiLanguage)}</span>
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

/** Playground 排除网站管理弹窗：支持手动添加与一键添加当前网站，使用 glob 模式。 */
function PlaygroundExcludedSitesModal({ onClose, theme, uiLanguage }: { onClose: () => void; theme: ThemeMode; uiLanguage: UILanguage }) {
  const [sites, setSites] = useState<string[]>([])
  const [inputValue, setInputValue] = useState("")
  const [currentTabPattern, setCurrentTabPattern] = useState<string | null>(null)
  const [hint, setHint] = useState<string | null>(null)

  useEffect(() => {
    getSettings().then((s) => setSites(s.playgroundExcludedSites || []))
    detectCurrentTabSite()
  }, [])

  // 检测当前标签页 URL，生成默认排除模式（如 *.openai.com）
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
    // IP 地址（v4/v6）与 localhost 不使用通配符
    const isIPv4 = /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)
    const isIPv6 = hostname.includes(":") || hostname === "localhost"
    if (isIPv4 || isIPv6) return hostname
    // 普通域名：使用 *.baseDomain 形式
    const parts = hostname.split(".")
    if (parts.length <= 2) return `*.${hostname}`
    // 如 chat.openai.com → *.openai.com（取最后两段作为根域名）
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

  // 添加排除网站：去重 + 大小写归一，重复时显示提示
  const addSite = async (value?: string) => {
    const val = (value ?? inputValue).trim().toLowerCase()
    if (!val) return
    if (sites.includes(val)) {
      showHint(`"${val}" ${t("playgroundExclude.duplicate", uiLanguage)}`)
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

  // 移除排除网站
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
          <span style={{ fontSize: 15, fontWeight: 600, color: textColor }}>{t("playgroundExclude.title", uiLanguage)}</span>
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
              <label style={{ display: "block", fontSize: 12, color: labelColor, marginBottom: 6 }}>{t("playgroundExclude.added", uiLanguage)}</label>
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
            <label style={{ display: "block", fontSize: 12, color: labelColor, marginBottom: 4 }}>{t("playgroundExclude.add", uiLanguage)}</label>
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
              }}>{t("playgroundExclude.addBtn", uiLanguage)}</button>
            </div>
          </div>
          {currentTabPattern && (
            <div style={{ marginBottom: 8 }}>
              <button onClick={addCurrentSite} style={{
                ...btnStyle,
                width: "100%", textAlign: "center" as const,
                background: isDark ? "#2a2a2a" : "#f8f8f8",
              }}>
                {t("playgroundExclude.addCurrent", uiLanguage)}{currentTabPattern}
              </button>
            </div>
          )}
          <div style={{ fontSize: 11, color: mutedColor, marginTop: 4, lineHeight: 1.6 }}>
            {t("playgroundExclude.hint", uiLanguage)}<br />
            {t("playgroundExclude.builtin", uiLanguage)}
          </div>
        </div>
      </div>
    </div>
  )
}

/** Popup 主组件：渲染设置页主界面，协调各设置弹窗与菜单。 */
function IndexPopup() {
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [showAISettings, setShowAISettings] = useState(false)
  const [showUniversalHTTPSettings, setShowUniversalHTTPSettings] = useState(false)
  const [showPlaygroundExcludedSites, setShowPlaygroundExcludedSites] = useState(false)
  const [showThemeMenu, setShowThemeMenu] = useState(false)
  const [showSettingsMenu, setShowSettingsMenu] = useState(false)
  const [showLangMenu, setShowLangMenu] = useState(false)
  const [aiConfigured, setAiConfigured] = useState(false)
  const [universalHttpConfigured, setUniversalHttpConfigured] = useState(false)
  const themeMenuRef = useRef<HTMLDivElement>(null)
  const settingsMenuRef = useRef<HTMLDivElement>(null)
  const langMenuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    getSettings().then(setSettings)
  }, [])

  // 弹窗关闭后重新检测 Provider 配置状态，用于显示"未配置"警告
  useEffect(() => {
    getAIProviderSettings().then((s) => {
      setAiConfigured(!!(s.baseUrl && s.apiKey && s.model))
    })
    getUniversalHTTPSettings().then((s) => {
      setUniversalHttpConfigured(!!s.url)
    })
  }, [showAISettings, showUniversalHTTPSettings])

  // 点击菜单外部时关闭所有下拉菜单
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (themeMenuRef.current && !themeMenuRef.current.contains(e.target as Node)) {
        setShowThemeMenu(false)
      }
      if (settingsMenuRef.current && !settingsMenuRef.current.contains(e.target as Node)) {
        setShowSettingsMenu(false)
      }
      if (langMenuRef.current && !langMenuRef.current.contains(e.target as Node)) {
        setShowLangMenu(false)
      }
    }
    document.addEventListener("mousedown", handleClickOutside)
    return () => document.removeEventListener("mousedown", handleClickOutside)
  }, [])

  if (!settings) {
    return <div style={{ padding: 16 }}>Loading...</div>
  }

  // 部分更新设置：先合并到 state，再持久化
  const update = async (partial: Partial<AppSettings>) => {
    const updated = { ...settings, ...partial }
    setSettings(updated)
    await saveSettings(partial)
  }

  // 主题图标映射
  const getThemeIcon = (theme: ThemeMode) => {
    switch (theme) {
      case "system": return "💻"
      case "light": return "☀️"
      case "dark": return "🌙"
    }
  }

  const isPopupDark = settings.theme === "dark" || (settings.theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches)
  const mutedColor = isPopupDark ? "#888" : "#999"

  // 主题色辅助函数：根据 settings.theme 返回对应颜色（system 模式实时读取 prefers-color-scheme）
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
        <h2 style={{ margin: 0, fontSize: 18 }}>{t("app.title", settings.uiLanguage)}</h2>
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          {/* Language Menu */}
          <div ref={langMenuRef} style={{ position: "relative" }}>
            <button
              onClick={() => {
                setShowLangMenu(!showLangMenu)
                setShowThemeMenu(false)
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
              title="Language"
            >
              🌐
            </button>
            {showLangMenu && (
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
                maxHeight: 300,
                overflowY: "auto",
              }}>
                {UI_LANGUAGES.map((l) => (
                  <button
                    key={l.value}
                    onClick={() => {
                      update({ uiLanguage: l.value })
                      setShowLangMenu(false)
                    }}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      width: "100%",
                      padding: "8px 12px",
                      border: "none",
                      background: settings.uiLanguage === l.value ? (getThemeBorder()) : "none",
                      color: getThemeText(),
                      cursor: "pointer",
                      fontSize: 13,
                      textAlign: "left",
                    }}
                  >
                    <span>{l.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Theme Menu */}
          <div ref={themeMenuRef} style={{ position: "relative" }}>
            <button
              onClick={() => {
                setShowThemeMenu(!showThemeMenu)
                setShowSettingsMenu(false)
                setShowLangMenu(false)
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
              title="Theme"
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
                {THEMES.map((th) => (
                  <button
                    key={th.value}
                    onClick={() => {
                      update({ theme: th.value as ThemeMode })
                      setShowThemeMenu(false)
                    }}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      width: "100%",
                      padding: "8px 12px",
                      border: "none",
                      background: settings.theme === th.value ? (getThemeBorder()) : "none",
                      color: getThemeText(),
                      cursor: "pointer",
                      fontSize: 13,
                      textAlign: "left",
                    }}
                  >
                    <span>{getThemeIcon(th.value as ThemeMode)}</span>
                    <span>{t(`theme.${th.label}`, settings.uiLanguage)}</span>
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
                    <span>{t("theme.takeover", settings.uiLanguage)}</span>
                  </div>
                </label>
                <div style={{ fontSize: 11, color: getThemeText(), opacity: 0.6, padding: "0px 12px 8px" }}>{t("theme.takeoverHint", settings.uiLanguage)}</div>
              </div>
            )}
          </div>

          {/* Settings Menu */}
          <div ref={settingsMenuRef} style={{ position: "relative" }}>
            <button
              onClick={() => {
                setShowSettingsMenu(!showSettingsMenu)
                setShowThemeMenu(false)
                setShowLangMenu(false)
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
              title="Settings"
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
                    if (confirm(t("settings.clearCacheConfirm", settings.uiLanguage))) {
                      // 清除 popup 自身的 IndexedDB 缓存
                      const { clearCache } = await import("./storage/cache")
                      await clearCache()
                      // 通知当前标签页的 content script 清除其运行环境的 IndexedDB
                      try {
                        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
                        if (tab?.id) {
                          await chrome.tabs.sendMessage(tab.id, { type: "clear-cache" })
                        }
                      } catch (e) {
                        console.log("[LF popup] No content script responding:", e)
                      }
                      alert(t("settings.cacheCleared", settings.uiLanguage))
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
                  {t("settings.clearCache", settings.uiLanguage)}
                </button>
                <div style={{ borderTop: `1px solid ${getThemeBorder()}`, margin: "4px 0" }} />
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
                  {t("settings.feedback", settings.uiLanguage)}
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
                  {t("settings.repo", settings.uiLanguage)}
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
                  {t("settings.update", settings.uiLanguage)}
                </button>
                <div style={{ borderTop: `1px solid ${getThemeBorder()}`, margin: "4px 0" }} />
                <button
                  onClick={() => {
                    window.open("https://ai-chat-translator.zjmok.workers.dev/privacy", "_blank")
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
                  {t("settings.privacy", settings.uiLanguage)}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div style={{ fontSize: 12, color: "#888", marginBottom: 12 }}>
        {t("app.supported", settings.uiLanguage)}
        <a href="https://chatgpt.com" target="_blank" rel="noopener noreferrer" style={{ color: "#4a9eff", textDecoration: "none", margin: "0 4px" }}>ChatGPT</a>
        <a href="https://claude.ai" target="_blank" rel="noopener noreferrer" style={{ color: "#4a9eff", textDecoration: "none", margin: "0 4px" }}>Claude</a>
        <a href="https://gemini.google.com" target="_blank" rel="noopener noreferrer" style={{ color: "#4a9eff", textDecoration: "none", margin: "0 4px" }}>Gemini</a>
      </div>

      <div style={{ marginBottom: 12 }}>
        <label style={{ display: "block", fontSize: 12, color: "#666", marginBottom: 4 }}>
          {t("mode.label", settings.uiLanguage)}
        </label>
        <select
          value={settings.translationMode}
          onChange={(e) => update({ translationMode: e.target.value as TranslationMode })}
          style={{ width: "100%", padding: 6, borderRadius: 4, border: `1px solid ${getThemeBorder()}`, background: getThemeBg(), color: getThemeText() }}>
          {TRANSLATION_MODES.map((m) => (
            <option key={m.value} value={m.value}>{t(`mode.${m.label}`, settings.uiLanguage)}</option>
          ))}
        </select>
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        <div style={{ flex: 1 }}>
          <label style={{ display: "block", fontSize: 12, color: "#666", marginBottom: 4 }}>
            {t("outputLang.label", settings.uiLanguage)}
          </label>
          <select
            value={settings.nativeLanguage}
            onChange={(e) => update({ nativeLanguage: e.target.value as Language })}
            style={{ width: "100%", padding: 6, borderRadius: 4, border: `1px solid ${getThemeBorder()}`, background: getThemeBg(), color: getThemeText() }}>
            {LANGUAGES.filter((l) => l.value !== "auto").map((l) => (
              <option key={l.value} value={l.value}>{t(`lang.${l.label}`, settings.uiLanguage)}</option>
            ))}
          </select>
        </div>
        <div style={{ flex: 1 }}>
          <label style={{ display: "block", fontSize: 12, color: "#666", marginBottom: 4 }}>
            {t("inputLang.label", settings.uiLanguage)}
          </label>
          <select
            value={settings.siteLanguage}
            onChange={(e) => update({ siteLanguage: e.target.value as Language })}
            style={{ width: "100%", padding: 6, borderRadius: 4, border: `1px solid ${getThemeBorder()}`, background: getThemeBg(), color: getThemeText() }}>
            {LANGUAGES.filter((l) => l.value !== "auto").map((l) => (
              <option key={l.value} value={l.value}>{t(`lang.${l.label}`, settings.uiLanguage)}</option>
            ))}
          </select>
        </div>
      </div>

      <div style={{ marginBottom: 12 }}>
        <label style={{ display: "block", fontSize: 12, color: "#666", marginBottom: 4 }}>
          {t("engine.label", settings.uiLanguage)}
          {settings.provider === "openai-api" && !aiConfigured && (
            <span style={{ color: "#ef4444", marginLeft: 6, fontSize: 11 }}>{t("engine.notConfigured", settings.uiLanguage)}</span>
          )}
          {settings.provider === "universal-http" && !universalHttpConfigured && (
            <span style={{ color: "#ef4444", marginLeft: 6, fontSize: 11 }}>{t("engine.notConfigured", settings.uiLanguage)}</span>
          )}
        </label>
        <div style={{ display: "flex", gap: 6 }}>
          <select
            value={settings.provider}
            onChange={(e) => update({ provider: e.target.value })}
            style={{ flex: 1, padding: 6, borderRadius: 4, border: `1px solid ${getThemeBorder()}`, background: getThemeBg(), color: getThemeText() }}>
            {PROVIDERS.map((p) => (
              <option key={p.value} value={p.value}>{t(p.labelKey, settings.uiLanguage)}</option>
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
              {t("engine.configure", settings.uiLanguage)}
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
              {t("engine.configure", settings.uiLanguage)}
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
          {t("fallback.label", settings.uiLanguage)}
        </label>
      </div>

      <div style={{ marginBottom: 12 }}>
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
          <input
            type="checkbox"
            checked={settings.translateVariants}
            onChange={(e) => update({ translateVariants: e.target.checked })}
          />
          {t("variants.label", settings.uiLanguage)}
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
          {t("playground.label", settings.uiLanguage)}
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
          >{t("playground.exclude", settings.uiLanguage)}</button>
        </label>
        <div style={{ fontSize: 11, color: "#888", marginTop: 2, marginLeft: 22 }}>
          {t("playground.hint", settings.uiLanguage)}
        </div>
      </div>

      <div style={{ borderTop: `1px solid ${getThemeBorder()}`, margin: "12px 0" }} />

      <div style={{ fontSize: 11, color: "#888", lineHeight: 1.5 }}>
        <div>{t("app.version", settings.uiLanguage)}</div>
        <div style={{ marginTop: 4 }}>{t("app.footer", settings.uiLanguage)}</div>
      </div>

      {showAISettings && <AISettingsModal onClose={() => setShowAISettings(false)} theme={settings.theme} uiLanguage={settings.uiLanguage} />}
      {showUniversalHTTPSettings && <UniversalHTTPSettingsModal onClose={() => setShowUniversalHTTPSettings(false)} theme={settings.theme} uiLanguage={settings.uiLanguage} />}
      {showPlaygroundExcludedSites && <PlaygroundExcludedSitesModal onClose={() => setShowPlaygroundExcludedSites(false)} theme={settings.theme} uiLanguage={settings.uiLanguage} />}
    </div>
  )
}

export default IndexPopup
