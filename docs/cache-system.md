# 缓存系统

## 概述

使用 IndexedDB 存储翻译结果，避免重复调用翻译 API。

## 存储结构

**数据库**: `lingua-flow-cache`
**版本**: 6
**对象仓库**: `translations`

### CacheEntry

| 字段 | 类型 | 说明 |
|------|------|------|
| `key` | string | 主键，`SHA-256(v2:text:targetLanguage:provider)` |
| `originalText` | string | 原文 |
| `translatedText` | string | 译文 |
| `targetLanguage` | string | 目标语言 |
| `provider` | string | 翻译引擎（`"edge"` / `"google"` / `"openai-api"` / `"universal-http"`） |
| `timestamp` | number | 写入时间戳 |

> **v2 变更**：`sourceLanguage` 字段已从 CacheEntry 和 key 生成中移除。源语言由翻译引擎自动检测，不再参与缓存匹配。

### 索引

| 索引名 | 字段 | 用途 |
|--------|------|------|
| `timestamp` | `timestamp` | 按时间排序（预留） |
| `translatedText` | `translatedText` | 反向查找：根据译文查找原文 |

## API

### `getCachedTranslation(text, targetLanguage, provider)`

根据原文查找缓存的译文。

```ts
const cached = await getCachedTranslation("Hello", "zh", "edge")
if (cached) {
  console.log(cached.translatedText) // "你好"
}
```

### `setCachedTranslation(entry)`

写入或更新缓存。`key` 和 `timestamp` 自动计算。

```ts
await setCachedTranslation({
  originalText: "Hello",
  translatedText: "你好",
  targetLanguage: "zh",
  provider: "edge",
})
```

### `findOriginalByTranslated(translatedText)`

根据译文反向查找原文。用于重载后恢复用户输入 overlay。

```ts
const original = await findOriginalByTranslated("你好")
if (original) {
  console.log(original) // "Hello"
}
```

### `clearCache()`

清空所有缓存。

## Key 生成

```
key = SHA-256(v{CACHE_KEY_VERSION}:{text}:{targetLanguage}:{provider})
```

- `CACHE_KEY_VERSION = 2`（当前版本）
- v2 变更：移除了 `sourceLanguage`，因为源语言由引擎自动检测，无需参与缓存匹配

示例：
- 原文 `"Hello"`，目标语言 `"zh"`，引擎 `"edge"`
- key = `SHA-256("v2:Hello:zh:edge")`

### 版本迁移

| DB 版本 | CACHE_KEY_VERSION | 变更说明 |
|---------|-------------------|----------|
| 4 | 1 | 初始版本，key 包含 `sourceLanguage` |
| 5 | 1 | 内部调整 |
| 6 | 2 | 移除 `sourceLanguage`，key 格式变更 |

DB 版本升级时（`onupgradeneeded`），会删除旧 `translations` store 并重建，不保留旧缓存。`CACHE_KEY_VERSION` 的变更也会使旧 key 无法命中，双重保障缓存一致性。

## 使用场景

### 1. 输入翻译

```
用户输入 → translateInputText() → translateMarkdown()
  → TranslationManager.translateBatch()
    → 查缓存 (getCachedTranslation)
      → 命中则跳过翻译
      → 未命中 → 调用翻译 API → 写入缓存 (setCachedTranslation)
  → 翻译完成后统一缓存 (originalText = cacheKey)
```

输入翻译的缓存策略：
- `originalText` 字段存储的是 `cacheKey`（即 `texts.join("\n")`，Markdown AST 提取的文本段拼接），而非用户原始输入
- 这样确保同一文本内容在不同上下文中能命中缓存

### 2. 输出翻译

```
AI 回复 → handleOutputTranslation()
  → ExtractorChain 降级提取 Markdown
  → translateMarkdown()
    → TranslationManager.translateBatch()
      → 查缓存 → 命中则跳过翻译
      → 未命中 → 调用翻译 API → 写入缓存
```

输出翻译的缓存策略：
- `skipCache = retry`：重试时跳过缓存读取，但翻译后仍写入新缓存（覆盖旧条目）
- 语言变体检测：如果检测到源语言与目标语言同组且 `translateVariants=false`，直接标记已翻译，不缓存

### 3. 重载恢复

```
页面重载 → processExistingMessages()
  → 遍历用户消息
  → 优先级: dataset.lfOriginalText > lastUserOriginalText > findOriginalByTranslated()
  → findOriginalByTranslated(译文)
    → 找到原文 → 插入 overlay
```

### 4. Playground

```
Playground 翻译 → translateMarkdown()
  → TranslationManager.translateBatch()
    → 查缓存 → 命中则跳过翻译
    → 未命中 → 调用翻译 API → 写入缓存
```

Playground 与主翻译管道共用同一 TranslationManager 和缓存，翻译结果互通。

## TranslationManager 缓存逻辑

```ts
class TranslationManager {
  async translateBatch(texts, target, skipCache = false) {
    for (const text of texts) {
      const cacheProvider = this.providerManager.getAvailableProviders()[0]

      if (!skipCache) {
        const cached = await getCachedTranslation(text, target, cacheProvider)
        if (cached) {
          results.push(cached.translatedText)
          continue  // 缓存命中，跳过翻译
        }
      }

      // 缓存未命中，分片翻译
      const chunks = chunkText(text)
      const translatedChunks = []
      for (const chunk of chunks) {
        const result = await this.providerManager.translate({ text: chunk, targetLanguage: target })
        translatedChunks.push(result.translatedText)
      }

      const translated = translatedChunks.join("\n\n")

      if (!skipCache) {
        await setCachedTranslation({
          originalText: text,
          translatedText: translated,
          targetLanguage: target,
          provider: cacheProvider,
        })
      }

      results.push(translated)
    }
  }
}
```

关键点：
- 缓存使用第一个可用 provider 的名称作为 key 的一部分
- 长文本先分片翻译，再合并结果，但缓存以整段为单位（分片前原文）
- `skipCache=true` 时跳过读取和写入

## 注意事项

- 缓存 key 不包含 `sourceLanguage`（v2 变更），源语言由翻译引擎自动检测
- `retry=true` 时跳过缓存读取，但翻译后会写入新缓存（覆盖旧条目）
- DB 版本升级时会删除旧 store 重建，不保留旧缓存
- `CACHE_KEY_VERSION` bump 会使旧 key 全部失效，无需手动清理
- 缓存以 `provider` 为维度，不同引擎的翻译结果互不干扰
- Playground 与主翻译管道共用缓存，翻译结果互通
