import { useEffect, useState } from 'react'
import { Download, Share, PlusSquare, X } from 'lucide-react'
import { Button } from './ui/button'
import {
  clearStoredDeferredPrompt,
  dismissInSession,
  getStoredDeferredPrompt,
  initInstallPromptCapture,
  isDismissedInSession,
  subscribeInstallPrompt,
} from '../pwa/installPrompt'

function isRunningStandalone() {
  if (typeof window === 'undefined') return false
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  )
}

function detectIosSafari() {
  if (typeof window === 'undefined') return false
  const ua = window.navigator.userAgent || ''
  const platform = window.navigator.platform || ''
  const maxTouchPoints = window.navigator.maxTouchPoints || 0

  const isIosDevice =
    /iphone|ipad|ipod/i.test(ua) || (platform === 'MacIntel' && maxTouchPoints > 1)
  if (!isIosDevice) return false

  const isWebKitSafari =
    /safari/i.test(ua) && !/crios|fxios|edgios|opios|duckduckgo/i.test(ua)
  return isWebKitSafari
}

export default function PwaInstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState(() => getStoredDeferredPrompt())
  const [standalone, setStandalone] = useState(() => isRunningStandalone())
  const [dismissed, setDismissed] = useState(() => isDismissedInSession())
  const [installing, setInstalling] = useState(false)
  const [showIosGuide, setShowIosGuide] = useState(() => detectIosSafari() && !isRunningStandalone())

  useEffect(() => {
    initInstallPromptCapture()

    const unsubscribe = subscribeInstallPrompt((nextPrompt) => {
      setDeferredPrompt(nextPrompt)
      setStandalone(isRunningStandalone())
    })

    const mql = window.matchMedia?.('(display-mode: standalone)')
    const onDisplayChange = () => {
      const nextStandalone = isRunningStandalone()
      setStandalone(nextStandalone)
      if (nextStandalone) setShowIosGuide(false)
    }
    mql?.addEventListener?.('change', onDisplayChange)

    return () => {
      unsubscribe()
      mql?.removeEventListener?.('change', onDisplayChange)
    }
  }, [])

  const handleDismiss = () => {
    setDismissed(true)
    dismissInSession()
  }

  const handleInstallClick = async () => {
    if (!deferredPrompt || installing) return
    setInstalling(true)
    try {
      await deferredPrompt.prompt()
      const choice = await deferredPrompt.userChoice
      if (choice?.outcome === 'accepted') {
        clearStoredDeferredPrompt()
      }
    } catch {
      // Prompt dismissed or failed gracefully
    } finally {
      setInstalling(false)
    }
  }

  if (standalone || dismissed) return null

  const canNativeInstall = Boolean(deferredPrompt)
  if (!canNativeInstall && !showIosGuide) return null

  const baseUrl = import.meta.env.BASE_URL || '/'
  const iconSrc = `${baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`}icons/icon-192.png`

  return (
    <aside
      aria-label="Install application"
      className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-5 sm:bottom-5 z-40 sm:w-[360px] rounded-2xl bg-white border border-[#DCE3EC] shadow-xl p-3.5 text-[#0F172A] animate-in fade-in slide-in-from-bottom-2"
    >
      <div className="flex items-start gap-3">
        <img
          src={iconSrc}
          alt="PSNA Hall app icon"
          className="w-11 h-11 rounded-xl shrink-0 border border-[#E2E8F0]"
        />

        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <h2 className="text-sm font-bold text-[#0F172A] leading-tight">
              Install PSNA Hall App
            </h2>
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Dismiss install prompt"
              className="text-[#64748B] hover:text-[#0F172A] p-0.5 rounded-md hover:bg-[#F1F5F9] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {canNativeInstall ? (
            <>
              <p className="text-xs text-[#475569] mt-0.5 leading-snug">
                Add to your desktop or home screen for instant institutional access.
              </p>
              <div className="mt-2.5 flex items-center gap-2">
                <Button
                  type="button"
                  size="xs"
                  variant="primary"
                  disabled={installing}
                  onClick={handleInstallClick}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{installing ? 'Installing...' : 'Install App'}</span>
                </Button>
                <Button type="button" size="xs" variant="ghost" onClick={handleDismiss}>
                  Not now
                </Button>
              </div>
            </>
          ) : (
            <div className="mt-1 space-y-1.5 text-xs text-[#475569] leading-relaxed">
              <p>Install on iPhone or iPad Safari for a full-screen app experience:</p>
              <p className="inline-flex flex-wrap items-center gap-1 text-[#0F172A] font-medium bg-[#F7F9FB] border border-[#E2E8F0] rounded-lg px-2 py-1">
                <span>Tap</span>
                <Share className="w-3.5 h-3.5 text-[#234060] inline" />
                <strong>Share</strong>
                <span>then</span>
                <PlusSquare className="w-3.5 h-3.5 text-[#234060] inline" />
                <strong>Add to Home Screen</strong>
              </p>
            </div>
          )}
        </div>
      </div>
    </aside>
  )
}
