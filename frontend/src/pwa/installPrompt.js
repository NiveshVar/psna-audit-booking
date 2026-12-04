const DISMISS_KEY = 'auditoria_pwa_install_dismissed'

let storedDeferredPrompt = null
const listeners = new Set()
let listenersAttached = false

function notifyInstallListeners() {
  listeners.forEach((cb) => cb(storedDeferredPrompt))
}

export function getStoredDeferredPrompt() {
  return storedDeferredPrompt
}

export function clearStoredDeferredPrompt() {
  storedDeferredPrompt = null
  notifyInstallListeners()
}

export function subscribeInstallPrompt(callback) {
  listeners.add(callback)
  return () => listeners.delete(callback)
}

export function initInstallPromptCapture() {
  if (typeof window === 'undefined' || listenersAttached) return
  listenersAttached = true

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    storedDeferredPrompt = e
    notifyInstallListeners()
  })

  window.addEventListener('appinstalled', () => {
    storedDeferredPrompt = null
    try {
      sessionStorage.setItem(DISMISS_KEY, '1')
    } catch {
      // Ignore storage failures
    }
    notifyInstallListeners()
  })
}

export function isDismissedInSession() {
  try {
    return sessionStorage.getItem(DISMISS_KEY) === '1'
  } catch {
    return false
  }
}

export function dismissInSession() {
  try {
    sessionStorage.setItem(DISMISS_KEY, '1')
  } catch {
    // Ignore storage failures
  }
}
