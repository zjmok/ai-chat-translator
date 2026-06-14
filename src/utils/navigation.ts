/**
 * SPA navigation detection via History API interception.
 * Replaces URL polling (setInterval) with event-driven approach.
 */

export function onUrlChange(callback: () => void): () => void {
  let lastUrl = location.href

  const check = () => {
    if (location.href !== lastUrl) {
      lastUrl = location.href
      callback()
    }
  }

  // Intercept pushState
  const originalPushState = history.pushState.bind(history)
  history.pushState = (...args: Parameters<typeof history.pushState>) => {
    originalPushState(...args)
    check()
  }

  // Intercept replaceState
  const originalReplaceState = history.replaceState.bind(history)
  history.replaceState = (...args: Parameters<typeof history.replaceState>) => {
    originalReplaceState(...args)
    check()
  }

  // Listen for browser back/forward
  const popstateHandler = () => check()
  window.addEventListener("popstate", popstateHandler)

  // Return cleanup function
  return () => {
    history.pushState = originalPushState
    history.replaceState = originalReplaceState
    window.removeEventListener("popstate", popstateHandler)
  }
}
