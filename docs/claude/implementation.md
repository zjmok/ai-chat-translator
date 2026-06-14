# Claude 适配器实现文档

## 概述

Claude 适配器 (`src/adapters/claude.ts`) 为 [claude.ai](https://claude.ai) 提供实时翻译支持。

Claude 使用 React + TipTap ProseMirror 编辑器，DOM 结构相对稳定，不像 Gemini 那样有频繁的重渲染问题。

## DOM 结构参考

详细的 DOM 结构见同目录下的文件：

- `claude-user-input.md` — 输入框 DOM
- `claude-user-query.md` — 用户消息 DOM
- `claude-model-reponse.md` — AI 回复 DOM

## 关键选择器

| 方法 | 选择器 | 说明 |
|------|--------|------|
| `getInputElement()` | `div[contenteditable="true"][data-testid="chat-input"]` | TipTap ProseMirror 编辑器 |
| `sendMessage()` | `button[aria-label="Send message"]` | 发送按钮 |
| `getResponseElements()` | `div[data-is-streaming]` | AI 回复容器 |
| `getResponseText()` | `.standard-markdown` | Markdown 渲染区 |
| 用户消息 | `[data-user-message-bubble]` > `[data-testid="user-message"]` | 用户消息气泡 |
| 操作按钮 | `div[role="group"][aria-label="Message actions"]` | 复制/重试按钮 |

## 实现思路

### 1. 输入框：TipTap ProseMirror

Claude 使用 TipTap (ProseMirror) 富文本编辑器。

- **读取**：遍历 `<p>` 子节点，按行拼接
- **写入**：`execCommand("selectAll")` + `execCommand("insertText")`
- **发送**：点击 `button[aria-label="Send message"]`

### 2. 消息监听

Claude 的 DOM 结构清晰，用户消息和 AI 回复有明确的标识属性：

- 用户消息：`[data-user-message-bubble]` 属性标识
- AI 回复：`[data-is-streaming]` 属性标识（流式输出时值为 `"true"`，完成后为 `"false"`）

不需要像 Gemini 那样延迟插入，因为 Claude 不会在 AI 回复出现时重渲染用户消息。

### 3. Overlay 插入位置

| 角色 | 插入位置 | 说明 |
|------|----------|------|
| assistant | `div[role="group"][aria-label="Message actions"]` **之前** | 在内容下方、操作按钮上方 |
| user | `[data-user-message-bubble]` **之后** | 在用户气泡下方 |

### 4. 不使用复制按钮获取 Markdown

与 Gemini 同理，Claude 的复制按钮可能触发副作用（toast 通知等），直接使用 `htmlToMarkdown` fallback。

## 注意事项

### 流式输出检测

`data-is-streaming` 属性在流式输出时为 `"true"`，完成后变为 `"false"`。content.ts 中的 `DebounceDetector` 会处理流式完成的检测，适配器只需在 MutationObserver 中检测到新元素时发出回调。

### 选择器维护

Claude 的 DOM 结构可能随版本更新变化，以下选择器需要持续关注：

- `div[data-testid="chat-input"]` — 输入框
- `button[aria-label="Send message"]` — 发送按钮
- `[data-user-message-bubble]` — 用户消息
- `[data-testid="user-message"]` — 用户消息内容
- `div[data-is-streaming]` — AI 回复容器
- `.standard-markdown` — Markdown 渲染区
- `div[role="group"][aria-label="Message actions"]` — 操作按钮

### 与 Gemini 适配器的差异

| 方面 | Gemini | Claude |
|------|--------|--------|
| 框架 | Angular（频繁重渲染） | React（相对稳定） |
| 编辑器 | Quill | TipTap ProseMirror |
| 用户 overlay | 需延迟插入 | 可直接插入 |
| Markdown 获取 | 不能用复制按钮 | 不能用复制按钮 |
| 流式标识 | 无明确属性 | `data-is-streaming` |
