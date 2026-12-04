import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api, { getAuthToken, getTokenRole } from '../services/api'
import { useBooking } from './BookingContext'
import {
  disableWebPushForUser,
  enableWebPushForUser,
  getActivePushSubscription,
  getNotificationPermission,
  isPushSupported,
  syncAppBadgeCount,
  syncExistingPushSubscriptionForUser,
} from '../pwa/pushClient'

const NotificationContext = createContext(null)

function decodeTokenUser(token) {
  if (!token || typeof token !== 'string') return null
  try {
    const parts = token.split('.')
    if (parts.length < 2) return null
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    const json = decodeURIComponent(
      atob(base64)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    )
    return JSON.parse(json)
  } catch {
    return null
  }
}

function rolesMatch(userRole, tokenRole) {
  const u = String(userRole || '').toUpperCase().trim()
  const t = String(tokenRole || '').toUpperCase().trim()
  if (!u || !t) return false
  if (u === t) return true
  if ((u === 'AUDITORIUM HEAD' || u === 'ADMIN') && (t === 'ADMIN' || t === 'AUDITORIUM HEAD')) {
    return true
  }
  return false
}

export function NotificationProvider({ children }) {
  const { currentUser } = useBooking()
  const navigate = useNavigate()

  const [notifications, setNotifications] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [isLoading, setIsLoading] = useState(false)
  const [pushSupported] = useState(() => isPushSupported())
  const [pushConfigured, setPushConfigured] = useState(false)
  const [pushPermission, setPushPermission] = useState(() => getNotificationPermission())
  const [isPushSubscribed, setIsPushSubscribed] = useState(false)
  const [isPushBusy, setIsPushBusy] = useState(false)

  const epochRef = useRef(0)
  const activeControllerRef = useRef(null)

  const invalidateNotificationSync = useCallback(() => {
    epochRef.current += 1
    if (activeControllerRef.current) {
      activeControllerRef.current.abort()
      activeControllerRef.current = null
    }
  }, [])

  const fetchNotifications = useCallback(
    async (userOverride = currentUser) => {
      if (!userOverride) return

      const token = getAuthToken()
      const tokenPayload = decodeTokenUser(token)
      const tokenRole = getTokenRole(token)

      if (!token || !rolesMatch(userOverride.role, tokenRole)) {
        return
      }
      if (userOverride.dbId && tokenPayload?.userId && Number(userOverride.dbId) !== Number(tokenPayload.userId)) {
        return
      }

      if (activeControllerRef.current) {
        activeControllerRef.current.abort()
      }

      const myEpoch = ++epochRef.current
      const controller = new AbortController()
      activeControllerRef.current = controller
      const { signal } = controller

      try {
        const res = await api.notifications.list({ limit: 30, offset: 0 }, { signal, token })
        if (signal.aborted || myEpoch !== epochRef.current) return
        if (res && res.success) {
          const list = Array.isArray(res.notifications) ? res.notifications : []
          const nextUnread = Number(res.unreadCount || 0)
          setNotifications(list)
          setUnreadCount(nextUnread)
          syncAppBadgeCount(nextUnread)
        }
      } catch (err) {
        if (err?.name === 'AbortError') return
      } finally {
        if (activeControllerRef.current === controller) {
          activeControllerRef.current = null
        }
      }
    },
    [currentUser]
  )

  const refreshPushState = useCallback(async (userOverride = currentUser) => {
    if (!userOverride) {
      setPushConfigured(false)
      setIsPushSubscribed(false)
      setPushPermission(getNotificationPermission())
      return
    }
    const token = getAuthToken()
    const tokenRole = getTokenRole(token)
    if (!token || !rolesMatch(userOverride.role, tokenRole)) return

    setPushPermission(getNotificationPermission())
    try {
      const vapid = await api.push.getVapidPublicKey({ token })
      setPushConfigured(Boolean(vapid?.enabled && vapid?.publicKey))
    } catch {
      setPushConfigured(false)
    }

    const sub = await getActivePushSubscription()
    setIsPushSubscribed(Boolean(sub && getNotificationPermission() === 'granted'))
  }, [currentUser])

  // Clear state immediately whenever currentUser switches or logs out
  useEffect(() => {
    invalidateNotificationSync()
    setNotifications([])
    setUnreadCount(0)
    syncAppBadgeCount(0)

    if (!currentUser) {
      setPushConfigured(false)
      setIsPushSubscribed(false)
      return
    }

    setIsLoading(true)
    Promise.all([
      fetchNotifications(currentUser),
      syncExistingPushSubscriptionForUser(getAuthToken()).then(() => refreshPushState(currentUser)),
    ]).finally(() => {
      setIsLoading(false)
    })
  }, [currentUser, invalidateNotificationSync, fetchNotifications, refreshPushState])

  // Background polling synchronized safely with currentUser & epoch
  useEffect(() => {
    if (!currentUser) return
    const timer = setInterval(() => {
      fetchNotifications(currentUser)
    }, 6000)
    return () => clearInterval(timer)
  }, [currentUser, fetchNotifications])

  // Listen to Service Worker push events & notification click navigation
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
    const handleSwMessage = (event) => {
      const msg = event.data
      if (!msg || typeof msg !== 'object') return
      if (msg.type === 'PUSH_RECEIVED') {
        fetchNotifications()
      } else if (msg.type === 'NOTIFICATION_NAVIGATE' && msg.actionUrl) {
        navigate(msg.actionUrl)
        fetchNotifications()
      } else if (msg.type === 'PUSH_SUBSCRIPTION_CHANGED' && msg.subscription) {
        const token = getAuthToken()
        if (token) {
          api.push.subscribe(msg.subscription, { token }).catch(() => {})
        }
      }
    }
    navigator.serviceWorker.addEventListener('message', handleSwMessage)
    return () => navigator.serviceWorker.removeEventListener('message', handleSwMessage)
  }, [fetchNotifications, navigate])

  const markAsRead = useCallback(async (notificationId) => {
    const token = getAuthToken()
    if (!token) return
    const myEpoch = epochRef.current
    try {
      const res = await api.notifications.markRead(notificationId, { token })
      if (myEpoch !== epochRef.current) return
      if (res && res.success) {
        setNotifications((prev) =>
          prev.map((n) => (n.id === notificationId ? { ...n, is_read: true, read_at: res.notification?.read_at || new Date().toISOString() } : n))
        )
        const nextUnread = Number(res.unreadCount ?? 0)
        setUnreadCount(nextUnread)
        syncAppBadgeCount(nextUnread)
      }
    } catch {
      // Ignore read failure safely
    }
  }, [])

  const markAllAsRead = useCallback(async () => {
    const token = getAuthToken()
    if (!token) return
    const myEpoch = epochRef.current
    try {
      const res = await api.notifications.markAllRead({ token })
      if (myEpoch !== epochRef.current) return
      if (res && res.success) {
        const now = new Date().toISOString()
        setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true, read_at: n.read_at || now })))
        setUnreadCount(0)
        syncAppBadgeCount(0)
      }
    } catch {
      // Ignore mark-all failure safely
    }
  }, [])

  const enablePush = useCallback(async () => {
    const token = getAuthToken()
    if (!token) return { ok: false, error: 'Authentication required.' }
    setIsPushBusy(true)
    try {
      await enableWebPushForUser(token)
      setPushPermission('granted')
      setIsPushSubscribed(true)
      return { ok: true }
    } catch (err) {
      setPushPermission(getNotificationPermission())
      setIsPushSubscribed(false)
      return { ok: false, error: err?.message || 'Unable to enable push notifications.' }
    } finally {
      setIsPushBusy(false)
    }
  }, [])

  const disablePush = useCallback(async () => {
    const token = getAuthToken()
    setIsPushBusy(true)
    try {
      await disableWebPushForUser(token)
      setIsPushSubscribed(false)
      return { ok: true }
    } finally {
      setIsPushBusy(false)
    }
  }, [])

  const refreshNotifications = useCallback(() => fetchNotifications(currentUser), [fetchNotifications, currentUser])
  const refreshPushStatus = useCallback(() => refreshPushState(currentUser), [refreshPushState, currentUser])

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadCount,
        isLoading,
        pushSupported,
        pushConfigured,
        pushPermission,
        isPushSubscribed,
        isPushBusy,
        refreshNotifications,
        refreshPushState: refreshPushStatus,
        markAsRead,
        markAllAsRead,
        enablePush,
        disablePush,
      }}
    >
      {children}
    </NotificationContext.Provider>
  )
}

export function useNotifications() {
  const ctx = useContext(NotificationContext)
  if (!ctx) {
    return {
      notifications: [],
      unreadCount: 0,
      isLoading: false,
      pushSupported: false,
      pushConfigured: false,
      pushPermission: 'unsupported',
      isPushSubscribed: false,
      isPushBusy: false,
      refreshNotifications: () => {},
      refreshPushState: async () => {},
      markAsRead: async () => {},
      markAllAsRead: async () => {},
      enablePush: async () => ({ ok: false }),
      disablePush: async () => ({ ok: false }),
    }
  }
  return ctx
}
