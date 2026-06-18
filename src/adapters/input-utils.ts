/**
 * contenteditable 输入元素的共享工具函数。
 */

/**
 * 从 contenteditable 元素读取文本，保留换行。
 *
 * 每个子元素（div/p）视为一行，用 \n 连接。
 * 文本节点原样追加。此方式保留用户精确输入，
 * 避免 innerText 多余空行或 textContent 丢失换行的问题。
 */
export function readContentEditableText(input: HTMLElement): string {
  const lines: string[] = []
  for (const child of input.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) {
      const text = child.textContent || ""
      if (text) lines.push(text)
    } else if (child.nodeType === Node.ELEMENT_NODE) {
      lines.push((child as HTMLElement).textContent || "")
    }
  }
  return lines.join("\n")
}
