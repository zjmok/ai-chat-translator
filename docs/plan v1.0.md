# lingua-flow（Browser AI Translator）V1.0 Plan

## 项目目标

构建一个浏览器扩展，在 ChatGPT、Gemini、Claude、AI Studio 等 AI 对话网站中实现：

* 用户使用母语输入
* 自动翻译后发送给 AI
* AI 返回目标语言内容
* 自动翻译为用户语言显示
* 用户全程无需切换语言

目标体验：

```text
用户输入中文
    ↓
自动翻译英文
    ↓
发送给 AI

AI 返回英文
    ↓
自动翻译中文
    ↓
用户阅读中文
```

---

# 产品定位

不是网页翻译工具。

而是：

```text
AI 对话实时翻译助手
```

主要场景：

* ChatGPT
* Gemini
* Claude
* AI Studio
* Perplexity
* Grok
* 其它 AI 对话网站

---

# 技术选型

## 前端

```text
TypeScript
React
Plasmo
Chrome Extension Manifest V3
```

原因：

* 专门用于浏览器扩展开发
* 热更新
* React 支持完善
* Edge / Chrome 通用

---

## 存储

```text
IndexedDB
Chrome Storage
```

用途：

* 翻译缓存
* 用户配置
* Provider 配置

---

## 翻译 Provider

### MVP

```text
Google Free Endpoint
Edge Translator Endpoint
```

### 后续

```text
Azure Translator
OpenAI
Gemini
DeepSeek
OpenRouter
Ollama
LM Studio
Custom API
```

---

# 架构原则

## Provider 插件化

禁止业务代码直接依赖：

```text
Google
Edge
Azure
OpenAI
Gemini
```

统一接口：

```ts
interface Translator {
    translate(
        text: string,
        sourceLanguage: string,
        targetLanguage: string
    ): Promise<string>
}
```

---

## 网站适配器

```text
Adapter
├── ChatGPTAdapter
├── GeminiAdapter
├── ClaudeAdapter
├── AIStudioAdapter
└── GenericAdapter
```

禁止业务逻辑写死网站选择器。

---

## DOM 不可破坏原则

禁止：

```js
element.innerHTML = translated
```

禁止直接覆盖原消息。

必须：

```text
保留原消息节点
+
插入翻译层
```

避免：

* 代码高亮失效
* 数学公式失效
* 复制功能失效
* AI 网站状态异常

---

# 翻译模式

## 自动模式（默认）

输入：

```text
点击发送
↓
自动翻译
↓
自动发送
```

输出：

```text
AI 回复
↓
自动翻译
↓
显示译文
```

无需人工干预。

---

## 半自动模式

输入：

```text
点击发送
↓
翻译预览
↓
确认发送
```

输出：

```text
显示双语内容
```

适用于语言学习。

---

## 关闭模式

关闭全部翻译功能。

网站恢复原始行为。

---

# 输入翻译

## 工作流

```text
用户输入中文
↓
点击发送
↓
拦截发送事件
↓
获取输入内容
↓
翻译
↓
替换输入框内容
↓
触发原网站发送
```

---

## 实现原则

优先 Hook：

```text
Enter
Send Button
```

不要依赖：

```text
Fetch Hook
XHR Hook
WebSocket Hook
```

降低维护成本。

---

# 输出翻译

## 工作流

```text
AI 输出
↓
监听消息变化
↓
检测完成
↓
翻译
↓
显示译文
```

使用：

```js
MutationObserver
```

---

# 流式输出完成检测（P0）

## 背景

AI 输出：

```text
Hel
Hello
Hello,
Hello, how
Hello, how are you
```

不能每次变化都翻译。

---

## 一级策略

防抖检测：

```text
内容变化
↓
500~1000ms 无变化
↓
判定完成
↓
翻译
```

---

## 二级策略

网站适配器检测：

```text
Stop Generating
Thinking
Loading
Cursor
```

提高准确率。

---

## 三级策略

超时保护：

```text
30秒
```

超时后强制翻译。

---

## 架构

```text
CompletionDetector
├── DebounceDetector
├── ChatGPTDetector
├── GeminiDetector
└── ClaudeDetector
```

---

# 翻译显示设计

## 默认模式

显示：

```text
🌐 EN → 中文

你好，请问有什么可以帮您？
```

仅显示译文。

---

## 输入消息标记

显示：

```text
🌐 ZH → EN
你好，请介绍 Kotlin 协程。
```

展开：

```text
原文
你好，请介绍 Kotlin 协程。

──────────

发送内容
Please introduce Kotlin Coroutines.
```

---

## 输出消息标记

显示：

```text
🌐 EN → 中文
你好，请问有什么可以帮您？
```

---

# 原文查看

## 默认

仅显示译文。

---

## 悬停预览（可选）

桌面端：

```text
Original (EN)

Hello, how can I help you?
```

注意：

* 仅用于短文本
* 不作为主要查看方式

---

## 点击展开（主要方案）

```text
🌐 EN → 中文

▼ 原文

Hello, how can I help you?

──────────

▼ 翻译

你好，请问有什么可以帮您？
```

---

## 双语模式

```text
Hello, how can I help you?

──────────

你好，请问有什么可以帮您？
```

---

## 不采用方案

```text
逐行交替双语
```

原因：

* 高度膨胀
* Markdown 混乱
* 代码块错位

---

# Markdown 保护（P0）

必须保留：

```text
标题
列表
表格
引用
代码块
```

---

# 代码块保护（P0）

禁止翻译：

```
println("Hello")
```

代码内容保持原样。

仅翻译说明文字。

---

# 数学公式保护（P0）

保护：

```text
KaTeX
MathJax
LaTeX
```

例如：

```latex
E = mc^2
```

不得送入翻译引擎。

---

# 翻译缓存（P0）

## 存储

```text
IndexedDB
```

---

## Key

禁止：

```text
text
```

必须：

```text
hash(
 text +
 sourceLanguage +
 targetLanguage +
 provider
)
```

---

## Value

```text
原文
译文
时间
Provider
```

---

# 增量翻译（P0）

禁止：

```text
每次扫描整个会话
```

必须：

```text
仅处理新增消息
```

---

# 消息跟踪

记录：

```text
messageId
contentHash
```

避免重复翻译。

---

# 虚拟滚动兼容

部分网站可能：

```text
销毁历史节点
重新创建节点
```

不能只依赖：

```text
data-translated
```

必须结合：

```text
contentHash
+
缓存
```

判断是否已处理。

---

# 翻译失败处理

禁止：

```text
翻译失败
↓
消息消失
```

必须：

```text
显示原文
+
显示失败状态
```

例如：

```text
⚠ Translation Failed

Hello world
```

---

# 多 Provider 容错

支持：

```text
Google Free
↓
Edge Endpoint
↓
用户自定义 Provider
```

自动降级。

---

# 长文本处理

支持：

```text
Chunk
↓
Translate
↓
Merge
```

解决 Provider 长度限制。

---

# 语言检测

支持：

```text
Auto
ZH
EN
JA
KO
DE
FR
```

---

## 会话级缓存

例如：

```text
ZH → EN
```

当前会话复用。

减少检测请求。

---

# 设置项

## 翻译模式

```text
自动
半自动
关闭
```

---

## 显示模式

```text
简洁模式
展开模式
双语模式
```

---

## Provider

```text
Google Free
Edge
自定义
```

---

## 翻译方向

```text
自动
中文
英文
日文
韩文
德文
法文
```

---

# 未来规划

## 浏览器原生 Translator API（重点关注）

预留：

```text
NativeTranslatorProvider
```

未来接入：

```js
const translator = await Translator.create({
  sourceLanguage: "zh",
  targetLanguage: "en"
})
```

优势：

* 本地运行
* 无 API Key
* 无费用
* 隐私友好
* 延迟低

当前不作为 MVP 依赖。

---

# 开发阶段

## Phase 1（MVP）

支持：

* ChatGPT
* 自动模式
* 输入翻译
* 输出翻译
* Google Free Provider
* Edge Provider
* 增量翻译
* 翻译缓存
* 语言标记
* 展开原文
* 流式完成检测

---

## Phase 2

支持：

* Gemini
* Claude
* AI Studio
* 双语模式
* 悬停预览
* Provider 自动切换

---

## Phase 3

支持：

* Native Translator API
* OpenAI
* Gemini
* Ollama
* LM Studio
* Glossary 术语库
* AI 翻译增强
* 会话导出
* 双语导出

---

# 成功标准

1000+ 条消息长会话：

* 无明显卡顿
* 无重复翻译
* 页面滚动流畅
* 缓存命中响应 <100ms
* 不破坏原网站功能
* 支持 ChatGPT / Gemini / Claude 等主流 AI 网站
* 用户无需手动执行翻译操作
