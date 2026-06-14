# ChatGPT 适配器实现文档

## 概述

ChatGPT 适配器 (`src/adapters/chatgpt.ts`) 为 [chatgpt.com](https://chatgpt.com) 和 [chat.openai.com](https://chat.openai.com) 提供实时翻译支持。

ChatGPT 使用 React 框架，DOM 结构相对稳定，有明确的 `data-testid` 和 `data-message-*` 属性标识。

## 关键选择器

| 方法 | 选择器 | 说明 |
|------|--------|------|
| `getInputElement()` | `#prompt-textarea` | textarea 输入框（新版本） |
| `getInputElement()` (fallback) | `[contenteditable="true"][data-placeholder]` | contenteditable 输入框（旧版本） |
| `getSendButton()` | `[data-testid="send-button"]` | 发送按钮 |
| `sendMessage()` | `[data-testid="send-button"]` / `button[aria-label="Send prompt"]` | 发送按钮 |
| `getResponseElements()` | `[data-message-author-role="assistant"]` | AI 回复消息 |
| `getResponseText()` | `.markdown` | Markdown 渲染区 |
| `getCopyButton()` | `button[data-testid="copy-turn-action-button"]` | 复制按钮 |
| `getResponseHTML()` | `.markdown` innerHTML | HTML→Markdown 降级 |
| `getMessageId()` | `[data-message-id]` | ChatGPT 内部消息 ID |
| 用户消息 | `[data-message-author-role="user"]` | 用户消息 |
| `observeMessages` container | `[class*="react-scroll-to-bottom"]` / `main` / `body` | 消息监听容器 |

## 实现思路

### 1. 输入框：Textarea / ContentEditable

ChatGPT 新版本使用 `<textarea id="prompt-textarea">`，旧版本使用 contenteditable div。

- **读取（textarea）**：`input.value`
- **读取（contenteditable）**：遍历 `<div>`/`<p>` 子节点，按行拼接
- **写入（textarea）**：通过 `HTMLTextAreaElement.prototype.value` setter 设置值，触发 `input` + `change` 事件
- **写入（contenteditable）**：`execCommand("selectAll")` + `execCommand("insertText")`
- **发送**：点击 `[data-testid="send-button"]`，若按钮 disabled 则尝试 `dispatchEvent`

### 2. Markdown 提取降级链

ChatGPT 适配器**实现** `getCopyButton()`，ExtractorChain 降级顺序：

1. **NativeCopyExtractor** — 拦截 `clipboard.writeText`，点击 `button[data-testid="copy-turn-action-button"]` 获取原始 Markdown
2. **HtmlMarkdownExtractor** — `adapter.getResponseHTML()` → Turndown HTML→Markdown
3. **PlainTextExtractor** — `adapter.getResponseText()` 纯文本兜底

ChatGPT 的复制按钮写入的 `text/plain` 就是原始 Markdown，是最准确的获取方式。

### 3. 消息监听

ChatGPT 的消息有明确的 `data-message-author-role` 属性：

- 用户消息：`[data-message-author-role="user"]`
- AI 回复：`[data-message-author-role="assistant"]`

MutationObserver 监听 `[class*="react-scroll-to-bottom"]` 容器（fallback 到 `main` / `body`）。

### 4. Overlay 插入位置

ChatGPT 不实现 `insertOverlay()`，使用默认插入方式（在目标元素之后插入）。

### 5. CompletionDetector（站点专用）

ChatGPT 有专用的 `ChatGPTCompletionDetector`，在通用防抖检测基础上增加了 **stop button 检测**：

```
流式输出中 → [data-testid="stop-button"] 存在 → 继续等待
流式输出完成 → stop button 消失 → 开始防抖计时
防抖 800ms 无变化 → 判定完成
总超时 45s → 强制完成
```

这是 ChatGPT 特有的优化：stop button 的存在/消失是流式状态的明确信号，比纯防抖更精确。

### 6. Theme 管理

ChatGPT 适配器实现 `observeTheme()` 方法，通过 MutationObserver 监听 `document.documentElement` 的 `class` 变化来检测主题切换（`dark` class 存在即为暗色主题）。

### 7. 消息 ID

优先使用 ChatGPT 内部的 `data-message-id` 属性作为消息唯一标识，fallback 到基于内容生成的 ID。

## 注意事项

### 输入框版本差异

ChatGPT 的输入框在不同版本间有变化：
- 新版本：`<textarea id="prompt-textarea">` — 使用 React 的 value setter
- 旧版本：`[contenteditable="true"][data-placeholder]` — 使用 execCommand

`setInputText()` 需要同时处理两种情况。

### 发送按钮状态

ChatGPT 的发送按钮在 ProseMirror 状态未更新时可能处于 disabled 状态。此时直接 `click()` 无效，需要 `dispatchEvent(new MouseEvent("click"))` 绕过 disabled 检查。

### 选择器维护

ChatGPT 的 DOM 结构可能随版本更新变化，以下选择器需要持续关注：

- `#prompt-textarea` — 输入框
- `[data-testid="send-button"]` — 发送按钮
- `[data-testid="stop-button"]` — 停止按钮（CompletionDetector 使用）
- `[data-message-author-role="assistant"]` — AI 回复
- `[data-message-author-role="user"]` — 用户消息
- `[data-message-id]` — 消息 ID
- `button[data-testid="copy-turn-action-button"]` — 复制按钮
- `.markdown` — Markdown 渲染区

### 与其他适配器的差异

| 方面 | ChatGPT | Gemini | Claude |
|------|---------|--------|--------|
| 框架 | React | Angular | React |
| 编辑器 | textarea / contenteditable | Quill | TipTap ProseMirror |
| CompletionDetector | 专用（stop button 检测） | 通用防抖 | 通用防抖 |
| Markdown 提取 | NativeCopy（复制按钮） | HtmlMarkdown（不能用复制按钮） | NativeCopy（复制按钮） |
| 消息标识 | `data-message-author-role` | 自定义元素名 | `data-is-streaming` |
| 消息 ID | `data-message-id` | 内容 hash | 内容 hash |
| 主题检测 | `html` class 变化 | `body` class 变化 | `html` data-color-mode 变化 |
| Overlay 插入 | 默认（元素之后） | 自定义（footer 之前） | 自定义（actions 之前） |

### SiteAdapter 接口

ChatGPT 适配器实现了 `SiteAdapter` 接口的所有必要方法，以及以下可选方法：

- `getCopyButton()` — 复制按钮定位（用于 NativeCopyExtractor）
- `observeTheme()` — 主题变化监听
- `getTheme()` / `setTheme()` — 主题读写

**不实现** `insertOverlay()`，使用默认插入方式。
