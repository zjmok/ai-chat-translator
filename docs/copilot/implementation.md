# GitHub Copilot 适配器实现文档

## 概述

GitHub Copilot 适配器 (`src/adapters/copilot.ts`) 为 [github.com/copilot](https://github.com/features/copilot) 提供实时翻译支持。

GitHub Copilot 使用 React，DOM 结构相对稳定。

## DOM 结构参考

详细的 DOM 结构见同目录下的文件：

- `github copilot input.md` — 输入框 DOM
- `github copilot chat.md` — 聊天消息 DOM

## 关键选择器

| 方法 | 选择器 | 说明 |
|------|--------|------|
| `getInputElement()` | `textarea[aria-label="Chat input"]` | 聊天输入框 |
| `sendMessage()` | `button[aria-label="Send message"]` | 发送按钮 |
| `getResponseElements()` | `.message-container.ChatMessage-module__ai__ohxId` | AI 回复容器 |
| `getResponseText()` | `.markdown-body` | Markdown 内容区 |
| 用户消息 | `.message-container.ChatMessage-module__user__lnbZE` | 用户消息容器 |
| 操作按钮 | `.ChatMessage-module__actions__zluC2` | 点赞/点踩按钮 |

## 实现思路

### 1. 输入框

GitHub Copilot 使用 `<textarea>` 作为输入框。

- **读取**：直接读取 `textarea.value`
- **写入**：使用 `nativeInputValueSetter` 绕过 React 控制
- **发送**：点击 `button[aria-label="Send message"]`

### 2. 消息监听

GitHub Copilot 的消息容器使用 CSS Module 类名：

- 用户消息：`.message-container.ChatMessage-module__user__lnbZE`
- AI 回复：`.message-container.ChatMessage-module__ai__ohxId`

### 3. Overlay 插入位置

| 角色 | 插入位置 | 说明 |
|------|----------|------|
| assistant | `.ChatMessage-module__actions__zluC2` **之前** | 在内容下方、操作按钮上方 |
| user | 消息容器 **之后** | 在用户消息下方 |

## 注意事项

### 选择器维护

GitHub Copilot 的 DOM 结构可能随版本更新变化，以下选择器需要持续关注：

- `textarea[aria-label="Chat input"]` — 输入框
- `button[aria-label="Send message"]` — 发送按钮
- `.message-container.ChatMessage-module__user__lnbZE` — 用户消息
- `.message-container.ChatMessage-module__ai__ohxId` — AI 回复
- `.markdown-body` — Markdown 内容区
- `.ChatMessage-module__actions__zluC2` — 操作按钮

### 与其他适配器的差异

| 方面 | ChatGPT | Claude | Gemini | Copilot |
|------|---------|--------|--------|---------|
| 输入框 | textarea / contenteditable | TipTap ProseMirror | Quill | textarea |
| 消息标识 | `data-message-author-role` | `data-is-streaming` | `model-response` | CSS Module 类名 |
| Markdown 获取 | 复制按钮 | 复制按钮 | htmlToMarkdown | htmlToMarkdown |
