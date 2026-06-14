/** Shared overlay insertion utilities for adapters */

/**
 * Insert overlay before the target element.
 * If the previous sibling is already a translation overlay, replace it.
 */
export function insertBeforeWithReplace(target: Element, overlay: HTMLElement): void {
  const prev = target.previousElementSibling
  if (prev?.classList.contains("lf-translation-overlay")) {
    prev.replaceWith(overlay)
  } else {
    target.before(overlay)
  }
}

/**
 * Insert overlay after the target element.
 * If the next sibling is already a translation overlay, replace it.
 */
export function insertAfterWithReplace(target: Element, overlay: HTMLElement): void {
  const next = target.nextElementSibling
  if (next?.classList.contains("lf-translation-overlay")) {
    next.replaceWith(overlay)
  } else {
    target.after(overlay)
  }
}
