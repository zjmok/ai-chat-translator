/**
 * Lightweight toast notification.
 * Auto-dismisses after a timeout, no blocking.
 */

const TOAST_CONTAINER_ATTR = "data-lf-toast-container"
const TOAST_CLASS = "lf-toast"
const TOAST_VISIBLE_CLASS = "lf-toast-visible"
const DEFAULT_DURATION_MS = 3000

function ensureContainer(): HTMLElement {
  let container = document.querySelector(`[${TOAST_CONTAINER_ATTR}]`) as HTMLElement | null
  if (!container) {
    container = document.createElement("div")
    container.setAttribute(TOAST_CONTAINER_ATTR, "")
    container.className = "lf-toast-container"
    document.body.appendChild(container)
  }
  return container
}

/**
 * Show a toast message.
 * @param message Text to display
 * @param durationMs Auto-dismiss timeout (default 3000ms)
 */
export function showToast(message: string, durationMs: number = DEFAULT_DURATION_MS): void {
  if (!message) return

  const container = ensureContainer()
  const toast = document.createElement("div")
  toast.className = TOAST_CLASS
  toast.textContent = message
  container.appendChild(toast)

  // Trigger transition to visible state on next frame
  requestAnimationFrame(() => {
    toast.classList.add(TOAST_VISIBLE_CLASS)
  })

  const dismiss = () => {
    toast.classList.remove(TOAST_VISIBLE_CLASS)
    toast.addEventListener("transitionend", () => toast.remove(), { once: true })
    // Safety: remove after 300ms even if transitionend doesn't fire
    setTimeout(() => toast.remove(), 300)
  }

  setTimeout(dismiss, durationMs)
}
