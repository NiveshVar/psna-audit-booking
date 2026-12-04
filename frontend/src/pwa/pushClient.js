import api from '../services/api'

export function isPushSupported() {
  if (typeof window === 'undefined') return false
  return (
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  )
}

export function getNotificationPermission() {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported'
  }
  return Notification.permission
}

export function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = window.atob(base64)
  const outputArray = new Uint8Array(rawData.length)
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i)
  }
  return outputArray
}

export function syncAppBadgeCount(unreadCount) {
  if (typeof navigator === 'undefined') return
  const count = Math.max(0, Number(unreadCount) || 0)
  try {
    if (count > 0 && typeof navigator.setAppBadge === 'function') {
      navigator.setAppBadge(count).catch(() => {})
    } else if (count === 0 && typeof navigator.clearAppBadge === 'function') {
      navigator.clearAppBadge().catch(() => {})
    } else if (count === 0 && typeof navigator.setAppBadge === 'function') {
      navigator.setAppBadge(0).catch(() => {})
    }
  } catch {
    // Ignore unsupported badge calls
  }
}

async function getServiceWorkerRegistration(waitTimeoutMs = 2500) {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null
  }
  try {
    const existing = await navigator.serviceWorker.getRegistration()
    if (existing) return existing

    const timeoutPromise = new Promise((resolve) => {
      setTimeout(() => resolve(null), waitTimeoutMs)
    })
    return await Promise.race([navigator.serviceWorker.ready.catch(() => null), timeoutPromise])
  } catch {
    return null
  }
}

export async function getActivePushSubscription() {
  if (!isPushSupported()) return null
  try {
    const reg = await getServiceWorkerRegistration(2500)
    if (!reg || !reg.pushManager) return null
    return await reg.pushManager.getSubscription()
  } catch {
    return null
  }
}

export async function syncExistingPushSubscriptionForUser(token) {
  if (!token || !isPushSupported()) return false
  if (Notification.permission !== 'granted') return false
  try {
    const reg = await getServiceWorkerRegistration(3000)
    if (!reg || !reg.pushManager) return false
    const sub = await reg.pushManager.getSubscription()
    if (!sub) return false
    await api.push.subscribe(sub.toJSON(), { token })
    return true
  } catch {
    return false
  }
}

export async function enableWebPushForUser(token) {
  if (!isPushSupported()) {
    throw new Error('Web Push notifications are not supported by this browser.')
  }
  if (!token) {
    throw new Error('Authentication required to enable push alerts.')
  }

  const keyRes = await api.push.getVapidPublicKey({ token })
  if (!keyRes?.enabled || !keyRes?.publicKey) {
    throw new Error('Push delivery is not configured on the server.')
  }

  let permission = Notification.permission
  if (permission === 'default') {
    permission = await Notification.requestPermission()
  }
  if (permission !== 'granted') {
    throw new Error('Notification permission was not granted.')
  }

  const reg = await getServiceWorkerRegistration(4000)
  if (!reg || !reg.pushManager) {
    throw new Error('Service Worker is not active yet. Use the built preview app (npm run preview) and reload once.')
  }
  let sub = await reg.pushManager.getSubscription()
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(keyRes.publicKey),
    })
  }

  await api.push.subscribe(sub.toJSON(), { token })
  return sub
}

export async function disableWebPushForUser(token) {
  if (!isPushSupported()) return false
  try {
    const reg = await navigator.serviceWorker.getRegistration()
    if (!reg || !reg.pushManager) return false
    const sub = await reg.pushManager.getSubscription()
    if (!sub) return false
    const endpoint = sub.endpoint
    if (token && endpoint) {
      await api.push.unsubscribe(endpoint, { token }).catch(() => {})
    }
    await sub.unsubscribe().catch(() => {})
    return true
  } catch {
    return false
  }
}

export async function detachPushSubscriptionFromServerOnly(token) {
  if (!token || !isPushSupported()) return false
  try {
    const reg = await navigator.serviceWorker.getRegistration()
    if (!reg || !reg.pushManager) return false
    const sub = await reg.pushManager.getSubscription()
    if (sub?.endpoint) {
      await api.push.unsubscribe(sub.endpoint, { token }).catch(() => {})
      return true
    }
    return false
  } catch {
    return false
  }
}
