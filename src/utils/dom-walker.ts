/**
 * DOM TreeWalker-based translation for AI chat output.
 *
 * Flow:
 *   DOM → TreeWalker → collect TextNodes (skip code/pre/katex/etc.)
 *   → translate text → insert translation overlay
 *
 * This replaces the regex-based Markdown protection approach.
 * By walking the DOM directly, we never need to protect/restore
 * code blocks, math formulas, or links — they're simply skipped.
 */

/** Tag names whose text content should NOT be translated */
const SKIP_TAGS = new Set([
  "CODE",
  "PRE",
  "SCRIPT",
  "STYLE",
  "KBD",
  "SAMP",
  "VAR",
])

/** CSS class names that indicate non-translatable content (KaTeX, MathJax, etc.) */
const SKIP_CLASSES = [
  "katex",
  "katex-display",
  "MathJax",
  "mathjax",
  "mjx-container",
  "highlight",  // syntax highlight containers
]

/**
 * Check if a node is inside a skip zone (code block, math, etc.)
 */
function isInSkipZone(node: Node): boolean {
  let current = node.parentElement
  while (current) {
    if (SKIP_TAGS.has(current.tagName)) return true
    if (current.tagName === "SPAN" || current.tagName === "DIV") {
      for (const cls of SKIP_CLASSES) {
        if (current.classList.contains(cls)) return true
      }
    }
    current = current.parentElement
  }
  return false
}

export interface TranslatableSegment {
  /** The text content to translate */
  text: string
  /** The DOM nodes that make up this segment */
  nodes: Text[]
  /** The parent block element (paragraph, list item, etc.) for grouping */
  blockParent: Element | null
}

/**
 * Extract translatable text segments from a DOM element.
 * Walks the DOM tree, collecting Text nodes while skipping
 * code blocks, math formulas, and other non-translatable content.
 *
 * Adjacent text nodes within the same block element are grouped
 * into a single segment for better translation context.
 */
export function extractTranslatableSegments(rootElement: Element): TranslatableSegment[] {
  const segments: TranslatableSegment[] = []
  const walker = document.createTreeWalker(
    rootElement,
    NodeFilter.SHOW_TEXT,
    {
      acceptNode: (node: Text) => {
        if (!node.textContent?.trim()) return NodeFilter.FILTER_REJECT
        if (isInSkipZone(node)) return NodeFilter.FILTER_REJECT
        return NodeFilter.FILTER_ACCEPT
      },
    }
  )

  // Group adjacent text nodes by their nearest block-level parent
  let currentBlockParent: Element | null = null
  let currentNodes: Text[] = []
  let currentText = ""

  const flushSegment = () => {
    if (currentText.trim() && currentNodes.length > 0) {
      segments.push({
        text: currentText.trim(),
        nodes: [...currentNodes],
        blockParent: currentBlockParent,
      })
    }
    currentNodes = []
    currentText = ""
  }

  while (walker.nextNode()) {
    const textNode = walker.currentNode as Text
    const blockParent = getBlockParent(textNode)

    // If we moved to a different block parent, flush the current segment
    if (blockParent !== currentBlockParent) {
      flushSegment()
      currentBlockParent = blockParent
    }

    const text = textNode.textContent?.trim() ?? ""
    if (text) {
      currentNodes.push(textNode)
      currentText += (currentText ? " " : "") + text
    }
  }

  flushSegment()

  console.log("[LF dom-walker] extractTranslatableSegments:", {
    rootTag: rootElement.tagName,
    rootClass: rootElement.className?.substring(0, 80),
    segmentCount: segments.length,
    segments: segments.map((s, i) => ({
      i,
      text: s.text.substring(0, 120),
      textLen: s.text.length,
      nodeCount: s.nodes.length,
      blockTag: s.blockParent?.tagName,
    })),
  })

  return segments
}

/**
 * Get the nearest block-level parent element.
 */
function getBlockParent(node: Node): Element | null {
  let current = node.parentElement
  while (current) {
    const display = window.getComputedStyle(current).display
    if (display === "block" || display === "list-item" || display === "flex" || display === "grid") {
      return current
    }
    current = current.parentElement
  }
  return null
}

/**
 * Extract all translatable text from a DOM element as a single string,
 * with non-translatable sections replaced by placeholders.
 * This is useful for translation APIs that need a single string input.
 *
 * Returns:
 *   - text: the text with placeholders for non-translatable content
 *   - map: placeholder → original content mapping
 */
export function extractTextWithPlaceholders(rootElement: Element): {
  text: string
  map: Map<string, string>
} {
  const map = new Map<string, string>()
  let counter = 0
  const result: string[] = []

  const walker = document.createTreeWalker(
    rootElement,
    NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
    {
      acceptNode: (node: Node) => {
        if (node.nodeType === NodeFilter.SHOW_TEXT) {
          if (isInSkipZone(node)) return NodeFilter.FILTER_REJECT
          const text = node.textContent?.trim()
          return text ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT
        }
        // Element node
        const el = node as Element
        if (SKIP_TAGS.has(el.tagName)) return NodeFilter.FILTER_REJECT
        for (const cls of SKIP_CLASSES) {
          if (el.classList?.contains(cls)) return NodeFilter.FILTER_REJECT
        }
        return NodeFilter.FILTER_ACCEPT
      },
    }
  )

  while (walker.nextNode()) {
    const node = walker.currentNode
    if (node.nodeType === NodeFilter.SHOW_TEXT) {
      const text = node.textContent?.trim()
      if (text) result.push(text)
    } else if (node.nodeType === NodeFilter.SHOW_ELEMENT) {
      const el = node as Element
      // For skip-zone elements that passed the filter but have text content
      // (shouldn't happen with our filter, but as safety)
      if (SKIP_TAGS.has(el.tagName)) {
        const placeholder = `__LF_SKIP_${counter++}__`
        map.set(placeholder, el.textContent ?? "")
        result.push(placeholder)
      }
    }
  }

  return { text: result.join(" "), map }
}
