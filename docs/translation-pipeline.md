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
│  AI 回复 DOM → 获取 Markdown → Markdown AST 翻译 → 显示翻译  │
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
│  2c. texts.join(SEP)             │  用分隔符拼接文本
│      SEP = "\n\n__LF_SEP__\n\n"  │
│                                  │
│  2d. translateFn(texts)          │  调用翻译引擎
│      → 拆分 chunk               │
│      → 逐 chunk 翻译            │
│      → split(SEP) 还原           │
│                                  │
│  2e. segments[i].replace(t)      │  写回 token 树
│                                  │
│  2f. tokensToMarkdown(tokens)    │  重建 Markdown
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
│    (防抖 + 状态检测 + 30s 超时)                   │
└──────────┬───────────────────────────────────────┘
           │
           ▼
┌──────────────────────────────────────────────────┐
│ 2. SiteAdapter.getResponseText(element)          │  获取纯文本（用于判空/检测语言）
└──────────┬───────────────────────────────────────┘
           │
           ▼
┌──────────────────────────────────────────────────┐
│ 3. 获取 Markdown 文本（优先级递减）               │
│                                                  │
│  3a. SiteAdapter.getResponseMarkdown(element)    │  ★ 优先：站点原生复制按钮
│      拦截 clipboard.writeText                    │  ChatGPT 复制按钮写入的
│      点击复制按钮                                 │  text/plain 就是原始 Markdown
│      捕获剪贴板数据                               │  最准确，保留所有格式
│      → string | null                             │
│                                                  │
│  3b. htmlToMarkdown(originalHTML)                │  降级：Turndown HTML→Markdown
│      (src/utils/overlay.ts)                      │  从 .markdown 元素的 innerHTML
│      TurndownService + GFM plugin                │  转换为 Markdown
│      → string                                    │
│                                                  │
│  3c. getResponseText(element)                    │  兜底：纯文本
│      → string                                    │  无格式信息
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
│  4c. texts.join("\n\n__LF_SEP__\n\n")            │  拼接为翻译输入
│                                                  │
│  4d. 翻译引擎处理                                 │
│      4d-1. 查缓存 (IndexedDB, SHA-256 key)       │
│      4d-2. chunkText() 长文本分片                 │
│      4d-3. TranslatorManager.translate()         │
│             多 Provider 容错自动降级              │
│      4d-4. split(SEP) 还原为独立翻译              │
│                                                  │
│  4e. segments[i].replace(translated)             │  写回 token 树
│                                                  │
│  4f. tokensToMarkdown(tokens)                    │  重建 Markdown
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
│  6c. insertTranslationOverlay(element, overlay)  │  插入到 DOM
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

Step 3a 获取的 Markdown（原生复制按钮）：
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

Step 4f 重建的翻译 Markdown：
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
src/adapters/types.ts    — 接口定义
src/adapters/chatgpt.ts  — ChatGPT 实现
```

| 方法 | 输入管线 | 输出管线 | 说明 |
|------|---------|---------|------|
| `isMatch()` | - | - | 判断当前页面是否匹配 |
| `getInputElement()` | ✓ | - | 获取输入框元素 |
| `getInputText()` | ✓ | - | 读取输入文本 |
| `setInputText(text)` | ✓ | - | 写入翻译后的文本 |
| `sendMessage()` | ✓ | - | 模拟发送 |
| `getResponseElements()` | - | ✓ | 获取所有 AI 回复元素 |
| `getResponseText(el)` | - | ✓ | 获取纯文本（判空/语言检测） |
| `getResponseMarkdown?(el)` | - | ✓ | ★ 可选，优先：站点原生 Markdown |
| `isTranslated(el)` | - | ✓ | 是否已翻译 |
| `markTranslated(el, id)` | - | ✓ | 标记已翻译 |
| `getMessageId(el)` | - | ✓ | 消息唯一 ID |
| `observeMessages(cb, role)` | - | ✓ | 监听新消息（含角色区分） |

**新增站点适配器时**：
- 必须实现所有非可选方法
- 强烈建议实现 `getResponseMarkdown()`，通过拦截站点原生复制按钮获取原始 Markdown
- 如果站点没有复制按钮，会降级到 Turndown HTML→Markdown 转换

### 3.2 Markdown AST 翻译（markdown-ast.ts）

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

### 3.3 HTML ↔ Markdown 转换（overlay.ts）

```
src/utils/overlay.ts
```

| 函数 | 方向 | 库 | 说明 |
|------|------|-----|------|
| `htmlToMarkdown(html)` | HTML → Markdown | Turndown + GFM | 降级方案 |
| `markdownToHtml(md)` | Markdown → HTML | Marked | 渲染翻译结果 |

### 3.4 翻译引擎（providers/）

```
src/providers/types.ts   — Translator 接口
src/providers/manager.ts — 多 Provider 容错管理
src/providers/google-free.ts — Google Free 翻译
src/providers/edge.ts        — Edge Translator
src/providers/ai.ts          — AI Provider (OpenAI/Gemini/Ollama)
```

Manager 自动降级：Google Free → Edge → AI → ...

### 3.5 缓存（storage/cache.ts）

```
src/storage/cache.ts — IndexedDB 翻译缓存
```

- Key: SHA-256(originalText + sourceLang + targetLang + provider)
- 命中缓存时跳过翻译 API 调用

---

## 四、新增 AI Chat 站点适配指南

以适配 Gemini 为例：

### 4.1 创建适配器

```typescript
// src/adapters/gemini.ts
import type { SiteAdapter } from "./types"

export class GeminiAdapter implements SiteAdapter {
  readonly name = "gemini"

  isMatch(): boolean {
    return window.location.hostname.includes("gemini.google.com")
  }

  // ... 实现所有方法

  async getResponseMarkdown(element: Element): Promise<string> {
    // 1. 尝试拦截 Gemini 的复制按钮
    // 2. 如果没有复制按钮，返回 null（会降级到 htmlToMarkdown）
    return null
  }
}
```

### 4.2 注册适配器

```typescript
// src/adapters/index.ts
import { GeminiAdapter } from "./gemini"

const adapters = [new ChatGPTAdapter(), new GeminiAdapter()]
```

### 4.3 关键注意事项

1. **`getResponseMarkdown()` 是最重要的优化点**
   - 优先拦截站点原生复制按钮获取 Markdown
   - 比 Turndown 转换更准确（代码块语言、表格、公式等）
   - 如果站点没有复制按钮，返回 `null` 即可自动降级

2. **DOM 选择器需要持续维护**
   - AI Chat 站点 DOM 结构可能频繁变化
   - 建议使用 `data-*` 属性而非 CSS class 名

3. **流式输出检测**
   - 需要正确判断 AI 回复何时完成
   - 在 `CompletionDetector` 中添加站点特定的检测逻辑

4. **输入框交互**
   - 不同站点使用不同的输入方式（textarea / contenteditable / ProseMirror）
   - `setInputText()` 需要触发正确的框架事件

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
  → string (Markdown, 来自复制按钮或 Turndown)
  → Token[] (marked lexer)
  → string[] (可翻译文本节点)
  → string (拼接 + 分隔符)
  → string (翻译引擎输出)
  → string[] (split 还原)
  → Token[] (写回 token 树)
  → string (重建 Markdown)
  → string (HTML, Marked 渲染)
  → Element (overlay DOM)
      输出: 语言标签 + SegmentedButton(纯文本/Markdown) + 内容 + 复制/重试
      输入: 语言标签(右对齐) + 纯文本内容
      失败: 失败提示 + 重试按钮
```
