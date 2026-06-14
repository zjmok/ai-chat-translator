# Gemini 适配器实现文档

## 概述

Gemini 适配器 (`src/adapters/gemini.ts`) 为 [gemini.google.com](https://gemini.google.com) 提供实时翻译支持。

Gemini 基于 Angular 框架，DOM 会被频繁重渲染，这是适配器实现中最大的挑战。

## DOM 结构参考

详细的 DOM 结构见同目录下的文件：

- `gemini-user-input.md` — 输入框 DOM
- `gemini-user-query.md` — 用户消息 DOM
- `gemini-model-response.md` — AI 回复 DOM

## 关键选择器

| 方法 | 选择器 | 说明 |
|------|--------|------|
| `getInputElement()` | `rich-textarea .ql-editor[contenteditable]` | Quill 富文本编辑器 |
| `getSendButton()` | `[data-test-id="send-button-container"] button` | 发送按钮 |
| `sendMessage()` | `[data-test-id="send-button-container"] button` | 发送按钮 |
| `getResponseElements()` | `model-response message-content` | AI 回复内容 |
| `getResponseText()` | `.markdown.markdown-main-panel` | Markdown 渲染区 |
| `getCopyButton()` | 不实现 | Gemini 复制按钮会触发 toast 通知 |

## 实现思路

### 1. 输入框：Quill Editor

Gemini 使用 Quill 富文本编辑器，输入框是 `.ql-editor[contenteditable]`。

- **读取**：遍历 `<p>` 子节点，按行拼接
- **写入**：`execCommand("selectAll")` + `execCommand("insertText")`
- **发送**：点击 `[data-test-id="send-button-container"] button`

### 2. Markdown 提取降级链

Gemini 适配器**不实现** `getCopyButton()`，因为复制按钮会触发 toast 通知。

ExtractorChain 降级顺序：
1. ~~NativeCopyExtractor~~ — 跳过（无 `getCopyButton`）
2. **HtmlMarkdownExtractor** — `adapter.getResponseHTML()` → Turndown HTML→Markdown
3. **PlainTextExtractor** — `adapter.getResponseText()` 纯文本兜底

### 3. Overlay 插入位置（核心难点）

Gemini 的 Angular 框架会重渲染 DOM，overlay 插入位置必须满足：
- 不在 Angular 管理的动态内容区内（会被清除）
- 在视觉上位于内容与操作按钮之间

**最终方案**：

| 角色 | 插入位置 | 原因 |
|------|----------|------|
| assistant | `.response-container-footer` **之前** | 在内容下方、按钮上方，Angular 不会清除 footer 的前驱兄弟 |
| user | `.luminous-actions-container` **之前** | 在气泡下方、按钮上方 |

### 4. 用户 Overlay 延迟插入

**问题**：用户发送消息后，Angular 会重渲染 `<user-query>` 区域，导致 overlay 被清除。

**方案**：`observeMessages` 中缓冲用户消息，等 `model-response` 出现后一起发出。

```
user-query 出现 → 缓冲，不立即翻译
model-response 出现 → 先翻译缓冲的用户消息，再翻译 AI 回复
```

此时 DOM 已稳定（Angular 已完成 model-response 渲染），overlay 不会被清除。

### 5. CompletionDetector

Gemini 使用通用的 `DebounceCompletionDetector`，无站点专用检测器。

### 6. Theme 管理

Gemini 适配器实现 `observeTheme()` 方法，通过 MutationObserver 监听 `body` 的 `class` 变化来检测主题切换。

### 7. 不使用复制按钮获取 Markdown

**问题**：Gemini 的"复制"按钮会触发 toast 通知（"已复制到剪切板"），反复翻译时 toast 不断弹出。

**方案**：不实现 `getCopyButton()`，ExtractorChain 自动跳过 NativeCopyExtractor，降级到 HtmlMarkdownExtractor。虽然格式精度略低于原生 Markdown，但避免了副作用。

## 注意事项

### Angular 重渲染

Gemini 使用 Angular 框架，以下场景会触发 DOM 重渲染：

1. **加载文档/图片**：model-response 内的 `.markdown` div 会被完全替换
2. **流式输出完成**：内容区可能被重新渲染
3. **新消息出现**：可能影响相邻元素

**规则**：overlay 永远不要插入 Angular 管理的动态内容区内部（如 `.markdown`、`.query-content`），而是插入到稳定的锚点（如 footer 之前）。

### MutationObserver 与 Angular 的交互

Angular 的变更检测可能频繁触发 MutationObserver。注意：

- 不要在 observer 回调中修改被观察的 DOM（会导致无限循环）
- 不要用 MutationObserver 监听 overlay 是否被移除后重新插入（与 Angular 对抗会导致无限循环）

### execCommand 兼容性

`document.execCommand("insertText")` 已被标记为废弃，但目前是 Plasmo content script 中操作 contenteditable 最可靠的方式。未来可能需要改用 `InputEvent`。

### 选择器维护

Gemini 的 DOM 结构可能随版本更新变化，以下选择器需要持续关注：

- `rich-textarea` — 输入框容器
- `model-response` / `user-query` — 自定义元素
- `message-content` — 消息内容
- `.response-container-footer` — 操作按钮区
- `.luminous-actions-container` — 用户操作按钮区
- `.markdown.markdown-main-panel` — Markdown 渲染区
- `[data-test-id="send-button-container"]` — 发送按钮容器

### SiteAdapter 接口

Gemini 适配器实现了 `SiteAdapter` 接口的所有必要方法，以及以下可选方法：

- `insertOverlay()` — 自定义 overlay 插入位置（Angular 重渲染规避）
- `observeTheme()` — 主题变化监听
- `getCopyButton()` — **不实现**（会触发 toast 通知）
