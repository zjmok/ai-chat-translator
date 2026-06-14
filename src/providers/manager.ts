import type { Translator, TranslateRequest, TranslateResult, TranslatorConfig, Language } from "./types"
import { GoogleFreeTranslator } from "./google-free"
import { EdgeTranslator } from "./edge"
import { AITranslator } from "./ai"

export class TranslatorManager {
  private providers: Map<string, Translator> = new Map()
  private config: TranslatorConfig

  constructor(config?: Partial<TranslatorConfig>) {
    this.config = {
      providers: ["google-free", "edge", "ai"],
      fallbackEnabled: true,
      ...config,
    }

    this.registerProvider(new GoogleFreeTranslator())
    this.registerProvider(new EdgeTranslator())
    this.registerProvider(new AITranslator())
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
        return await provider.translate(req)
      } catch (error) {
        errors.push(error instanceof Error ? error : new Error(String(error)))
        if (!this.config.fallbackEnabled) {
          throw errors[0]
        }
        // Try next provider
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
