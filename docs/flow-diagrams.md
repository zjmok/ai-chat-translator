# LinguaFlow 全管道流程图

## 管道总览

```
┌─────────────────────────────────────────────────────────────────────┐
│                           LinguaFlow                                │
├─────────────────────────────────────────────────────────────────────┤
│                                                                     │
│  ┌───────────────┐    ┌──────────────────┐    ┌──────────────────┐  │
│  │  初始化管道    │    │  输入翻译管道     │    │  输出翻译管道    │  │
│  │  init()       │    │  handleInput...  │    │  handleOutput... │  │
│  └───────┬───────┘    └────────┬─────────┘    └────────┬─────────┘  │
│          │                     │                       │            │
│          ▼                     ▼                       ▼            │
│  ┌───────────────┐    ┌──────────────────┐    ┌──────────────────┐  │
│  │  事件监听      │    │  用户消息 Overlay │    │  设置变更管道    │  │
│  │  hookEvents   │    │  handleUser...   │    │  storage.watch   │  │
│  └───────────────┘    └──────────────────┘    └──────────────────┘  │
│                                                                     │
│  ┌───────────────┐                                                  │
│  │  Playground   │    (独立浮窗，任意页面可用)                       │
│  └───────────────┘                                                  │
│                                                                     │
└─────────────────────────────────────────────────────────────────────┘
```

---

## 一、初始化管道 (init)

```
┌─────────────────────────────────────────────────────────────────────┐
│  init()                                                             │
└──────────────────────────────────┬──────────────────────────────────┘
                                   │
                                   ▼
                    ┌──────────────────────────┐
                    │  1. 读取 settings         │
                    │     translationMode       │
                    │     provider              │
                    │     nativeLanguage        │
                    │     siteLanguage          │
                    │     fallbackEnabled       │
                    │     translateVariants     │
                    │     theme / takeOver...   │
                    │     playgroundEnabled     │
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  2. TranslatorManager     │
                    │     providers: [primary,  │
                    │       ...fallbacks]       │
                    │     4 个引擎: edge /      │
                    │     google / openai-api / │
                    │     universal-http        │
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  3. TranslationManager    │
                    │     逐段翻译 + 独立缓存   │
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  4. Playground.init()     │
                    │     (所有页面可用)         │
                    │     playgroundEnabled?    │
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  5. detectAdapter()       │
                    │     ChatGPT / Gemini /    │
                    │     Claude 适配器匹配     │
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  6. adapter.              │
                    │     createCompletion-     │
                    │     Detector()            │
                    │     (站点专用检测器)       │
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  7. applyTheme(settings)  │
                    │     adapter.observeTheme()│
                    └──────────┬───────────────┘
                               │
              ┌────────────────┼────────────────┐
              ▼                ▼                 ▼
     ┌────────────────┐ ┌─────────────┐ ┌─────────────────┐
     │ hookInputEvents│ │ observeRes- │ │ processExisting │
     │ (捕获 Enter /  │ │ ponses()    │ │ Messages()      │
     │  发送按钮)     │ │ (MutationO- │ │ (2s 延迟)       │
     └────────────────┘ │ bservable)  │ └─────────────────┘
                        └─────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  8. storage.watch()       │
                    │     监听 settings 变更    │
                    │     → 重建 TranslatorMgr  │
                    │     → 切换主题            │
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  9. onUrlChange()         │
                    │     History API 拦截      │
                    │     SPA 导航检测 → re-hook│
                    └──────────────────────────┘
```

---

## 二、输入翻译管道 (handleInputTranslation)

### 2.1 完整流程（所有模式共用前半段）

```
┌─────────────────────────────────────────────────────────────────────┐
│  用户按下 Enter / 点击发送按钮                                       │
└──────────────────────────────────┬──────────────────────────────────┘
                                   │
                    ┌──────────▼───────────────┐
                    │  isSendingByExtension?    │──是──→ 跳过（扩展自身发送）
                    └──────────┬───────────────┘
                               │ 否
                    ┌──────────▼───────────────┐
                    │  settings.translationMode │
                    │  == "off"?                │──是──→ adapter.sendMessage()
                    └──────────┬───────────────┘           (直接发送原文)
                               │ 否
                    ┌──────────▼───────────────┐
                    │  getInputText()           │
                    │  空文本?                  │──是──→ adapter.sendMessage()
                    └──────────┬───────────────┘
                               │ 非空
                    ┌──────────▼───────────────┐
                    │  isTranslatingInput?      │──是──→ 跳过
                    └──────────┬───────────────┘
                               │ 否
                    ┌──────────▼───────────────┐
                    │  isTranslatingInput = true│
                    │  setSendButtonLoading(true│
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  lastUserOriginalText =   │
                    │  inputText                │
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  translateInputText()     │
                    │  (Markdown AST 翻译)      │
                    │                           │
                    │  markdown → marked.lexer  │
                    │  → extractFromTokens      │
                    │  → TranslationManager     │
                    │    .translateBatch()      │
                    │  → tokensToMarkdown       │
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  翻译成功?                │
                    └──────┬──────────┬────────┘
                     是    │          │  否
                           ▼          ▼
                    translated    translationFailed = true
                                  translated = inputText
                           │          │
                           └────┬─────┘
                                │
                    ┌───────────▼──────────────┐
                    │  translationMode?         │
                    └───┬───────┬───────────┬──┘
                        │       │           │
                        ▼       ▼           ▼
                     "off"  "auto"     "semi-auto"
                      │       │           │
```

### 2.2 自动模式 (auto)

```
                    ┌──────────────────────────┐
                    │  translationMode == "auto"│
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  setCachedTranslation()   │
                    │  originalText = cacheKey  │
                    │  (翻译完成后统一缓存)     │
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  adapter.setInputText()   │
                    │  (写入译文)               │
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  isSendingByExtension=true│
                    │  adapter.sendMessage()    │
                    │  isSendingByExtension=false│
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  → 后台：模型接收译文     │
                    │  → AI 回复触发输出翻译    │
                    │  → handleUserMessage...   │
                    │    显示原文 overlay        │
                    └──────────────────────────┘
```

### 2.3 半自动模式 (semi-auto)

```
                    ┌──────────────────────────────┐
                    │  translationMode == "semi-auto"│
                    └──────────────┬───────────────┘
                                   │
                    ┌──────────────▼───────────────┐
                    │  showTranslationConfirmModal()│
                    │  弹出确认对话框               │
                    │  ┌─────────────────────────┐ │
                    │  │  原文 (只读)             │ │
                    │  │  ─────────────────────── │ │
                    │  │  译文 (可编辑 textarea)  │ │
                    │  │  [重新翻译] [重置]       │ │
                    │  │  ─────────────────────── │ │
                    │  │ [直接发送] [发送] [取消] │ │
                    │  └─────────────────────────┘ │
                    └──────┬───────┬───────┬───────┘
                           │       │       │
                           ▼       ▼       ▼
                        取消    直接发送   发送
                         │       │       │
                         ▼       ▼       ▼
```

#### 2.3.1 取消

```
                         │
                    ┌────▼────────────────────┐
                    │  return                 │
                    │  isTranslatingInput=false│
                    │  setSendButtonLoading(f) │
                    └─────────────────────────┘
```

#### 2.3.2 直接发送 (send-original)

```
                           │
                    ┌──────▼──────────────────┐
                    │  lastUserOriginalText = ""│
                    │  (清空，跳过 overlay)    │
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  adapter.setInputText()   │
                    │  (写入原文)               │
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  adapter.sendMessage()    │
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  → 不缓存                 │
                    │  → 不显示 overlay         │
                    │  → 模型接收原文           │
                    └──────────────────────────┘
```

#### 2.3.3 发送译文 (send)

```
                           │
                    ┌──────▼──────────────────┐
                    │  setCachedTranslation()  │
                    │  originalText = cacheKey │
                    │  (缓存原文→译文映射)     │
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  adapter.setInputText()   │
                    │  (写入译文)               │
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  adapter.sendMessage()    │
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  → 缓存译文               │
                    │  → 模型接收译文           │
                    │  → AI 回复触发输出翻译    │
                    │  → handleUserMessage...   │
                    │    显示原文 overlay        │
                    └──────────────────────────┘
```

---

## 三、输出翻译管道 (handleOutputTranslation)

```
┌─────────────────────────────────────────────────────────────────────┐
│  observeResponses() → MutationObserver 检测到新消息                  │
│  role === "assistant" → handleOutputTranslation(element)            │
└──────────────────────────────────┬──────────────────────────────────┘
                                   │
                    ┌──────────▼───────────────┐
                    │  settings.translationMode │
                    │  == "off"?                │──是──→ return
                    └──────────┬───────────────┘
                               │ 否
                    ┌──────────▼───────────────┐
                    │  retry=false &&           │
                    │  isTranslated(element)?   │──是──→ return
                    └──────────┬───────────────┘
                               │ 否
                    ┌──────────▼───────────────┐
                    │  completionDetector       │
                    │  .waitForCompletion()     │
                    │                           │
                    │  ChatGPT: stop-button 检测│
                    │  Gemini: footer 出现检测  │
                    │  Claude: data-is-streaming│
                    │           + send-btn 状态 │
                    │  通用: debounce 稳定检测  │
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  adapter.getResponseText()│
                    │  空文本?                  │──是──→ return
                    └──────────┬───────────────┘
                               │ 非空
                    ┌──────────▼───────────────┐
                    │  ExtractorChain.extract() │
                    │                           │
                    │  1. HtmlMarkdownExtractor │
                    │     getResponseHTML()     │
                    │     → Turndown HTML→MD    │
                    │                           │
                    │  2. PlainTextExtractor    │
                    │     getResponseText()     │
                    │     → 纯文本兜底          │
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  translateMarkdown()      │
                    │  (Markdown AST 翻译)      │
                    │                           │
                    │  markdown → marked.lexer  │
                    │  → extractFromTokens      │
                    │  → TranslationManager     │
                    │    .translateBatch()      │
                    │  → tokensToMarkdown       │
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  语言变体检测              │
                    │  detectedSourceLang?      │
                    │                           │
                    │  detected == native?      │──是──→ markTranslated, return
                    │                           │
                    │  !translateVariants &&    │
                    │  sameLanguageGroup?       │──是──→ markTranslated, return
                    └──────────┬───────────────┘
                               │ 需要翻译
                    ┌──────────▼───────────────┐
                    │  createTranslationOverlay │
                    │  ┌─────────────────────┐ │
                    │  │ 语言标签             │ │
                    │  │ Auto → 中文          │ │
                    │  │ ─────────────────── │ │
                    │  │ 译文 (Markdown 渲染) │ │
                    │  │ [文本/渲染] 切换     │ │
                    │  │ [复制] [重试]        │ │
                    │  └─────────────────────┘ │
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  insertOverlay()          │
                    │  adapter.insertOverlay?   │──是──→ adapter.insertOverlay()
                    │                           │──否──→ insertTranslationOverlay()
                    │                           │        (默认: after element)
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  adapter.markTranslated() │
                    │  (data-lf-translated=id)  │
                    └──────────────────────────┘
```

### 3.1 重试流程 (retry=true)

```
┌─────────────────────────────────────────────────────────────────────┐
│  overlay "lf-retry" 事件触发                                        │
│  handleOutputTranslation(element, retry=true)                       │
└──────────────────────────────────┬──────────────────────────────────┘
                                   │
                    ┌──────────▼───────────────┐
                    │  刷新 element 引用        │
                    │  (虚拟滚动可能导致 DOM    │
                    │   替换，通过 MESSAGE_ID_  │
                    │   ATTR 重新查找)          │
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  跳过 waitForCompletion   │
                    │  (内容已完整)             │
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  ExtractorChain.extract() │
                    │  → translateMarkdown()    │
                    │  → TranslationManager     │
                    │    .translateBatch(       │
                    │      skipCache=true)      │
                    │  (强制重新翻译)           │
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  替换旧 overlay           │
                    │  (insertBefore/AfterWith  │
                    │   Replace 自动处理)       │
                    └──────────────────────────┘
```

---

## 四、用户消息翻译管道 (handleUserMessageTranslation)

```
┌─────────────────────────────────────────────────────────────────────┐
│  observeResponses() → role === "user"                               │
│  handleUserMessageTranslation(element)                              │
└──────────────────────────────────┬──────────────────────────────────┘
                                   │
                    ┌──────────▼───────────────┐
                    │  已有 .lf-translation-   │
                    │  overlay?                │──是──→ return
                    └──────────┬───────────────┘
                               │ 否
                    ┌──────────▼───────────────┐
                    │  查找原文 (优先级):       │
                    │                           │
                    │  1. dataset.lfOriginalText │
                    │     (Angular 重渲染后     │
                    │      仍保留)              │
                    │                           │
                    │  2. lastUserOriginalText  │
                    │     (当前会话内存)         │
                    │                           │
                    │  3. findOriginalByTranslated│
                    │     (IndexedDB 反向查找)   │
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  originalText?           │──否──→ return
                    └──────────┬───────────────┘
                               │ 有
                    ┌──────────▼───────────────┐
                    │  dataset.lfOriginalText = │
                    │  originalText             │
                    │  (持久化到 DOM，防重渲染) │
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  createTranslationOverlay │
                    │  align="right"            │
                    │  (用户消息右对齐)         │
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  insertOverlay()          │
                    │  (adapter.insertOverlay)  │
                    └──────────────────────────┘
```

---

## 五、Markdown AST 翻译流程

```
┌─────────────────────────────────────────────────────────────────────┐
│  translateMarkdown(markdown, translateFn)                           │
└──────────────────────────────────┬──────────────────────────────────┘
                                   │
                    ┌──────────▼───────────────┐
                    │  marked.lexer(markdown)   │
                    │  → Token[]                │
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  extractFromTokens()      │
                    │  递归遍历 Token 树        │
                    │                           │
                    │  翻译: heading/paragraph/ │
                    │    strong/em/del/text/    │
                    │    link/image(alt)/      │
                    │    list/table/           │
                    │    blockquote            │
                    │                           │
                    │  跳过: code/codespan/    │
                    │    html/hr/space         │
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  TextSegment[]            │
                    │  { text, replace() }      │
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  translateFn(texts)       │
                    │  → translations[]         │
                    │                           │
                    │  实际调用:                 │
                    │  TranslationManager       │
                    │    .translateBatch()      │
                    │  → 逐段查缓存/翻译/缓存  │
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  segments[i].replace(     │
                    │    translations[i])       │
                    │  (原地修改 Token 树)      │
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  tokensToMarkdown()       │
                    │  从修改后的 Token 树      │
                    │  重构 Markdown 字符串     │
                    │                           │
                    │  compact 模式:            │
                    │  原文无空行分隔 → 单换行  │
                    │  原文有空行分隔 → 双换行  │
                    └──────────────────────────┘
```

---

## 六、TranslationManager 逐段翻译流程

```
┌─────────────────────────────────────────────────────────────────────┐
│  TranslationManager.translateBatch(texts, target, skipCache)        │
└──────────────────────────────────┬──────────────────────────────────┘
                                   │
                    ┌──────────▼───────────────┐
                    │  for each text in texts:  │
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  skipCache?               │
                    │  ─否─→ getCachedTranslation│
                    │         (text, target,    │
                    │          provider)         │
                    │         命中? ─是─→ 使用  │
                    └──────────┬───────────────┘
                               │ 未命中 / skipCache
                    ┌──────────▼───────────────┐
                    │  chunkText(text)          │
                    │  (maxChars=4500)          │
                    │                           │
                    │  切分策略:                 │
                    │  1. 段落边界 (\n\n)       │
                    │  2. 句子边界 (. )         │
                    │  3. 换行边界 (\n)         │
                    │  4. 强制切分 (maxChars)   │
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  for each chunk:          │
                    │  TranslatorManager        │
                    │    .translate({           │
                    │      text: chunk,         │
                    │      targetLanguage       │
                    │    })                     │
                    │                           │
                    │  容错: 首选引擎失败 →     │
                    │  按顺序尝试下一个引擎      │
                    │  (edge → google →         │
                    │   openai-api →            │
                    │   universal-http)         │
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  translatedChunks.join(   │
                    │    "\n\n")                │
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  setCachedTranslation()   │
                    │  (skipCache=false 时)     │
                    └──────────────────────────┘
```

---

## 七、站点适配器 CompletionDetector 策略

```
┌──────────────┬───────────────────────────────────────────────────┐
│  站点         │  完成检测策略                                     │
├──────────────┼───────────────────────────────────────────────────┤
│  ChatGPT     │  1. 检测 [data-testid="stop-button"] 是否存在     │
│              │     存在 → 仍在生成，重置 debounce                  │
│              │  2. stop-button 消失 + 内容稳定 → 完成             │
│              │  3. 超时 45s 强制完成                              │
├──────────────┼───────────────────────────────────────────────────┤
│  Gemini      │  1. 检测 .response-container-footer 是否出现      │
│              │     未出现 → 仍在生成，重置 debounce                │
│              │  2. footer 出现 + 内容稳定 → 完成                  │
│              │  3. 超时 45s 强制完成                              │
├──────────────┼───────────────────────────────────────────────────┤
│  Claude      │  1. 检测 data-is-streaming="true"                 │
│              │     true → 仍在生成，重置 debounce                  │
│              │  2. 检测 send button disabled 状态                 │
│              │     disabled → 仍在生成                            │
│              │  3. streaming=false + btn enabled + 稳定 → 完成    │
│              │  4. 超时 120s 强制完成                             │
└──────────────┴───────────────────────────────────────────────────┘
```

---

## 八、Gemini 适配器特殊处理

### 8.1 延迟用户消息插入

```
┌─────────────────────────────────────────────────────────────────────┐
│  Gemini Angular 重渲染问题:                                         │
│  model-response 出现时，Angular 会重新渲染 user-query，             │
│  导致已插入的 overlay 丢失。                                         │
│                                                                     │
│  解决方案: 缓冲用户消息，等 assistant 消息出现后再插入 overlay       │
└─────────────────────────────────────────────────────────────────────┘

  MutationObserver 检测到 user-query
         │
         ▼
  pendingUserMessages.push(userMsg)
  (不立即插入 overlay)

  MutationObserver 检测到 model-response
         │
         ▼
  1. 取出所有 pendingUserMessages
  2. 逐个 callback(userMsg, "user")  → 插入 overlay
  3. callback(modelMsg, "assistant")  → 翻译回复
  4. reprocessUserMessages()          → 修复被重渲染的 overlay
```

### 8.2 分页器重翻译

```
┌─────────────────────────────────────────────────────────────────────┐
│  Gemini 多轮回复使用 mat-paginator 切换页面                          │
│  切换后 Angular 重渲染内容区，overlay 丢失                           │
└─────────────────────────────────────────────────────────────────────┘

  用户点击 paginator 按钮
         │
         ▼
  MutationObserver + debounce 等待 DOM 稳定
         │
         ▼
  1. 移除旧 overlay
  2. 清除 TRANSLATED_ATTR
  3. callback(messageContent, "assistant")  → 重新翻译
  4. reprocessUserMessages()
```

---

## 九、Overlay 插入位置

```
┌──────────────┬───────────────────────────────────────────────────┐
│  站点         │  assistant overlay 位置          │ user overlay 位置
├──────────────┼──────────────────────────────────┼───────────────┤
│  ChatGPT     │  默认: after element             │ 默认: after   │
│              │  (无自定义 insertOverlay)         │               │
├──────────────┼──────────────────────────────────┼───────────────┤
│  Gemini      │  before .response-container-     │ before        │
│              │  footer (操作按钮上方)            │ .luminous-    │
│              │                                  │ actions-      │
│              │                                  │ container     │
├──────────────┼──────────────────────────────────┼───────────────┤
│  Claude      │  before div[role="group"]        │ after         │
│              │  [aria-label="Message actions"]  │ [data-user-   │
│              │  (操作按钮上方)                   │ message-bubble│
│              │                                  │ ]             │
└──────────────┴──────────────────────────────────┴───────────────┘
```

---

## 十、Playground 流程

```
┌─────────────────────────────────────────────────────────────────────┐
│  Playground (所有页面可用，由 playgroundEnabled 控制)                │
└──────────────────────────────────┬──────────────────────────────────┘
                                   │
                    ┌──────────▼───────────────┐
                    │  浮动按钮 (可拖拽)        │
                    │  右下角 24px 边距         │
                    └──────────┬───────────────┘
                               │ 点击
                    ┌──────────▼───────────────┐
                    │  翻译面板                 │
                    │  ┌─────────────────────┐ │
                    │  │ 源文本 textarea      │ │
                    │  │ [Translate] 按钮     │ │
                    │  │ 译文结果区           │ │
                    │  │ [目标语言] [Copy] [Clear]│
                    │  └─────────────────────┘ │
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  translateMarkdown()      │
                    │  → TranslationManager     │
                    │    .translateBatch()      │
                    │  (与主流程共用同一实例)   │
                    └──────────────────────────┘
```

---

## 十一、设置变更管道

```
┌─────────────────────────────────────────────────────────────────────┐
│  storage.watch("app-settings")                                      │
└──────────────────────────────────┬──────────────────────────────────┘
                                   │
                    ┌──────────▼───────────────┐
                    │  provider / fallbackEnabled│
                    │  变更?                    │──是──→ 重建 TranslatorManager
                    │                           │        + TranslationManager
                    │                           │        + Playground.setTM()
                    └──────────┬───────────────┘
                               │
                    ┌──────────▼───────────────┐
                    │  theme / takeOverSiteTheme│
                    │  变更?                    │──是──→ applyTheme()
                    └──────────────────────────┘
```

---

## 十二、SPA 导航检测

```
┌─────────────────────────────────────────────────────────────────────┐
│  onUrlChange(callback)                                              │
│  拦截 History API: pushState / replaceState / popstate              │
└──────────────────────────────────┬──────────────────────────────────┘
                                   │
                                   ▼
                    ┌──────────────────────────┐
                    │  URL 变化 → 1.5s 延迟    │
                    │  → startHooks()          │
                    │    hookInputEvents()      │
                    │    observeResponses()     │
                    │    processExistingMessages│
                    └──────────────────────────┘
```
