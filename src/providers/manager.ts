import type { Translator, TranslateRequest, TranslateResult, TranslatorConfig, Language } from "./types"
import { GoogleFreeTranslator } from "./google-free"
import { EdgeTranslator } from "./edge"
import { AITranslator } from "./ai"
import { UniversalHTTPTranslator } from "./universal-http"

export class TranslatorManager {
  private providers: Map<string, Translator> = new Map()
  private config: TranslatorConfig

  constructor(config?: Partial<TranslatorConfig>) {
    this.config = {
      providers: ["google-free", "edge", "ai", "universal-http"],
      fallbackEnabled: true,
      ...config,
    }

    this.registerProvider(new GoogleFreeTranslator())
    this.registerProvider(new EdgeTranslator())
    this.registerProvider(new AITranslator())
    this.registerProvider(new UniversalHTTPTranslator())
  }

  private registerProvider(provider: Translator): void {
    this.providers.set(provider.name, provider)
  }

  async translate(req: TranslateRequest): Promise<TranslateResult> {
    const providerNames = this.config.providers
    const errors: Error[] = []

    for (const name of providerNames) {
      const provider = this.providers.get(name)
      if (!provider) continue

      if (!provider.isSupported(req.sourceLanguage, req.targetLanguage)) continue

      try {
        const result = await provider.translate(req)
        console.log(`[AI Chat Translator] Provider "${name}" succeeded`)
        return result
      } catch (error) {
        const err = error instanceof Error ? error : new Error(String(error))
        errors.push(err)
        console.warn(`[AI Chat Translator] Provider "${name}" failed:`, err.message)
        if (!this.config.fallbackEnabled) {
          throw errors[0]
        }
        const next = providerNames[providerNames.indexOf(name) + 1]
        if (next) {
          console.warn(`[AI Chat Translator] Falling back to "${next}"`)
        }
      }
    }

    throw new Error(
      `All translation providers failed: ${errors.map((e) => e.message).join("; ")}`
    )
  }

  getProvider(name: string): Translator | undefined {
    return this.providers.get(name)
  }

  getAvailableProviders(): string[] {
    return Array.from(this.providers.keys())
  }

  updateConfig(config: Partial<TranslatorConfig>): void {
    this.config = { ...this.config, ...config }
  }
}
