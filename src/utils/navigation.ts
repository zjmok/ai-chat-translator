/**
 * SPA 导航检测：通过拦截 History API。
 * 替代 URL 轮询（setInterval），改用事件驱动方式。
 */

/**
 * 监听 URL 变化。
 * 拦截 pushState/replaceState 并监听 popstate，URL 变化时触发回调。
 * @returns 清理函数（恢复原生方法、移除监听）
 */
export function onUrlChange(callback: () => void): () => void {
  let lastUrl = location.href

  const check = () => {
    if (location.href !== lastUrl) {
      lastUrl = location.href
      callback()
    }
  }

  // 拦截 pushState
  const originalPushState = history.pushState.bind(history)
  history.pushState = (...args: Parameters<typeof history.pushState>) => {
    originalPushState(...args)
    check()
  }

  // 拦截 replaceState
  const originalReplaceState = history.replaceState.bind(history)
  history.replaceState = (...args: Parameters<typeof history.replaceState>) => {
    originalReplaceState(...args)
    check()
  }

  // 监听浏览器前进/后退
  const popstateHandler = () => check()
  window.addEventListener("popstate", popstateHandler)

  // 返回清理函数
  return () => {
    history.pushState = originalPushState
    history.replaceState = originalReplaceState
    window.removeEventListener("popstate", popstateHandler)
  }
}
