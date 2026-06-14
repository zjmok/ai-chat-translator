正则方案最终一定会越来越复杂。

原因不是你的正则写得不好，而是：

```text
Markdown ≠ 正则语言
```

例如：

```markdown
[link](https://example.com)

[link with `code`](https://example.com)

![image](url)

[ref][1]

[1]: https://example.com

[outer [inner]](url)

[link](https://example.com?a=(1))
```

这些情况正则很快就会失控。

---

# 推荐方案：Markdown AST

不要：

```text
Markdown
↓
正则保护
↓
翻译
↓
正则恢复
```

改成：

```text
Markdown
↓
AST
↓
仅翻译文本节点
↓
重新生成 Markdown
```

---

## 技术栈

```bash
pnpm add unified remark-parse remark-stringify unist-util-visit
```

---

## 流程

```text
Markdown
↓
remark parse
↓
AST

heading
paragraph
list
code
link
image
blockquote
table
...

↓
仅提取 text 节点

↓
翻译

↓
写回 AST

↓
remark stringify
```

---

# 示例

输入：

````markdown
# Kotlin

Visit [official site](https://kotlinlang.org)

```kotlin
println("Hello")
```
````

AST：

```text
root
├─ heading
│  └─ text("Kotlin")
├─ paragraph
│  ├─ text("Visit ")
│  └─ link
│      └─ text("official site")
└─ code
```

---

翻译时：

```text
"Kotlin"
"Visit "
"official site"
```

参与翻译

---

而：

```text
https://kotlinlang.org
code block
```

完全跳过

---

生成：

````markdown
# Kotlin

访问 [官方网站](https://kotlinlang.org)

```kotlin
println("Hello")
```
````

格式 100% 保留。

---

# 更进一步（推荐）

不要翻译整个 Markdown。

翻译 AST 中的叶子节点。

例如：

```text
heading
paragraph
list item
blockquote
table cell
```

分别翻译。

---

这样：

```markdown
# Title

Hello world

- item1
- item2
```

会变成：

```markdown
# 标题

你好世界

- 项目1
- 项目2
```

结构完全不变。

---

# AI 输出场景更推荐的方案

实际上你处理的是：

```text
ChatGPT DOM
↓
HTML
```

不是 Markdown 文件。

因此我更推荐：

```text
HTML
↓
DOM Tree
↓
只翻译 TextNode
↓
跳过
    code
    pre
    script
    style
    katex
    mathjax
↓
插入翻译层
```

而不是：

```text
DOM
↓
转 Markdown
↓
翻译
↓
再转回来
```

---

# 针对你的项目

优先级建议：

## MVP

```text
DOM Tree Walker
+
TextNode 翻译
+
Code Block 跳过
+
KaTeX 跳过
```

---

## P1

```text
remark AST
```

用于：

* 导出 Markdown
* 双语导出
* 历史缓存

---

## 不建议继续投入

类似：

```js
/\[([^\[\]]*?)\]\(([^)]+?)\)/g
```

以及：

```js
/code block/
/table/
/list/
/quote/
```

这种保护规则。

因为很快会发展成：

```text
100+
正则
```

最后仍然无法覆盖真实世界 Markdown。

对于你的项目，我会把：

```text
正则保护 Markdown
```

直接从架构里移除，改为：

```text
AST（Markdown）
或
DOM Tree（网页）
```

这是长期可维护的方案。
