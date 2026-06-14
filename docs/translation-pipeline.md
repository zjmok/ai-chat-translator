# LinguaFlow 翻译管线完整流程

## 总览

LinguaFlow 有两条翻译管线，分别处理用户输入和 AI 输出：

```
┌─────────────────────────────────────────────────────┐
│                    用户输入管线                       │
│  用户输入 Markdown → Markdown AST 翻译 → 写回输入框  │
└─────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────┐
│                       AI 输出管线                             │
│  AI 回复 DOM → ExtractorChain 降级提取 → Markdown AST 翻译   │
│  → TranslationManager 逐段翻译 → 显示翻译                    │
└──────────────────────────────────────────────────────────────┘
```

---

## 一、用户输入管线（Input Pipeline）

用户在 AI Chat 输入框中输入母语文本，翻译为站点语言后发送。

### 完整流程

```
用户输入文本
    │
    ▼
┌──────────────────────────────────┐
│ 1. SiteAdapter.getInputText()    │  从输入框获取原始文本
│    输出: string                  │  (textarea.value / contenteditable.innerText)
└──────────┬───────────────────────┘
           │
           ▼
┌──────────────────────────────────┐
│ 2. translateMarkdown()           │  Markdown AST 翻译
│    (src/utils/markdown-ast.ts)   │
│                                  │
│  2a. marked.lexer(text)          │  解析为 token 树
│      → [heading, paragraph,      │
│         list, code, link, ...]   │
│                                  │
│  2b. extractFromTokens(tokens)   │  递归提取可翻译文本节点
│      跳过: code, codespan        │  代码块/行内代码不翻译
│      保留: link URL, 图片 URL    │  URL 不翻译，只翻译 alt text
│      → [{text, replace}, ...]    │
│                                  │
│  2c. TranslationManager          │  逐段翻译（无 __LF_SEP__）
│      .translateBatch(texts)      │  每段独立缓存 + 独立翻译
│                                  │
│  2d. segments[i].replace(t)      │  写回 token 树
│                                  │
│  2e. tokensToMarkdown(tokens)    │  重建 Markdown
│      → 输出翻译后的 Markdown     │
└──────────┬───────────────────────┘
           │
           ▼
┌──────────────────────────────────┐
│ 3. SiteAdapter.setInputText()    │  写回输入框
│    SiteAdapter.sendMessage()     │  发送消息
└──────────────────────────────────┘
```

### 数据示例

输入：
```markdown
# 你好
请访问 `https://example.com` 查看详情
```

AST 提取的文本节点：
```
["你好", "请访问 ", "查看详情"]
```

翻译后写回：
```markdown
# Hello
Please visit `https://example.com` for details
```

---

## 二、AI 输出管线（Output Pipeline）

AI 回复渲染到 DOM 后，提取 Markdown 文本，翻译并显示。

### 完整流程

```
AI 回复 DOM Element
    │
    ▼
┌──────────────────────────────────────────────────┐
│ 1. CompletionDetector.waitForCompletion()        │  等待流式输出完成
│    (adapter 专用检测器)                           │
└──────────┬───────────────────────────────────────┘
           │
           ▼
┌──────────────────────────────────────────────────┐
│ 2. SiteAdapter.getResponseText(element)          │  获取纯文本（用于判空/检测语言）
└──────────┬───────────────────────────────────────┘
           │
           ▼
┌──────────────────────────────────────────────────┐
│ 3. ExtractorChain.extract(element)               │  Markdown 提取降级链
│    (src/utils/extractor.ts)                      │
│                                                  │
│  3a. NativeCopyExtractor                         │  ★ 优先：拦截站点复制按钮
│      adapter.getCopyButton?(element)             │  ChatGPT/Claude 可用
│      → 拦截 clipboard.writeText                  │  Gemini 不可用（toast 干扰）
│      → 点击复制按钮                              │
│      → 捕获剪贴板数据                             │
│      → string | null                             │
│                                                  │
│  3b. HtmlMarkdownExtractor                       │  降级：Turndown HTML→Markdown
│      adapter.getResponseHTML(element)            │  从内容元素的 innerHTML
│      → htmlToMarkdown(html)                      │  转换为 Markdown
│      → string | null                             │
│                                                  │
│  3c. PlainTextExtractor                          │  兜底：纯文本
│      adapter.getResponseText(element)            │  无格式信息
│      → string | null                             │
│                                                  │
│  3d. 最终 fallback                               │  所有 extractor 失败时
│      adapter.getResponseText(element)            │  返回纯文本
└──────────┬───────────────────────────────────────┘
           │ markdownText: string
           ▼
┌──────────────────────────────────────────────────┐
│ 4. translateMarkdown(markdownText, translateFn)  │  Markdown AST 翻译
│    (src/utils/markdown-ast.ts)                   │
│                                                  │
│  4a. marked.lexer(markdownText)                  │  解析为 token 树
│      → [heading, paragraph, table, list,         │
│         code, blockquote, ...]                   │
│                                                  │
│  4b. extractFromTokens(tokens)                   │  递归提取可翻译文本
│      跳过:                                       │
│        - code (代码块)                            │
│        - codespan (行内代码)                      │
│        - html (原始 HTML)                         │
│      翻译:                                       │
│        - heading text                            │
│        - paragraph text                          │
│        - list item text                          │
│        - table cell text                         │
│        - blockquote text                         │
│        - link text (不翻译 URL)                   │
│        - image alt text (不翻译 URL)              │
│      → [{text, replace}, ...]                    │
│                                                  │
│  4c. TranslationManager.translateBatch(texts)    │  逐段翻译
│      for each segment:                           │  无 __LF_SEP__ 拼接
│        查缓存 → 命中返回                          │  每段独立缓存
│        未命中: chunkText → 逐 chunk 翻译 → 写缓存 │
│                                                  │
│  4d. segments[i].replace(translated)             │  写回 token 树
│                                                  │
│  4e. tokensToMarkdown(tokens)                    │  重建 Markdown
│      块级元素间: \n\n                             │
│      表格行间: \n                                 │
│      列表项间: \n                                 │
│      → translatedMarkdown: string                │
└──────────┬───────────────────────────────────────┘
           │ translatedMarkdown: string
           ▼
┌──────────────────────────────────────────────────┐
│ 5. 语言检测 & 跳过判断                            │
│                                                  │
│  5a. normalizeLanguage(detectedSourceLang)        │  标准化语言代码
│  5b. 检测语言 == 母语 → 跳过翻译                  │
│  5c. 语言变体同组 (zh/zh-hant/yue) → 跳过         │
└──────────┬───────────────────────────────────────┘
           │
           ▼
┌──────────────────────────────────────────────────┐
│ 6. createTranslationOverlay()                    │  创建翻译显示层
│    (src/utils/overlay.ts)                        │
│                                                  │
│  6a. markdownToHtml(translatedMarkdown)          │  Markdown → HTML (Marked)
│      marked.parse(translatedMarkdown)            │  用于渲染翻译结果
│                                                  │
│  6b. 构建 overlay DOM                            │
│      输出 (align=left):                          │
│        - 语言标签: EN → 中文                      │
│        - SegmentedButton: [纯文本] [Markdown]    │
│          默认 Markdown，可切换                    │
│        - 翻译内容区 (HTML 渲染 / 纯文本)          │
│        - 复制 + 重新翻译按钮                      │
│      输入 (align=right):                         │
│        - 语言标签: 中文 → EN (右对齐)             │
│        - 翻译内容区 (纯文本，无切换)              │
│      失败:                                       │
│        - 失败提示 + 重新翻译按钮                  │
│                                                  │
│  6c. adapter.insertOverlay?()                    │  插入到 DOM
│      或默认插入方式                               │
│      不破坏原始消息 DOM                           │
│      翻译层独立插入                               │
└──────────────────────────────────────────────────┘
```

### 数据示例

AI 输出 DOM：
```html
<div class="markdown">
  <h3>Italy</h3>
  <ul>
    <li>Pizza</li>
    <li>Lasagna</li>
  </ul>
  <pre><code class="language-python">print("hello")</code></pre>
</div>
```

Step 3a 获取的 Markdown（NativeCopyExtractor，ChatGPT/Claude）：
```markdown
### Italy

- Pizza
- Lasagna

```python
print("hello")
```

Step 3b 获取的 Markdown（HtmlMarkdownExtractor，Gemini 降级）：
```markdown
### Italy

- Pizza
- Lasagna

```python
print("hello")
```

Step 4b 提取的文本节点：
```
["Italy", "Pizza", "Lasagna"]
```
（`print("hello")` 被跳过）

Step 4c TranslationManager 逐段翻译：
```
"Italy" → 缓存未命中 → 翻译 → "意大利" → 写缓存
"Pizza" → 缓存未命中 → 翻译 → "披萨" → 写缓存
"Lasagna" → 缓存未命中 → 翻译 → "千层面" → 写缓存
```

Step 4e 重建的翻译 Markdown：
```markdown
### 意大利

- 披萨
- 千层面

```python
print("hello")
```

Step 6a 渲染为 HTML 显示。

---

## 三、核心模块职责

### 3.1 SiteAdapter（站点适配器）

```
src/adapters/types.ts        — 接口定义
src/adapters/constants.ts    — 共享常量
src/adapters/overlay-utils.ts — Overlay 插入工具
src/adapters/chatgpt.ts      — ChatGPT 实现
src/adapters/gemini.ts       — Gemini 实现
src/adapters/claude.ts       — Claude 实现
```

| 方法 | 输入管线 | 输出管线 | 说明 |
|------|---------|---------|------|
| `isMatch()` | - | - | 判断当前页面是否匹配 |
| `getInputElement()` | ✓ | - | 获取输入框元素 |
| `getInputText()` | ✓ | - | 读取输入文本 |
| `setInputText(text)` | ✓ | - | 写入翻译后的文本 |
| `sendMessage()` | ✓ | - | 模拟发送 |
| `getSendButton()` | ✓ | - | 获取发送按钮（loading 状态） |
| `getResponseElements()` | - | ✓ | 获取所有 AI 回复元素 |
| `getResponseText(el)` | - | ✓ | 获取纯文本（判空/语言检测） |
| `getResponseHTML(el)` | - | ✓ | 获取 HTML（HtmlMarkdownExtractor） |
| `getCopyButton?(el)` | - | ✓ | ★ 可选，NativeCopyExtractor 使用 |
| `isTranslated(el)` | - | ✓ | 是否已翻译 |
| `markTranslated(el, id)` | - | ✓ | 标记已翻译 |
| `getMessageId(el)` | - | ✓ | 消息唯一 ID |
| `observeMessages(cb, role)` | - | ✓ | 监听新消息（含角色区分） |
| `insertOverlay?()` | - | ✓ | ★ 可选，自定义 overlay 插入位置 |
| `getUserMessageElements()` | - | ✓ | 获取所有用户消息元素 |
| `createCompletionDetector()` | - | ✓ | 创建站点专用完成检测器 |
| `observeTheme?()` | - | - | ★ 可选，监听主题变化 |

**新增站点适配器时**：
- 必须实现所有非可选方法
- 强烈建议实现 `getCopyButton()`，通过拦截站点原生复制按钮获取原始 Markdown
- 如果站点复制按钮有副作用（如 Gemini 的 toast 通知），不实现即可自动降级

### 3.2 ExtractorChain（Markdown 提取降级链）

```
src/utils/extractor.ts
```

| 类 | 作用 | 优先级 |
|------|------|------|
| `ExtractorChain` | 按顺序尝试各 extractor，首个非空结果胜出 | — |
| `NativeCopyExtractor` | 拦截站点复制按钮的剪贴板写入 | 最高 |
| `HtmlMarkdownExtractor` | Turndown HTML→Markdown 转换 | 中 |
| `PlainTextExtractor` | 纯文本兜底 | 最低 |

**各平台降级策略**：

| 平台 | NativeCopy | HtmlMarkdown | PlainText |
|------|-----------|-------------|-----------|
| ChatGPT | ✓ (复制按钮) | ✓ | ✓ |
| Claude | ✓ (复制按钮) | ✓ | ✓ |
| Gemini | ✗ (toast 干扰) | ✓ (首选) | ✓ |

### 3.3 TranslationManager（逐段翻译）

```
src/translation/manager.ts
```

| 方法 | 作用 |
|------|------|
| `translateBatch(texts, source, target)` | 逐段翻译，每段独立缓存 |

**核心改进**：消除 `__LF_SEP__` 拼接/拆分模式。

旧方案：
```
texts.join("__LF_SEP__") → 翻译整段 → split("__LF_SEP__")
```
问题：Google Translate 会修改 `__LF_SEP__`（如翻译为 `__LF_九月__`）。

新方案：
```
for each text in texts:
  查缓存 → 命中返回
  chunkText → 逐 chunk 翻译 → 写缓存
```
每段独立缓存+翻译，无需分隔符。

### 3.4 Markdown AST 翻译（markdown-ast.ts）

```
src/utils/markdown-ast.ts
```

| 函数 | 作用 |
|------|------|
| `translateMarkdown(md, translateFn)` | 主入口：Markdown → AST → 翻译 → Markdown |
| `extractTranslatableTexts(md)` | 调试用：提取可翻译文本列表 |

**跳过的 token 类型**：
- `code` — 代码块
- `codespan` — 行内代码
- `html` — 原始 HTML

**翻译的 token 类型**：
- `heading` → 文本
- `paragraph` → 文本
- `text` → 文本
- `strong` / `em` / `del` → 内联文本
- `link` → 链接文本（URL 不翻译）
- `image` → alt 文本（URL 不翻译）
- `list` / `list_item` → 项文本
- `table` → 单元格文本
- `blockquote` → 引用文本

**重建规则**：
- 块级元素之间：`\n\n`（空行分隔）
- 表格行之间：`\n`（无空行）
- 列表项之间：`\n`（无空行）
- 嵌套列表：缩进 2 空格

### 3.5 HTML ↔ Markdown 转换（markdown.ts）

```
src/utils/markdown.ts
```

| 函数 | 方向 | 库 | 说明 |
|------|------|-----|------|
| `htmlToMarkdown(html)` | HTML → Markdown | Turndown + GFM | HtmlMarkdownExtractor 使用 |
| `markdownToHtml(md)` | Markdown → HTML | Marked | overlay 渲染翻译结果 |

### 3.6 翻译引擎（providers/）

```
src/providers/types.ts   — Translator 接口
src/providers/manager.ts — 多 Provider 容错管理
src/providers/google-free.ts — Google Free 翻译
src/providers/edge.ts        — Edge Translator
src/providers/ai.ts          — AI Provider (OpenAI/Gemini/Ollama)
```

Manager 自动降级：Google Free → Edge → AI → ...

### 3.7 缓存（storage/cache.ts）

```
src/storage/cache.ts — IndexedDB 翻译缓存
```

- Key: `SHA-256(V{CACHE_KEY_VERSION}:originalText + sourceLang + targetLang + provider)`
- `CACHE_KEY_VERSION = 1`：bump 版本号即可自动失效旧缓存
- 命中缓存时跳过翻译 API 调用

### 3.8 SPA 导航检测（navigation.ts）

```
src/utils/navigation.ts
```

| 函数 | 作用 |
|------|------|
| `onUrlChange(callback)` | History API 拦截，替代 URL 轮询 |

拦截 `pushState`、`replaceState`、`popstate` 事件，检测 SPA 路由变化。

---

## 四、新增 AI Chat 站点适配指南

以适配新站点为例：

### 4.1 创建适配器

```typescript
// src/adapters/newsite.ts
import type { SiteAdapter, CompletionDetector } from "./types"
import { DebounceCompletionDetector } from "./types"
import { TRANSLATED_ATTR, MESSAGE_ID_ATTR } from "./constants"

export class NewSiteAdapter implements SiteAdapter {
  readonly name = "newsite"

  isMatch(): boolean {
    return window.location.hostname.includes("newsite.example.com")
  }

  // ... 实现所有必要方法

  getCopyButton(element: Element): Element | null {
    // 返回复制按钮元素，NativeCopyExtractor 会拦截剪贴板
    // 如果复制按钮有副作用，不实现此方法即可
    return element.querySelector('button[aria-label="Copy"]')
  }

  createCompletionDetector(): CompletionDetector {
    return new DebounceCompletionDetector()
  }
}
```

### 4.2 注册适配器

```typescript
// src/adapters/index.ts
import { NewSiteAdapter } from "./newsite"

const adapters = [new ChatGPTAdapter(), new GeminiAdapter(), new ClaudeAdapter(), new NewSiteAdapter()]
```

### 4.3 关键注意事项

1. **`getCopyButton()` 是最重要的优化点**
   - 优先拦截站点原生复制按钮获取 Markdown
   - 比 Turndown 转换更准确（代码块语言、表格、公式等）
   - 如果站点复制按钮有副作用，不实现即可自动降级到 HtmlMarkdownExtractor

2. **DOM 选择器需要持续维护**
   - AI Chat 站点 DOM 结构可能频繁变化
   - 建议使用 `data-*` 属性和 `aria-label` 而非 CSS class 名
   - 向上遍历查找比硬编码层级数更健壮

3. **流式输出检测**
   - 实现 `createCompletionDetector()` 返回站点专用检测器
   - 如果站点有明确的流式标识（如 Claude 的 `data-is-streaming`），可自定义检测器
   - 否则使用通用 `DebounceCompletionDetector`

4. **输入框交互**
   - 不同站点使用不同的输入方式（textarea / contenteditable / ProseMirror）
   - `setInputText()` 需要触发正确的框架事件

5. **Theme 管理**
   - 实现 `observeTheme()` 监听站点主题变化
   - 通过 MutationObserver 监听 `class` 或 `data-*` 属性变化

---

## 五、数据流总结

### 输入管线数据格式变化

```
string (用户输入)
  → string (Markdown AST 翻译后)
  → string (写入输入框)
```

### 输出管线数据格式变化

```
Element (DOM)
  → string (Markdown, ExtractorChain 降级提取)
  → Token[] (marked lexer)
  → string[] (可翻译文本节点)
  → string[] (TranslationManager 逐段翻译)
  → Token[] (写回 token 树)
  → string (重建 Markdown)
  → string (HTML, Marked 渲染)
  → Element (overlay DOM)
      输出: 语言标签 + SegmentedButton(纯文本/Markdown) + 内容 + 复制/重试
      输入: 语言标签(右对齐) + 纯文本内容
      失败: 失败提示 + 重试按钮
```
