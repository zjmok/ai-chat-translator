# AGENTS.md - AI Chat Translator 项目指南

## 项目概述

AI Chat Translator 是一个浏览器扩展，在 ChatGPT、Gemini、Claude 等 AI 对话网站中实现实时翻译，用户全程使用母语。

**核心理念**：不是网页翻译工具，而是 AI 对话实时翻译助手。

## 技术栈

- TypeScript + React + Plasmo + Chrome Extension Manifest V3
- IndexedDB（翻译缓存）+ Chrome Storage（用户配置）
- 包管理：npm

## 项目结构

```
src/
├── content.ts              # Content script 主入口
├── popup.tsx               # Popup 设置页
├── i18n/                   # 国际化
│   └── index.ts            # t() 函数 + 10 种语言翻译
├── providers/              # 翻译引擎层
│   ├── types.ts            # Translator 接口 + Language 类型 + 语言工具函数
│   ├── google.ts           # Google 翻译 Provider
│   ├── edge.ts             # Edge 翻译 Provider
│   ├── openai-api.ts       # OpenAI API Provider
│   ├── universal-http.ts   # 自定义 HTTP Provider
│   ├── manager.ts          # 多 Provider 容错管理
│   └── index.ts
├── adapters/               # 网站适配器层
│   ├── types.ts            # SiteAdapter + CompletionDetector 接口定义
│   ├── constants.ts        # 共享常量 (TRANSLATED_ATTR, MESSAGE_ID_ATTR)
│   ├── overlay-utils.ts    # Overlay 插入工具函数 (insertBeforeWithReplace, insertAfterWithReplace)
│   ├── chatgpt.ts          # ChatGPT 适配器
│   ├── gemini.ts           # Gemini 适配器
│   ├── claude.ts           # Claude 适配器
│   └── index.ts            # 适配器注册
├── playground/             # 翻译 Playground
│   ├── index.ts            # Playground 浮窗 (可拖拽 + 独立翻译测试)
│   └── playground.css      # Playground 样式
├── translation/            # 翻译管理层
│   └── manager.ts          # TranslationManager (逐段翻译 + 缓存)
├── storage/                # 存储层
│   ├── cache.ts            # IndexedDB 翻译缓存 (带版本号)
│   ├── settings.ts         # 用户设置（@plasmohq/storage）
│   └── index.ts
└── utils/                  # 工具层
    ├── markdown-ast.ts     # Markdown AST 翻译（核心）+ translateMarkdownInPlace
    ├── markdown.ts         # HTML ↔ Markdown 转换 (Marked + Turndown)
    ├── extractor.ts        # Markdown 提取降级链 (HtmlMarkdown → PlainText)
    ├── navigation.ts       # SPA 导航检测 (History API 拦截)
    ├── overlay.ts          # 翻译显示 UI
    ├── overlay.css         # 翻译显示样式
    ├── lang.ts             # 语言标签
    ├── dom-walker.ts       # DOM TreeWalker 文本提取
    ├── completion.ts       # 流式完成检测 (各站点专用检测器)
    └── index.ts            # hashText, chunkText
```

## 架构原则

1. **Provider 插件化**：禁止业务代码直接依赖翻译引擎，统一通过 `Translator` 接口
2. **网站适配器模式**：禁止业务逻辑写死网站选择器，统一通过 `SiteAdapter` 接口
3. **DOM 不可破坏**：禁止 `innerHTML` 覆盖原消息，必须插入翻译层
4. **增量翻译**：禁止每次扫描整个会话，仅处理新增消息
5. **逐段翻译**：禁止 `__LF_SEP__` 拼接/拆分，每段独立缓存+翻译

## 关键接口

### Translator

```ts
interface Translator {
  readonly name: string
  translate(req: TranslateRequest): Promise<TranslateResult>
  isSupported(target: Language): boolean
}

interface TranslateRequest {
  text: string
  targetLanguage: Language
}

interface TranslateResult {
  translatedText: string
  sourceLanguage?: Language
  targetLanguage: Language
  provider: string
}
```

### SiteAdapter

```ts
interface SiteAdapter {
  readonly name: string
  isMatch(): boolean
  getInputElement(): HTMLElement | null
  getInputText(): string
  setInputText(text: string): void
  sendMessage(): void
  getResponseElements(): Element[]
  getResponseText(element: Element): string
  isTranslated(element: Element): boolean
  markTranslated(element: Element, id: string): void
  getMessageId(element: Element): string
  observeMessages(callback: (element: Element, role: "user" | "assistant") => void): () => void
  insertOverlay?(element: Element, overlay: HTMLElement, role: "user" | "assistant"): void
  getTheme?(): "light" | "dark"
  setTheme?(theme: "light" | "dark"): void
  createCompletionDetector(): CompletionDetector
  getSendButton(): Element | null
  getResponseHTML(element: Element): string
  getUserMessageElements(): Element[]
  observeTheme?(callback: (theme: "light" | "dark") => void): () => void
}

interface CompletionDetector {
  waitForCompletion(element: Element, getContent: () => string): Promise<void>
}
```

### MarkdownExtractor (降级链)

```ts
interface MarkdownExtractor {
  extract(element: Element): Promise<string | null>
}

// 降级顺序: HtmlMarkdownExtractor → PlainTextExtractor
// HtmlMarkdown: adapter.getResponseHTML() → Turndown HTML→Markdown
// PlainText: adapter.getResponseText() 纯文本兜底
```

### TranslationManager (逐段翻译)

```ts
class TranslationManager {
  // 每段独立缓存 + 独立翻译，消除 __LF_SEP__ 拼接/拆分模式
  translateBatch(texts: string[], target: Language, skipCache?: boolean): Promise<{
    translations: string[]
    detectedSourceLang?: string
  }>
}
```

### AppSettings

```ts
interface AppSettings {
  translationMode: TranslationMode    // "auto" | "semi-auto" | "off"
  nativeLanguage: Language            // 用户母语
  siteLanguage: Language              // AI 网站语言
  provider: string                    // 首选翻译引擎
  fallbackEnabled: boolean            // 是否启用容错降级
  translateVariants: boolean          // 是否翻译语言变体 (如 zh ↔ zh-hant)
  theme: ThemeMode                    // "system" | "light" | "dark"
  takeOverSiteTheme: boolean          // 是否接管站点主题
  playgroundEnabled: boolean          // 是否启用翻译 Playground
  playgroundExcludedSites: string[]   // Playground 排除网站 (glob 模式)
  playgroundTargetLang: Language      // Playground 翻译目标语言（持久化）
  uiLanguage: UILanguage              // 界面语言
}
```

## 翻译引擎

| 引擎 | name | 说明 |
|------|------|------|
| Edge Translator | `edge` | 微软 Edge 翻译 API，自动获取 auth token，支持语言检测 |
| Google 翻译 | `google` | Google 翻译非官方 API，无需认证 |
| OpenAI API | `openai-api` | OpenAI 兼容 API (OpenAI/Gemini/Ollama 等)，支持自定义 prompt |
| 自定义 HTTP | `universal-http` | 通用 HTTP 翻译 API，可配置 URL/Method/Headers/Body/ResponsePath |

容错降级顺序：首选引擎 → 其余引擎按注册顺序尝试。

## 支持语言

`auto` | `zh` | `zh-hant` | `yue` | `en` | `ja` | `ko` | `de` | `fr` | `es` | `ru` | `pt`

语言变体分组：`zh` / `zh-hant` / `yue` 同属 `zh` 组。当 `translateVariants=false` 时，检测到源语言与目标语言同组则跳过翻译。

## 开发命令

```powershell
npm run dev      # 开发模式（热更新）
npm run build    # 生产构建
npm run package  # 打包 zip
```

构建产物在 `build/chrome-mv3-prod/`。

## Phase 1 进度

| 模块 | 状态 | 说明 |
|------|------|------|
| 项目骨架 (Plasmo + TS + React + MV3) | ✅ 完成 | |
| Translator 接口 + Google 翻译 Provider | ✅ 完成 | |
| Edge 翻译 Provider | ✅ 完成 | 自动 auth token 缓存 |
| OpenAI API Provider | ✅ 完成 | 自定义 prompt + 模型拉取 + 连接测试 |
| 自定义 HTTP Provider | ✅ 完成 | 通用 HTTP API 适配，可配置任意翻译服务 |
| 多 Provider 容错 (Manager) | ✅ 完成 | 自动降级 |
| ChatGPT 适配器 | ✅ 完成 | CompletionDetector 下沉 + CodeMirror 代码块预处理 |
| Gemini 适配器 | ✅ 完成 | 延迟插入 + Angular 重渲染规避 + 分页器重翻译 |
| Claude 适配器 | ✅ 完成 | CompletionDetector 下沉 + data-is-streaming 检测 |
| Markdown AST 翻译 | ✅ 完成 | 替代正则保护方案，精准翻译 + translateMarkdownInPlace |
| Markdown 提取降级链 | ✅ 完成 | HtmlMarkdown → PlainText |
| 逐段翻译 (TranslationManager) | ✅ 完成 | 消除 __LF_SEP__，每段独立缓存 |
| DOM TreeWalker 文本提取 | ✅ 完成 | 输入框 contenteditable 文本提取 |
| 流式完成检测 | ✅ 完成 | 各站点专用 CompletionDetector |
| SPA 导航检测 | ✅ 完成 | History API 拦截替代 URL 轮询 |
| 翻译缓存 (IndexedDB) | ✅ 完成 | SHA-256 key + 版本号 + 反向查找索引 |
| 增量翻译 | ✅ 完成 | messageId + contentHash |
| 长文本分片 | ✅ 完成 | 按段落/句子切分 |
| 翻译显示 UI | ✅ 完成 | 语言标签 + 纯文本/Markdown 切换 + 复制/重试 + 失败重试 |
| 确认框（半自动模式） | ✅ 完成 | 原文纯文本 + 译文编辑 + 重置 + Enter 快捷键 |
| Popup 设置页 | ✅ 完成 | 翻译模式/Provider/语言方向/主题/Playground 开关 |
| Theme 管理 | ✅ 完成 | 解耦到各适配器 observeTheme() + 站点主题接管 |
| Translation Playground | ✅ 完成 | 浮窗式翻译面板，可拖拽 |
| 语言变体跳过 | ✅ 完成 | translateVariants 设置 + getLanguageGroup 分组 |

## Phase 2 待实现

| 模块 | 优先级 | 说明 |
|------|--------|------|
| AI Studio 适配器 | 高 | |
| Copilot / DeepSeek 适配器 | 高 | docs/ 已有 DOM 分析 |
| 双语模式 | 中 | |
| 悬停预览 | 中 | |
| Provider 自动切换 | 中 | |

## Phase 3 待实现

| 模块 | 优先级 | 说明 |
|------|--------|------|
| Native Translator API | 高 | 浏览器本地翻译 |
| 术语库 (Glossary) | 中 | |
| AI 翻译增强 | 中 | |
| 会话导出 / 双语导出 | 低 | |

## 已知问题

- Google 翻译 Provider 依赖非官方 API，可能不稳定
- Edge Translator API 可能需要认证头
- ChatGPT DOM 结构可能随版本变化，选择器需持续维护
- Gemini 使用 Angular，DOM 会被重渲染，overlay 不能插入动态内容区（详见 docs/gemini/）
- Gemini 不能使用复制按钮获取 Markdown，会触发 toast 通知
- 虚拟滚动场景下 `data-lf-translated` 标记可能丢失，需结合 contentHash + 缓存判断
- 自定义 HTTP Provider 的 responsePath 配置对用户有一定理解门槛

## 翻译架构

两条管线共用 `translateMarkdown()` (Markdown AST)，详见 [docs/translation-pipeline.md](docs/translation-pipeline.md)。

```
输入: 用户文本 → Markdown AST 翻译 → TranslationManager 逐段翻译 → 写回输入框
输出: AI 回复 DOM → ExtractorChain 降级提取 Markdown → Markdown AST 翻译 → TranslationManager 逐段翻译 → overlay 显示
```

**核心原则**：
- Markdown ≠ 正则语言，必须走 AST 解析，禁止正则保护/恢复方案
- 禁止 `__LF_SEP__` 拼接/拆分，逐段独立翻译+缓存
- 输入翻译使用 `translateMarkdown()` (AST 重构)，输出翻译也使用 `translateMarkdown()`
- `translateMarkdownInPlace()` 用于需要保留原始格式的场景（原地替换文本）

## 注意事项

- Plasmo 入口文件必须在 `src/` 目录下（`src/content.ts`, `src/popup.tsx`）
- PowerShell 不支持 `&&`，需用 `;` 或分步执行
- npm 与 pnpm 的 node_modules 结构不兼容，不要混用
- `@plasmohq/storage` 用于设置存储，IndexedDB 用于翻译缓存
- 缓存 key 包含版本号（`CACHE_KEY_VERSION = 2`），升级时 bump 版本号即可自动失效旧缓存
- 缓存 key 不再包含 `sourceLanguage`（v2 变更），格式为 `SHA-256(v2:text:targetLanguage:provider)`
- IndexedDB 版本为 6，升级时会删除旧 store 重建
- `isSendingByExtension` 标志用于区分扩展自身触发的发送和用户手动发送，避免重复翻译
- Playground 在所有页面可用（非 AI 对话网站也可使用），由 `playgroundEnabled` 设置控制，支持通过 `playgroundExcludedSites` 排除特定网站
- i18n 使用 `t(key, lang)` 函数，key 格式为 `模块.功能`，10 种语言同步维护（"Translation Playground" 暂不翻译）
