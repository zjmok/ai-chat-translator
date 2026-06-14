# 缓存系统

## 概述

使用 IndexedDB 存储翻译结果，避免重复调用翻译 API。

## 存储结构

**数据库**: `lingua-flow-cache`
**版本**: 4
**对象仓库**: `translations`

### CacheEntry

| 字段 | 类型 | 说明 |
|------|------|------|
| `key` | string | 主键，`SHA-256(text:sourceLanguage:targetLanguage:provider)` |
| `originalText` | string | 原文 |
| `translatedText` | string | 译文 |
| `sourceLanguage` | string | 源语言（`"auto"` 表示自动检测） |
| `targetLanguage` | string | 目标语言 |
| `provider` | string | 翻译引擎（`"edge"` / `"google-free"` / `"ai"`） |
| `timestamp` | number | 写入时间戳 |

### 索引

| 索引名 | 字段 | 用途 |
|--------|------|------|
| `timestamp` | `timestamp` | 按时间排序（预留） |
| `translatedText` | `translatedText` | 反向查找：根据译文查找原文 |

## API

### `getCachedTranslation(text, sourceLanguage, targetLanguage, provider)`

根据原文查找缓存的译文。

```ts
const cached = await getCachedTranslation("Hello", "auto", "zh-CN", "edge")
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
  sourceLanguage: "auto",
  targetLanguage: "zh-CN",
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
key = SHA-256(originalText:sourceLanguage:targetLanguage:provider)
```

示例：
- 原文 `"Hello"`，源语言 `"auto"`，目标语言 `"zh-CN"`，引擎 `"edge"`
- key = `SHA-256("Hello:auto:zh-CN:edge")`

## 使用场景

### 1. 输入翻译

```
用户输入 → translateInputText() → 查缓存 → 命中则跳过翻译
                                      ↓ 未命中
                                   调用翻译 API → 写入缓存
```

### 2. 输出翻译

```
AI 回复 → handleOutputTranslation() → 查缓存 → 命中则跳过翻译
                                            ↓ 未命中
                                         调用翻译 API → 写入缓存

retry=true → 强制跳过缓存，重新翻译
```

### 3. 重载恢复

```
页面重载 → processExistingMessages()
         → 遍历用户消息
         → findOriginalByTranslated(译文)
         → 找到原文 → 插入 overlay
```

## 注意事项

- 输出翻译 `sourceLanguage` 固定为 `"auto"`，与写入时一致，保证 key 匹配
- `retry=true` 时跳过缓存读取，但翻译后会写入新缓存（覆盖旧条目）
- 版本升级时会删除旧 store 重建，不保留旧缓存
