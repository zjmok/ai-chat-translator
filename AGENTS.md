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
├── providers/              # 翻译引擎层
│   ├── types.ts            # Translator 接口定义
│   ├── google-free.ts      # Google Free Provider
│   ├── edge.ts             # Edge Translator Provider
│   ├── ai.ts               # AI Provider (OpenAI/Gemini/Ollama)
│   ├── manager.ts          # 多 Provider 容错管理
│   └── index.ts
├── adapters/               # 网站适配器层
│   ├── types.ts            # SiteAdapter 接口定义
│   ├── chatgpt.ts          # ChatGPT 适配器
│   ├── gemini.ts           # Gemini 适配器
│   ├── claude.ts           # Claude 适配器
│   └── index.ts
├── storage/                # 存储层
│   ├── cache.ts            # IndexedDB 翻译缓存
│   ├── settings.ts         # 用户设置（@plasmohq/storage）
│   └── index.ts
└── utils/                  # 工具层
    ├── markdown-ast.ts     # Markdown AST 翻译（核心）
    ├── dom-walker.ts       # DOM TreeWalker 文本提取
    ├── completion.ts       # 流式完成检测
    ├── overlay.ts          # 翻译显示 UI
    ├── overlay.css         # 翻译显示样式
    └── index.ts            # hashText, chunkText
```

## 架构原则

1. **Provider 插件化**：禁止业务代码直接依赖翻译引擎，统一通过 `Translator` 接口
2. **网站适配器模式**：禁止业务逻辑写死网站选择器，统一通过 `SiteAdapter` 接口
3. **DOM 不可破坏**：禁止 `innerHTML` 覆盖原消息，必须插入翻译层
4. **增量翻译**：禁止每次扫描整个会话，仅处理新增消息

## 关键接口

### Translator

```ts
interface Translator {
  readonly name: string
  translate(req: TranslateRequest): Promise<TranslateResult>
  isSupported(source: Language, target: Language): boolean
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
  getResponseMarkdown?(element: Element): Promise<string>  // 优先：站点原生 Markdown
  isTranslated(element: Element): boolean
  markTranslated(element: Element, id: string): void
  getMessageId(element: Element): string
  observeMessages(callback: (element: Element, role: "user" | "assistant") => void): () => void
  insertOverlay?(element: Element, overlay: HTMLElement, role: "user" | "assistant"): void
}
```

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
| Translator 接口 + Google Free Provider | ✅ 完成 | |
| Edge Translator Provider | ✅ 完成 | |
| AI Provider (OpenAI/Gemini/Ollama) | ✅ 完成 | |
| 多 Provider 容错 (Manager) | ✅ 完成 | 自动降级 |
| ChatGPT 适配器 | ✅ 完成 | 输入拦截 + 输出监听 + 原生 Markdown 获取 |
| Gemini 适配器 | ✅ 完成 | 延迟插入 + Angular 重渲染规避 + htmlToMarkdown |
| Claude 适配器 | ✅ 完成 | TipTap ProseMirror + htmlToMarkdown |
| Markdown AST 翻译 | ✅ 完成 | 替代正则保护方案，精准翻译 |
| DOM TreeWalker 文本提取 | ✅ 完成 | 输入框 contenteditable 文本提取 |
| 流式完成检测 | ✅ 完成 | 防抖 + 状态检测 + 30s 超时 |
| 翻译缓存 (IndexedDB) | ✅ 完成 | SHA-256 key |
| 增量翻译 | ✅ 完成 | messageId + contentHash |
| 长文本分片 | ✅ 完成 | 按段落/句子切分 |
| 翻译显示 UI | ✅ 完成 | 语言标签 + 纯文本/Markdown 切换 + 复制/重试 + 失败重试 |
| 确认框（半自动模式） | ✅ 完成 | 原文纯文本 + 译文编辑 + 重置 |
| Popup 设置页 | ✅ 完成 | 翻译模式/显示模式/Provider/语言方向 |

## Phase 2 待实现

| 模块 | 优先级 | 说明 |
|------|--------|------|
| Gemini 适配器 | 高 | ✅ 已完成 |
| Claude 适配器 | 高 | ✅ 已完成 |
| AI Studio 适配器 | 高 | |
| 双语模式 | 中 | |
| 悬停预览 | 中 | |
| Provider 自动切换 | 中 | |

## Phase 3 待实现

| 模块 | 优先级 | 说明 |
|------|--------|------|
| Native Translator API | 高 | 浏览器本地翻译 |
| OpenAI / Gemini / Ollama Provider | 中 | |
| 术语库 (Glossary) | 中 | |
| AI 翻译增强 | 中 | |
| 会话导出 / 双语导出 | 低 | |

## 已知问题

- Google Free Provider 依赖非官方 API，可能不稳定
- Edge Translator API 可能需要认证头
- ChatGPT DOM 结构可能随版本变化，选择器需持续维护
- Gemini 使用 Angular，DOM 会被重渲染，overlay 不能插入动态内容区（详见 docs/gemini/）
- Gemini 不能使用复制按钮获取 Markdown，会触发 toast 通知
- 虚拟滚动场景下 `data-lf-translated` 标记可能丢失，需结合 contentHash + 缓存判断

## 翻译架构

两条管线共用 `translateMarkdown()` (Markdown AST)，详见 [docs/translation-pipeline.md](docs/translation-pipeline.md)。

```
输入: 用户文本 → Markdown AST 翻译 → 写回输入框
输出: AI 回复 DOM → 获取 Markdown → Markdown AST 翻译 → overlay 显示
```

**核心原则**：Markdown ≠ 正则语言，必须走 AST 解析，禁止正则保护/恢复方案。

## 注意事项

- Plasmo 入口文件必须在 `src/` 目录下（`src/content.ts`, `src/popup.tsx`）
- PowerShell 不支持 `&&`，需用 `;` 或分步执行
- npm 与 pnpm 的 node_modules 结构不兼容，不要混用
- `@plasmohq/storage` 用于设置存储，IndexedDB 用于翻译缓存
