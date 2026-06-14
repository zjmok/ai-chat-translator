# AI Chat Translator

AI 对话实时翻译助手 — 在 ChatGPT、Gemini、Claude 等 AI 对话网站中，用户全程使用母语。

## 工作原理

```
用户输入中文 → 自动翻译英文 → 发送给 AI
AI 返回英文 → 自动翻译中文 → 用户阅读中文
```

## 功能

- **输入翻译**：自动翻译用户输入后发送给 AI
- **输出翻译**：AI 回复自动翻译为用户语言显示
- **半自动模式**：翻译前弹出确认框，可编辑译文或直接发送原文
- **流式检测**：智能检测 AI 流式输出完成，避免重复翻译
- **内容保护**：代码块、数学公式、Markdown 格式不被翻译（Markdown AST 解析）
- **翻译缓存**：IndexedDB 缓存，相同内容不重复请求
- **多引擎容错**：首选引擎失败自动降级到备用引擎
- **长文本分片**：超长内容自动切分翻译后合并
- **语言变体跳过**：检测到源语言与目标语言同族时自动跳过（可配置）
- **Translation Playground**：浮窗式翻译测试面板，任意页面可用

## 支持网站

| 网站 | 状态 |
|------|------|
| ChatGPT | ✅ 已支持 |
| Gemini | ✅ 已支持 |
| Claude | ✅ 已支持 |
| AI Studio | 🔜 Phase 2 |
| Copilot / DeepSeek | 🔜 Phase 2 |

## 翻译引擎

| 引擎 | 状态 | 说明 |
|------|------|------|
| Edge Translator | ✅ 已支持 | 微软 Edge 翻译 API |
| Google Free | ✅ 已支持 | Google 翻译非官方 API |
| AI 自定义 | ✅ 已支持 | OpenAI 兼容 API (OpenAI/Gemini/Ollama 等) |
| 高级自定义 | ✅ 已支持 | 通用 HTTP 翻译 API，可配置任意翻译服务 |
| Native Translator API | 🔜 Phase 3 | 浏览器本地翻译 |

## 支持语言

`zh` | `zh-hant` | `yue` | `en` | `ja` | `ko` | `de` | `fr` | `es` | `ru` | `pt`

## 开发

```powershell
npm install
npm run dev      # 开发模式（热更新）
npm run build    # 生产构建
npm run package  # 打包 zip
```

构建产物在 `build/chrome-mv3-prod/`，在 Chrome 扩展管理页加载该目录即可。

## 项目结构

```
src/
├── content.ts          # Content script 主入口
├── popup.tsx           # 设置页
├── providers/          # 翻译引擎（插件化）
│   ├── types.ts        # Translator 接口 + Language 类型
│   ├── google-free.ts  # Google Free Provider
│   ├── edge.ts         # Edge Translator Provider
│   ├── ai.ts           # AI Provider (OpenAI 兼容 API)
│   ├── universal-http.ts # Universal HTTP Provider
│   └── manager.ts      # 多 Provider 容错管理
├── adapters/           # 网站适配器
│   ├── types.ts        # SiteAdapter 接口
│   ├── chatgpt.ts      # ChatGPT 适配器
│   ├── gemini.ts       # Gemini 适配器
│   └── claude.ts       # Claude 适配器
├── playground/         # Translation Playground
├── translation/        # TranslationManager (逐段翻译)
├── storage/            # 缓存 + 设置
└── utils/              # Markdown AST、提取器、UI、导航检测等
```

## 架构原则

- **Provider 插件化**：统一 `Translator` 接口，业务代码不直接依赖引擎
- **网站适配器**：统一 `SiteAdapter` 接口，选择器不写死在业务逻辑中
- **DOM 不可破坏**：插入翻译层，不覆盖原消息
- **增量翻译**：仅处理新增消息，不扫描整个会话
- **逐段翻译**：每段独立缓存+翻译，禁止拼接/拆分
- **Markdown AST**：走 AST 解析翻译，禁止正则保护/恢复方案

## License

ISC
