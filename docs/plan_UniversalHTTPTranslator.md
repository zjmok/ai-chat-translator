
# Universal HTTP Translator

类似 Postman。

用户配置：

```yaml
Name: My Translator

Method: POST

URL:
https://api.xxx.com/translate

Headers:
Authorization: Bearer {{apiKey}}

Body:
{
  "text": "{{text}}",
  "from": "{{sourceLang}}",
  "to": "{{targetLang}}"
}

Response:
data.translation
```

---

运行时：

```text
text
sourceLang
targetLang
```

自动替换：

```json
{
  "text": "Hello",
  "from": "en",
  "to": "zh"
}
```

发送请求。

---

响应：

```json
{
  "code": 0,
  "data": {
    "translation": "你好"
  }
}
```

解析：

```text
data.translation
```

返回。

---

# UI 推荐

不要让用户直接编辑 JSON。

采用三层。

---

## Basic

普通用户

```text
Provider Name

API URL

API Key

Response Path
```

---

## Advanced

展开：

```text
HTTP Method

Headers

Request Template

Response Template
```

---

## Test

必须有。

```text
源语言:
English

目标语言:
Chinese

测试文本:
Hello World
```

按钮：

```text
[测试连接]
```

下面显示：

```text
✓ 成功

结果:
你好世界
```

---

# 更进一步

其实翻译接口本质就三种：

## 类型1

直接返回文本

```json
{
  "translation": "你好"
}
```

---

## 类型2

OpenAI

```json
{
  "choices": [
    {
      "message": {
        "content": "你好"
      }
    }
  ]
}
```

---

## 类型3

数组

```json
{
  "data": [
    {
      "translatedText": "你好"
    }
  ]
}
```

---

所以 Response Path 足够：

```text
translation

choices[0].message.content

data[0].translatedText
```

---

# 我会怎么设计

新增：

```ts
interface UniversalTranslatorConfig {
    name: string

    method: string

    url: string

    headers: Record<string, string>

    bodyTemplate: string

    responsePath: string
}
```

---

UI：

```text
翻译引擎

Google

Edge

OpenAI Compatible

Universal HTTP
```

---

然后允许：

```text
创建翻译器
```

多个实例：

```text
My DeepL

My Azure

My Company Translator

My Internal Gateway
```

---

这样以后即使用户遇到：

```text
某个新翻译API
某个企业接口
某个AI网关
```

你都不用再发版本支持。

用户自己配置即可。

从产品演进角度看，这是比继续增加 Provider 更好的终点方案。
