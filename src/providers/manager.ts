import type { Translator, TranslateRequest, TranslateResult, TranslatorConfig } from "./types"
import { GoogleTranslator } from "./google"
import { EdgeTranslator } from "./edge"
import { OpenAIApiTranslator } from "./openai-api"
import { UniversalHTTPTranslator } from "./universal-http"

/**
 * 翻译引擎管理器。
 * 维护 Provider 注册表，按 config.providers 顺序尝试，失败时按 fallbackEnabled 决定是否降级。
 */
export class TranslatorManager {
  private providers: Map<string, Translator> = new Map()
  private config: TranslatorConfig

  constructor(config?: Partial<TranslatorConfig>) {
    this.config = {
      providers: ["google", "edge", "openai-api", "universal-http"],
      fallbackEnabled: true,
      ...config,
    }

    this.registerProvider(new GoogleTranslator())
    this.registerProvider(new EdgeTranslator())
    this.registerProvider(new OpenAIApiTranslator())
    this.registerProvider(new UniversalHTTPTranslator())
  }

  private registerProvider(provider: Translator): void {
    this.providers.set(provider.name, provider)
  }

  /**
   * 执行翻译。
   * 按 config.providers 顺序尝试，首个成功即返回。
   * 失败时若 fallbackEnabled=true 则降级到下一个，否则直接抛出。
   */
  async translate(req: TranslateRequest): Promise<TranslateResult> {
    const providerNames = this.config.providers
    const errors: Error[] = []

    for (const name of providerNames) {
      const provider = this.providers.get(name)
      if (!provider) continue

      if (!provider.isSupported(req.targetLanguage)) continue

      try {
        console.log("[LF] provider-try: %s tgt=%s", name, req.targetLanguage)
        const result = await provider.translate(req)
        console.log("[LF] provider-ok: %s detected=%s", name, result.sourceLanguage ?? "?")
        return result
      } catch (error) {
        const err = error instanceof Error ? error : new Error(String(error))
        errors.push(err)
        console.log("[LF] provider-fail: %s err=%s", name, err.message)
        if (!this.config.fallbackEnabled) {
          throw errors[0]
        }
        const next = providerNames[providerNames.indexOf(name) + 1]
        if (next) {
          console.log("[LF] provider-fallback: %s → %s", name, next)
        }
      }
    }

    throw new Error(
      `All translation providers failed: ${errors.map((e) => e.message).join("; ")}`
    )
  }

  getAvailableProviders(): string[] {
    return Array.from(this.providers.keys())
  }
}
