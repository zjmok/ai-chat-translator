# Translation Playground（辅助翻译工具）开发计划

## 目标

提供一个与 AI 对话翻译无关的独立辅助功能。

允许用户在任意网站快速调用翻译能力，用于：

* 临时翻译文本
* 测试翻译 Provider
* 验证 Prompt 翻译效果
* 快速查看不同语言表达

不依赖：

* ChatGPT Adapter
* Gemini Adapter
* Claude Adapter

支持所有网站。

---

# 定位

定位：

```text
辅助工具（Tool）
```

不是：

```text
核心 AI 对话翻译流程
```

在产品结构中：

```text
AI Chat Translator

├── AI Conversation Translation（核心）
└── Translation Playground（辅助）
```

---

# MVP 范围

## 支持

* 输入文本
* 翻译文本
* 查看结果
* 复制结果
* 切换语言

## 不支持

* 历史记录
* OCR
* 文件翻译
* 网页全文翻译
* 双 Provider 对比

后续版本再考虑。

---

# UI 设计

## 悬浮按钮

位置：

```text
右下角
```

样式：

```text
🌐
```

或：

```text
Translate
```

支持拖动。

---

## 点击展开

```text
┌─────────────────────────┐
│ Translation Playground  │
├─────────────────────────┤
│ Source Language         │
│ [ Auto Detect ▼ ]       │
├─────────────────────────┤
│ Target Language         │
│ [ English ▼ ]           │
├─────────────────────────┤
│                         │
│ Source Text             │
│                         │
│ [ textarea ]            │
│                         │
├─────────────────────────┤
│ Translate               │
├─────────────────────────┤
│                         │
│ Translated Text         │
│                         │
│ [ result ]              │
│                         │
├─────────────────────────┤
│ Copy Result             │
└─────────────────────────┘
```

---

# 快速功能

## 语言交换

按钮：

```text
⇄
```

功能：

```text
中文 → 英文

变成

英文 → 中文
```

---

## 一键复制

复制：

```text
译文
```

---

## 清空

清空：

```text
原文
译文
```

---

# Provider 集成

直接复用现有：

```text
TranslationManager
```

调用：

```ts
translationManager.translate()
```

禁止：

```ts
provider.translate()
```

直接调用。

---

# 语言配置

使用主配置。

例如：

```text
默认输入语言

默认输出语言

默认 Provider
```

与主功能共享。

---

# Provider 切换（可选）

MVP：

```text
隐藏
```

高级设置：

```text
Google

Edge

OpenAI

Gemini
```

用于调试。

---

# 选中文本翻译（P1）

用户：

```text
选中网页文本
```

出现：

```text
Translate
```

按钮。

点击：

```text
翻译
```

结果显示在：

```text
Playground
```

中。

---

# 快捷键（P1）

建议：

```text
Alt + Shift + T
```

打开 Playground。

---

# 页面隔离

以下页面默认隐藏：

```text
chrome://*

edge://*

about:*

chrome-extension://*
```

避免权限问题。

---

# 状态管理

新增：

```ts
interface PlaygroundState {
  isOpen: boolean

  sourceLang: string

  targetLang: string

  sourceText: string

  translatedText: string

  translating: boolean
}
```

---

# 架构设计

```text
Playground

├── FloatingButton
├── PlaygroundPanel
├── PlaygroundStore
└── PlaygroundController
```

依赖：

```text
TranslationManager
```

不依赖：

```text
ChatGPTAdapter
GeminiAdapter
ClaudeAdapter
```

---

# 与主功能关系

主功能：

```text
AI 对话翻译
```

辅助功能：

```text
Translation Playground
```

两者：

```text
共享

- Provider
- Cache
- Language Config

不共享

- Adapter
- Overlay
- CompletionDetector
```

---

# 验收标准

## MVP

* 任意网页显示悬浮按钮
* 可展开翻译面板
* 支持输入文本翻译
* 支持复制译文
* 支持语言切换
* 支持 Provider Fallback
* 支持缓存
* 不影响现有 AI 对话翻译功能

完成以上即视为功能验收通过。
