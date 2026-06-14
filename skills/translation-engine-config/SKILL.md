---
name: translation-engine-config
description: |
  根据翻译 API 文档或调用示例，生成 Universal HTTP Translator 的配置填写值。
  用户在翻译引擎设置中选择 "Universal HTTP" 时，需要填写 API URL、Method、Headers、Body Template、Response Path。
  当用户需要配置自定义翻译引擎，提供了 API 文档、调用示例、curl 命令等时，使用此 skill 解析并输出对应配置。
---

# Translation Engine Config

根据用户提供的翻译 API 文档/调用示例，输出 Universal HTTP Translator 配置。

## 输出格式要求

**所有值必须能被直接复制粘贴到对应输入框**，不得含 markdown 语法、转义符、额外说明。

| 字段 | 输入框类型 | 可粘贴格式 |
|------|-----------|-----------|
| API URL | 文本输入框 | 纯 URL，**不带 markdown 链接**，如 `https://api.example.com/translate` |
| Method | 下拉框 | `POST` / `GET` / `PUT` |
| Headers | 文本域 | 纯 JSON 字符串，**必须是合法的 JSON**，如 `{"Authorization": "Bearer {{apiKey}}", "Content-Type": "application/json"}` |
| Body | 文本域 | 原始请求体字符串，**不许有 CSV 转义**，模板变量直接用 `{{text}}` |
| Response Path | 文本输入框 | 纯文本点号路径，如 `choices[0].message.content` |

## 核心原则

### 1. 优先使用专用翻译接口

如果 API 同时提供「专用翻译接口」和「Chat Completion 兼容接口」，**始终优先使用专用翻译接口**。

| | 专用翻译接口 | Chat Completion 兼容 |
|--|-------------|---------------------|
| 参数 | 直接传 `source_lang`/`target_lang` | 需写 prompt 约束模型 |
| 输出 | 纯净的翻译结果 | 可能含多余解释文字 |
| 可靠性 | 高 | 中（受模型行为影响） |

**规则**：只要文档中有 `source_lang`、`target_lang` 这类翻译专用参数，就用专用接口。

### 2. 变量说明

**系统自动替换的变量**（运行时由引擎注入）：

| 变量 | 含义 | 映射说明 |
|------|------|---------|
| `{{text}}` | 待翻译文本 | 接口中的 `q`、`content`、`text` 等均映射至此 |
| `{{sourceLang}}` | 源语言代码 | 接口中的 `from`、`source`、`source_lang` 等均映射至此 |
| `{{targetLang}}` | 目标语言代码 | 接口中的 `to`、`target`、`target_lang` 等均映射至此 |

**用户需手动替换的占位符**（引擎不处理，`{{apiKey}}` 只是文本占位）：

| 占位符 | 说明 |
|--------|------|
| `{{apiKey}}` | ⚠️ 仅在 Headers 值中使用。用户收到配置后，必须打开 Headers 文本域把 `{{apiKey}}` 手动改为真实 API 密钥（如 `sk-xxx`） |

**输出配置表时，必须在表格下方增加一行警告提示**。提示语：`⚠️ Headers 中的 {{apiKey}} 不会被自动替换，请手动改为你的真实 API 密钥。`

### 3. Response Path

- 点号路径从 JSON 根开始，逐层定位到翻译结果
- 数组下标用 `[0]` 语法
- 示例：`{"choices": [{"message": {"content": "你好"}}]}` → `choices[0].message.content`

### 4. Content-Type 与 Body 必须匹配

| Content-Type | Body 格式 | 可粘贴示例 |
|-------------|----------|-----------|
| `application/json` | JSON | `{"text": "{{text}}", "from": "{{sourceLang}}", "to": "{{targetLang}}"}` |
| `application/x-www-form-urlencoded` | 键值对 | `q={{text}}&from={{sourceLang}}&to={{targetLang}}` |

## 特殊场景

### GET 请求
```
https://api.example.com/translate?text={{text}}&source={{sourceLang}}&target={{targetLang}}
```

### 非标准认证
```
{"api-key": "{{apiKey}}", "Content-Type": "application/json"}
```

### ⚠️ 不支持动态签名
接口要求运行时动态计算 `sign`、`salt`、`timestamp` 等 → 判定为不可配置，不给配置表。

### ⚠️ 不支持文本预处理
发送前需截取、编码、拼接哈希等 → 判定为不可配置。

## 示例

### 示例 1：阿里云百炼 Qwen-MT（专用翻译接口）

| 字段 | 填写值 |
|------|--------|
| API URL | `https://dashscope.aliyuncs.com/api/v1/services/aigc/text-generation/generation` |
| Method | `POST` |
| Headers | `{"Authorization": "Bearer {{apiKey}}", "Content-Type": "application/json"}` |
| Body | `{"model": "qwen-mt-turbo", "input": {"messages": [{"content": "{{text}}", "role": "user"}]}, "parameters": {"translation_options": {"source_lang": "{{sourceLang}}", "target_lang": "{{targetLang}}"}}}` |
| Response Path | `output.choices[0].message.content` |

> ⚠️ Headers 中的 `{{apiKey}}` 不会被自动替换，请手动改为你的真实 API 密钥。

### 示例 2：Edge 翻译

| 字段 | 填写值 |
|------|--------|
| API URL | `https://api-edge.cognitive.microsofttranslator.com/translate?api-version=3.0&to={{targetLang}}` |
| Method | `POST` |
| Headers | `{"Authorization": "Bearer {{apiKey}}", "Content-Type": "application/json"}` |
| Body | `[{"text": "{{text}}"}]` |
| Response Path | `[0].translations[0].text` |

> ⚠️ Headers 中的 `{{apiKey}}` 不会被自动替换，请手动改为你的真实 API 密钥。

### 示例 3：OpenAI Chat Completion（无专用翻译接口时兜底）

| 字段 | 填写值 |
|------|--------|
| API URL | `https://api.openai.com/v1/chat/completions` |
| Method | `POST` |
| Headers | `{"Authorization": "Bearer {{apiKey}}", "Content-Type": "application/json"}` |
| Body | `{"model": "gpt-4o-mini", "messages": [{"role": "user", "content": "Translate the following text from {{sourceLang}} to {{targetLang}}. Only output the translation, no explanation.\n\n{{text}}"}]}` |
| Response Path | `choices[0].message.content` |

> ⚠️ Headers 中的 `{{apiKey}}` 不会被自动替换，请手动改为你的真实 API 密钥。

## 不可配置清单

- 请求需要动态签名/加密（有道智云等）
- 请求需要实时获取 token
- 请求体需要文本预处理（截取、编码、拼接哈希）
- 响应结果需要多次请求拼接
