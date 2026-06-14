# Claude 适配器实现文档

## 概述

Claude 适配器 (`src/adapters/claude.ts`) 为 [claude.ai](https://claude.ai) 提供实时翻译支持。

Claude 使用 React + TipTap ProseMirror 编辑器，DOM 结构相对稳定，不像 Gemini 那样有频繁的重渲染问题。

## DOM 结构参考

详细的 DOM 结构见同目录下的文件：

- `claude-user-input.md` — 输入框 DOM
- `claude-user-query.md` — 用户消息 DOM（暂无，参考 claude-chat.md）
- `claude-model-reponse.md` — AI 回复 DOM

## 关键选择器

| 方法 | 选择器 | 说明 |
|------|--------|------|
| `getInputElement()` | `div[contenteditable="true"][data-testid="chat-input"]` | TipTap ProseMirror 编辑器 |
| `getSendButton()` | `button[aria-label="Send message"]` | 发送按钮 |
| `sendMessage()` | `button[aria-label="Send message"]` | 发送按钮 |
| `getResponseElements()` | `div[data-is-streaming]` | AI 回复容器 |
| `getResponseText()` | `.font-claude-response` | 响应容器（包含所有内容） |
| `getCopyButton()` | 向上遍历查找 `div[role="group"][aria-label="Message actions"]` 中的复制按钮 | 拦截剪贴板获取原始 Markdown |
| `getResponseHTML()` | `.font-claude-response` innerHTML | HTML→Markdown 降级 |
| 用户消息 | `[data-user-message-bubble]` > `[data-testid="user-message"]` | 用户消息气泡 |
| `observeMessages` container | `main` | 消息监听容器 |

## 实现思路

### 1. 输入框：TipTap ProseMirror

Claude 使用 TipTap (ProseMirror) 富文本编辑器。

- **读取**：遍历 `<p>` 子节点，按行拼接
- **写入**：`execCommand("selectAll")` + `execCommand("insertText")`
- **发送**：点击 `button[aria-label="Send message"]`

### 2. Markdown 提取降级链

Claude 适配器**实现** `getCopyButton()`，ExtractorChain 降级顺序：

1. **NativeCopyExtractor** — 拦截 `clipboard.writeText`，点击复制按钮获取原始 Markdown
2. **HtmlMarkdownExtractor** — `adapter.getResponseHTML()` → Turndown HTML→Markdown
3. **PlainTextExtractor** — `adapter.getResponseText()` 纯文本兜底

**复制按钮定位**：从 `data-is-streaming` 元素向上遍历父级，查找 `:scope > div[role="group"][aria-label="Message actions"]`，再在其中查找复制按钮。不硬编码层级数，适配 DOM 结构变化。

### 3. 消息监听

Claude 的 DOM 结构清晰，用户消息和 AI 回复有明确的标识属性：

- 用户消息：`[data-user-message-bubble]` 属性标识
- AI 回复：`[data-is-streaming]` 属性标识（流式输出时值为 `"true"`，完成后为 `"false"`）

不需要像 Gemini 那样延迟插入，因为 Claude 不会在 AI 回复出现时重渲染用户消息。

### 4. Overlay 插入位置

| 角色 | 插入位置 | 说明 |
|------|----------|------|
| assistant | `div[role="group"][aria-label="Message actions"]` **之前** | 在内容下方、操作按钮上方 |
| user | `[data-user-message-bubble]` **之后** | 在用户气泡下方 |

**assistant overlay 定位**：从 `data-is-streaming` 元素向上遍历父级，查找 `:scope > div[role="group"][aria-label="Message actions"]`，在其之前插入。不硬编码层级数。

### 5. CompletionDetector

Claude 使用通用的 `DebounceCompletionDetector`，无站点专用检测器。

### 6. Theme 管理

Claude 适配器实现 `observeTheme()` 方法，通过 MutationObserver 监听 `html` 元素的 `data-color-mode` 属性变化来检测主题切换。

## 注意事项

### 流式输出检测

`data-is-streaming` 属性在流式输出时为 `"true"`，完成后变为 `"false"`。`DebounceCompletionDetector` 会处理流式完成的检测，适配器只需在 MutationObserver 中检测到新元素时发出回调。

### 选择器维护

Claude 的 DOM 结构可能随版本更新变化，以下选择器需要持续关注：

- `div[data-testid="chat-input"]` — 输入框
- `button[aria-label="Send message"]` — 发送按钮
- `[data-user-message-bubble]` — 用户消息
- `[data-testid="user-message"]` — 用户消息内容
- `div[data-is-streaming]` — AI 回复容器
- `.font-claude-response` — 响应容器（包含所有内容）
- `div[role="group"][aria-label="Message actions"]` — 操作按钮

**重要**：不能使用 `.standard-markdown` 选择器，因为它只匹配第一个 div，会丢失后续内容。

### 与 Gemini 适配器的差异

| 方面 | Gemini | Claude |
|------|--------|--------|
| 框架 | Angular（频繁重渲染） | React（相对稳定） |
| 编辑器 | Quill | TipTap ProseMirror |
| Markdown 提取 | HtmlMarkdownExtractor（不能用复制按钮） | NativeCopyExtractor（拦截 clipboard） |
| 用户 overlay | 需延迟插入 | 可直接插入 |
| 流式标识 | 无明确属性 | `data-is-streaming` |
| 主题检测 | `body` class 变化 | `html` data-color-mode 变化 |
| 复制按钮定位 | 不实现 | 向上遍历查找 actions 容器 |

### SiteAdapter 接口

Claude 适配器实现了 `SiteAdapter` 接口的所有必要方法，以及以下可选方法：

- `insertOverlay()` — 自定义 overlay 插入位置
- `observeTheme()` — 主题变化监听
- `getCopyButton()` — 复制按钮定位（用于 NativeCopyExtractor）
