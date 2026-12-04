import { createContext, useContext, useEffect, useState, useMemo, useCallback, useRef } from 'react'
import { DUMMY_USERS, INITIAL_REQUESTS, REQUEST_STATUS, syncStaffFromDb } from '../data/mockData'
import { DEPARTMENTS, getHodForDepartment, getDepartmentByName, formatDepartmentLabel, syncDepartmentsFromDb } from '../data/departments'
import { HALLS, getControllerForAuditorium, syncAuditoriumsFromDb } from '../data/halls'
import api, { getAuthToken, setAuthToken, getTokenRole, isTokenExpired } from '../services/api'
import { detachPushSubscriptionFromServerOnly, syncAppBadgeCount } from '../pwa/pushClient'

const BookingContext = createContext(null)

function roleMatchesToken(userRole, tokenRole) {
  if (!userRole || !tokenRole) return false
  const u = String(userRole).toUpperCase().trim()
  const t = String(tokenRole).toUpperCase().trim()
  if (u === t) return true
  if ((u === 'ADMIN' || u === 'AUDITORIUM HEAD') && (t === 'ADMIN' || t === 'AUDITORIUM HEAD')) return true
  if (u === 'SUPER_HEAD' && (t === 'SUPER_HEAD' || t === 'SUPER_ADMIN')) return true
  return false
}

export const STORAGE_KEYS = {
  CURRENT_USER: 'auditoria_v2_current_user',
  REQUESTS: 'auditoria_v2_requests',
  AUTH_TOKEN: 'auditoria_jwt_token',
  SUPER_HEAD_SESSION: 'auditoria_super_head_session',
}

const AUTH_BROADCAST_CHANNEL = 'auditoria_auth_sync'

export function broadcastAuthEvent(payload) {
  try {
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      const channel = new BroadcastChannel(AUTH_BROADCAST_CHANNEL)
      channel.postMessage({ ...payload, timestamp: Date.now() })
      channel.close()
    }
  } catch (e) {
    // BroadcastChannel ignore
  }
}

// Map backend DB statuses to UI statuses
export function mapBackendStatusToUi(status) {
  if (!status) return REQUEST_STATUS.PENDING_PRINCIPAL
  const s = String(status).toUpperCase()
  switch (s) {
    case 'PENDING_PRINCIPAL':
      return REQUEST_STATUS.PENDING_PRINCIPAL
    case 'APPROVED_BY_PRINCIPAL':
    case 'PENDING_DEAN':
      return REQUEST_STATUS.PENDING_DEAN
    case 'APPROVED_BY_DEAN':
    case 'PENDING_ADMIN':
    case 'ADMIN_CHECKING':
    case 'ARRANGEMENTS_CHECKED':
    case 'APPROVED':
      return REQUEST_STATUS.APPROVED
    case 'CONFIRMED':
    case 'APPROVED_BOOKED':
      return REQUEST_STATUS.CONFIRMED
    case 'REJECTED_BY_PRINCIPAL':
    case 'REJECTED_BY_DEAN':
    case 'CANCELLED':
    case 'REJECTED':
      return REQUEST_STATUS.REJECTED
    default:
      if (s.includes('REJECT')) return REQUEST_STATUS.REJECTED
      return status || REQUEST_STATUS.PENDING_PRINCIPAL
  }
}

// Convert Backend Booking DB record to rich Frontend Request object
export function normalizeBackendBooking(b) {
  if (!b) return null

  const audId = b.auditorium_id
  const audName = b.auditorium_name || (audId === 1 ? 'SRL Auditorium' : audId === 2 ? 'Civil Mech Auditorium' : audId === 3 ? 'Shanon Hall' : 'Auditorium')
  const matchedHall = HALLS.find((h) => h.name.toLowerCase() === (audName || '').toLowerCase() || h.id === String(audId))
  const hallId = matchedHall ? matchedHall.id : (audName.toLowerCase().includes('srl') ? 'srl-auditorium' : audName.toLowerCase().includes('civil') ? 'civil-mech-auditorium' : 'shanon-hall')
  
  let dateStr = ''
  if (b.event_date) {
    if (typeof b.event_date === 'string') {
      const match = b.event_date.match(/^(\d{4})-(\d{2})-(\d{2})/)
      dateStr = match ? `${match[1]}-${match[2]}-${match[3]}` : b.event_date.slice(0, 10)
    } else if (b.event_date instanceof Date) {
      const y = b.event_date.getFullYear()
      const m = String(b.event_date.getMonth() + 1).padStart(2, '0')
      const d = String(b.event_date.getDate()).padStart(2, '0')
      dateStr = `${y}-${m}-${d}`
    }
  }
  const period = b.period_slot || (b.start_time && b.start_time.startsWith('09') ? ((b.end_time && (b.end_time.startsWith('17') || b.end_time.startsWith('18') || b.end_time.startsWith('05'))) ? 'FULL_DAY' : 'FN') : 'AN')
  const periodName = period === 'FN' ? 'Forenoon (09:00 – 13:00)' : period === 'FULL_DAY' ? 'Full Day (09:00 – 17:30)' : 'Afternoon (14:00 – 17:30)'
  
  const overallStatus = mapBackendStatusToUi(b.status || b.overallStatus)
  const isPrincipalRejected = b.status === 'REJECTED_BY_PRINCIPAL' || (b.principalApproval && b.principalApproval.status === 'REJECTED')
  const isDeanRejected = b.status === 'REJECTED_BY_DEAN' || (b.deanApproval && b.deanApproval.status === 'REJECTED')
  
  const isPrincipalApproved = ['APPROVED_BY_PRINCIPAL', 'PENDING_DEAN', 'APPROVED_BY_DEAN', 'PENDING_ADMIN', 'ADMIN_CHECKING', 'ARRANGEMENTS_CHECKED', 'CONFIRMED'].includes(b.status) || Boolean(b.principal_action_at || b.principal_id || (b.principalApproval && b.principalApproval.status === 'APPROVED'))
  const isDeanApproved = ['APPROVED_BY_DEAN', 'PENDING_ADMIN', 'ADMIN_CHECKING', 'ARRANGEMENTS_CHECKED', 'CONFIRMED'].includes(b.status) || Boolean(b.dean_action_at || b.dean_id || (b.deanApproval && b.deanApproval.status === 'APPROVED'))
  const isAdminConfirmed = b.status === 'CONFIRMED' || b.overallStatus === REQUEST_STATUS.CONFIRMED || (b.auditoriumHeadApproval && b.auditoriumHeadApproval.status === 'APPROVED')

  const rejectionReason = b.rejection_reason || b.rejectionReason || (isPrincipalRejected ? b.principal_remarks || b.principalApproval?.remarks : (isDeanRejected ? b.dean_remarks || b.deanApproval?.remarks : '')) || ''

  let statusLabel = 'PENDING'
  if (isAdminConfirmed) statusLabel = 'CONFIRMED'
  else if (isDeanApproved) statusLabel = 'APPROVED'
  else if (isPrincipalApproved) statusLabel = 'APPROVED_BY_PRINCIPAL'
  else if (isPrincipalRejected) statusLabel = 'Rejected by Principal'
  else if (isDeanRejected) statusLabel = 'Rejected by Dean'
  else if (overallStatus === REQUEST_STATUS.REJECTED) statusLabel = b.statusLabel || 'REJECTED'
  else if (b.status === 'CANCELLED') statusLabel = 'Cancelled'

  const controller = getControllerForAuditorium(hallId)

  return {
    id: b.booking_ref || `REQ-${b.id}`,
    dbId: b.id,
    bookingRef: b.booking_ref,
    eventName: b.event_name || 'Department Event',
    department: b.department || 'General',
    hodName: b.department ? formatDepartmentLabel(b.department) : (b.hod_name || 'Department HOD'),
    requesterEmail: b.hod_email || '',
    hodPhone: b.hod_phone || b.phone || b.phone_number || '',
    requesterPhone: b.hod_phone || b.phone || b.phone_number || '',
    bookingStaffName: b.booking_staff_name || b.staff_name || b.bookingStaffName || '',
    bookingStaffPhone: b.booking_staff_phone || b.staff_phone || b.bookingStaffPhone || '',
    auditoriumId: hallId,
    dbAuditoriumId: b.auditorium_id,
    auditoriumName: audName,
    date: dateStr,
    startTime: b.start_time || null,
    endTime: b.end_time || null,
    period: period,
    periodName: periodName,
    expectedParticipants: b.participant_count || 200,
    purpose: b.event_purpose || b.event_description || 'Academic Presentation & Event',
    posterUrl: b.poster_url || (b.booking_ref ? `/api/bookings/ref/${b.booking_ref}/poster` : (b.id ? `/api/bookings/ref/${b.id}/poster` : null)),
    posterName: b.poster_name || (b.poster_url ? b.poster_url.split('/').pop() : 'Event Poster'),
    rawStatus: b.status || (overallStatus === REQUEST_STATUS.REJECTED ? 'REJECTED' : 'PENDING_PRINCIPAL'),
    overallStatus: overallStatus,
    statusLabel: statusLabel,
    adminRemarks: b.admin_remarks || '',
    rejectionReason: rejectionReason,
    controller: {
      name: controller.name,
      phone: controller.phone,
      email: controller.email,
    },
    principalApproval: {
      status: isPrincipalApproved ? 'APPROVED' : (isPrincipalRejected ? 'REJECTED' : (b.principalApproval?.status || 'PENDING')),
      updatedBy: b.principal_name || (b.principalApproval?.updatedBy || null),
      updatedAt: b.principal_action_at || b.principalApproval?.updatedAt || null,
      remarks: b.principal_remarks || (isPrincipalRejected ? rejectionReason : (b.principalApproval?.remarks || '')),
    },
    deanApproval: {
      status: isDeanApproved ? 'APPROVED' : (isDeanRejected ? 'REJECTED' : (b.deanApproval?.status || 'PENDING')),
      updatedBy: b.dean_name || (isDeanApproved || isDeanRejected ? 'Dr. K. Vijayakumar (Dean)' : (b.deanApproval?.updatedBy || null)),
      updatedAt: b.dean_action_at || b.deanApproval?.updatedAt || null,
      remarks: b.dean_remarks || (isDeanRejected ? rejectionReason : (b.deanApproval?.remarks || '')),
    },
    auditoriumHeadApproval: {
      status: isAdminConfirmed ? 'APPROVED' : (b.auditoriumHeadApproval?.status || 'PENDING'),
      updatedBy: b.admin_name || (b.auditoriumHeadApproval?.updatedBy || null),
      updatedAt: b.admin_action_at || b.auditoriumHeadApproval?.updatedAt || null,
      remarks: b.admin_remarks || (b.auditoriumHeadApproval?.remarks || ''),
    },
    allocatedTechnicians: Array.isArray(b.allocated_technicians) 
      ? b.allocated_technicians 
      : (typeof b.allocated_technicians === 'string' 
          ? (() => { try { return JSON.parse(b.allocated_technicians) } catch { return [] } })() 
          : (b.technicians || [])),
    allocatedWorkerName: b.allocated_worker_name || null,
    allocatedWorkerPhone: b.allocated_worker_phone || null,
    arrangements: Array.isArray(b.arrangements)
      ? b.arrangements
      : Array.isArray(b.required_arrangements)
      ? b.required_arrangements
      : typeof b.required_arrangements === 'string'
      ? (() => { try { return JSON.parse(b.required_arrangements) } catch { return [] } })()
      : [],
    createdAt: b.created_at || new Date().toISOString(),
  }
}

export function BookingProvider({ children }) {
  // 1. Current User State (retrieved from shared browser storage, validated against JWT expiry & role)
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const token = getAuthToken()
      const tokenRole = getTokenRole(token)
      const tokenValid = Boolean(token) && !isTokenExpired(token)

      const saved = localStorage.getItem(STORAGE_KEYS.CURRENT_USER)
      if (saved) {
        const parsed = JSON.parse(saved)
        if (parsed && tokenValid && roleMatchesToken(parsed.role, tokenRole)) {
          if (String(parsed.role || '').toUpperCase() === 'HOD') {
            const deptLabel = formatDepartmentLabel(parsed.department)
            const deptCode = getDepartmentByName(parsed.department)?.code || parsed.department || 'D'
            return {
              ...parsed,
              name: deptLabel,
              avatarLetter: String(deptCode).charAt(0).toUpperCase(),
            }
          }
          return parsed
        }
      } else {
        const savedSuperHead = localStorage.getItem(STORAGE_KEYS.SUPER_HEAD_SESSION)
        if (savedSuperHead) {
          const sh = JSON.parse(savedSuperHead)
          const shToken = token || sh?.token || null
          if (sh && sh.role === 'SUPER_HEAD' && shToken && !isTokenExpired(shToken) && roleMatchesToken('SUPER_HEAD', getTokenRole(shToken))) {
            return {
              id: 'user_superhead',
              name: sh.name || 'Super Head Administrator',
              email: sh.email,
              role: 'SUPER_HEAD',
              roleTitle: 'Super Head Administrator',
            }
          }
        }
      }

      // Token missing, expired, or role-mismatched -> clear stale local session
      localStorage.removeItem(STORAGE_KEYS.CURRENT_USER)
      localStorage.removeItem(STORAGE_KEYS.AUTH_TOKEN)
      localStorage.removeItem(STORAGE_KEYS.SUPER_HEAD_SESSION)
      localStorage.removeItem(STORAGE_KEYS.REQUESTS)
    } catch {
      // Ignore parse error
    }
    return null
  })

  // 2. Active Requests State
  const [requests, setRequests] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.REQUESTS)
      if (saved) return JSON.parse(saved)
    } catch {
      // Ignore parse error
    }
    return INITIAL_REQUESTS
  })

  // 3. Live DB Auditoriums
  const [auditoriumsList, setAuditoriumsList] = useState([])
  const [isBackendConnected, setIsBackendConnected] = useState(false)
  const [latestConfirmationAlert, setLatestConfirmationAlert] = useState(null)

  // Session epoch & in-flight sync request cancellation (prevents stale token/role races)
  const authEpochRef = useRef(0)
  const activeSyncControllerRef = useRef(null)
  const isAuthenticatingRef = useRef(false)

  const invalidatePendingRequests = useCallback(() => {
    authEpochRef.current += 1
    if (activeSyncControllerRef.current) {
      activeSyncControllerRef.current.abort()
      activeSyncControllerRef.current = null
    }
  }, [])

  // Persist State to LocalStorage
  useEffect(() => {
    if (currentUser) {
      localStorage.setItem(STORAGE_KEYS.CURRENT_USER, JSON.stringify(currentUser))
    } else {
      localStorage.removeItem(STORAGE_KEYS.CURRENT_USER)
    }
  }, [currentUser])

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.REQUESTS, JSON.stringify(requests))
  }, [requests])

  const clearLocalSessionState = useCallback(() => {
    const previousToken = getAuthToken()
    if (previousToken) {
      detachPushSubscriptionFromServerOnly(previousToken)
    }
    syncAppBadgeCount(0)
    invalidatePendingRequests()
    isAuthenticatingRef.current = false
    api.auth.logout()
    setRequests([])
    setCurrentUser(null)
    localStorage.removeItem(STORAGE_KEYS.CURRENT_USER)
    localStorage.removeItem(STORAGE_KEYS.AUTH_TOKEN)
    localStorage.removeItem(STORAGE_KEYS.SUPER_HEAD_SESSION)
    localStorage.removeItem(STORAGE_KEYS.REQUESTS)
    broadcastAuthEvent({ type: 'LOGOUT' })
  }, [invalidatePendingRequests])

  // Verify active JWT token exists, is unexpired, and matches active user role (zero hardcoded credential fallback)
  const ensureAuthForUser = useCallback(async (userToUse = currentUser) => {
    if (!userToUse) return null
    const token = getAuthToken()
    if (!token || isTokenExpired(token)) {
      clearLocalSessionState()
      return null
    }
    const tokenRole = getTokenRole(token)
    if (roleMatchesToken(userToUse.role, tokenRole)) {
      return token
    }
    clearLocalSessionState()
    return null
  }, [currentUser, clearLocalSessionState])

  // Helper to fetch live auditoriums from Backend PostgreSQL DB
  const refreshAuditoriums = useCallback(async () => {
    try {
      const res = await api.auditoriums.getAll()
      if (res && res.auditoriums) {
        syncAuditoriumsFromDb(res.auditoriums)
        setAuditoriumsList(res.auditoriums)
        setIsBackendConnected(true)
      }
    } catch (err) {
      console.warn('[BookingContext] Notice fetching auditoriums from backend:', err.message)
    }
  }, [])

  // Helper to fetch and synchronize live staff & role mappings from PostgreSQL (authenticated only)
  const refreshStaffData = useCallback(async () => {
    const token = getAuthToken()
    if (!token || isTokenExpired(token)) return
    try {
      const res = await api.staff.getAll().catch(() => null)
      if (res && res.success) {
        if (Array.isArray(res.departments) && res.departments.length > 0) {
          syncDepartmentsFromDb(res.departments)
        }
        syncStaffFromDb({
          dean: res.dean,
          principal: res.principal,
          hall_admins: res.hall_admins,
        })
        setIsBackendConnected(true)
        window.dispatchEvent(new CustomEvent('auditoria_staff_updated', { detail: { type: 'all' } }))
      }
    } catch (err) {
      console.warn('[BookingContext] Notice fetching staff from backend:', err.message)
    }
  }, [])

  // Helper to synchronize live requests from PostgreSQL based on current role
  const refreshRequests = useCallback(async (userToUse = currentUser) => {
    if (!userToUse || isAuthenticatingRef.current) return

    // Abort any slower previous sync so responses from different roles/tabs never race
    if (activeSyncControllerRef.current) {
      activeSyncControllerRef.current.abort()
    }
    const myEpoch = ++authEpochRef.current
    const controller = new AbortController()
    activeSyncControllerRef.current = controller
    const { signal } = controller

    try {
      await ensureAuthForUser(userToUse)
      if (signal.aborted || myEpoch !== authEpochRef.current || isAuthenticatingRef.current) return

      const activeToken = getAuthToken()
      const tokenRole = getTokenRole(activeToken)
      if (!roleMatchesToken(userToUse.role, tokenRole)) {
        return
      }

      const upperRole = String(userToUse.role || '').toUpperCase()
      if (upperRole === 'SUPER_HEAD' || upperRole === 'SUPER_ADMIN') {
        setIsBackendConnected(true)
        return
      }

      const reqOpts = { signal, token: activeToken }
      let backendBookings = []

      if (upperRole === 'DEAN') {
        const [pendingRes, historyRes] = await Promise.all([
          api.dean.getPending(reqOpts).catch((e) => { if (e?.name === 'AbortError') throw e; return null }),
          api.dean.getHistory(reqOpts).catch((e) => { if (e?.name === 'AbortError') throw e; return null }),
        ])
        backendBookings = [
          ...(pendingRes?.bookings || []),
          ...(historyRes?.bookings || []),
        ]
      } else if (upperRole === 'PRINCIPAL') {
        const [pendingRes, historyRes] = await Promise.all([
          api.principal.getPending(reqOpts).catch((e) => { if (e?.name === 'AbortError') throw e; return null }),
          api.principal.getHistory(reqOpts).catch((e) => { if (e?.name === 'AbortError') throw e; return null }),
        ])
        backendBookings = [
          ...(pendingRes?.bookings || []),
          ...(historyRes?.bookings || []),
        ]
      } else if (upperRole === 'ADMIN' || upperRole === 'AUDITORIUM HEAD') {
        const [pendingRes, historyRes] = await Promise.all([
          api.admin.getPending(reqOpts).catch((e) => { if (e?.name === 'AbortError') throw e; return null }),
          api.admin.getEventHistory({}, reqOpts).catch((e) => { if (e?.name === 'AbortError') throw e; return null }),
        ])
        backendBookings = [
          ...(pendingRes?.bookings || []),
          ...(historyRes?.events || []),
        ]
      } else {
        // HOD role
        const res = await api.bookings.getMyRequests(reqOpts).catch((e) => { if (e?.name === 'AbortError') throw e; return null })
        if (res && res.bookings) backendBookings = res.bookings
      }

      if (signal.aborted || myEpoch !== authEpochRef.current) return

      // Only roles allowed by backend RBAC (/api/bookings/overall-bookings) fetch overall bookings directly;
      // Principal and Dean receive their campus history via /principal/history and /dean/history.
      const canFetchOverall =
        upperRole === 'HOD' || upperRole === 'ADMIN' || upperRole === 'AUDITORIUM HEAD'
      const overallRes = canFetchOverall
        ? await api.bookings.getOverallBookings(reqOpts).catch((e) => { if (e?.name === 'AbortError') throw e; return null })
        : null
      const overallBookings = (overallRes && overallRes.bookings) ? overallRes.bookings : []

      if (signal.aborted || myEpoch !== authEpochRef.current) return

      // Also fetch confirmed schedule to ensure calendar is populated
      const scheduleRes = await api.admin.getSchedule({}, reqOpts).catch((e) => { if (e?.name === 'AbortError') throw e; return null })
      const confirmedSchedule = (scheduleRes && scheduleRes.schedule) ? scheduleRes.schedule : []

      if (signal.aborted || myEpoch !== authEpochRef.current) return

      // Merge and deduplicate bookings by id (role-authorized datasets win over minimal public schedule)
      const allFetched = [...backendBookings, ...overallBookings, ...confirmedSchedule]
      if (allFetched.length > 0) {
        const map = new Map()
        allFetched.forEach((b) => {
          if (!map.has(b.id)) {
            map.set(b.id, normalizeBackendBooking(b))
          }
        })
        const normalizedList = Array.from(map.values())
        setRequests(normalizedList)
      }
      setIsBackendConnected(true)
    } catch (err) {
      if (err?.name === 'AbortError') return
      console.warn('[BookingContext] Notice synchronizing requests:', err.message)
    } finally {
      if (activeSyncControllerRef.current === controller) {
        activeSyncControllerRef.current = null
      }
    }
  }, [currentUser, ensureAuthForUser])

  // Multi-tab Session Synchronization
  useEffect(() => {
    const handleAuthSync = () => {
      try {
        const savedUserStr = localStorage.getItem(STORAGE_KEYS.CURRENT_USER)
        const savedSuperHeadStr = localStorage.getItem(STORAGE_KEYS.SUPER_HEAD_SESSION)
        let targetUser = null

        if (savedUserStr) {
          targetUser = JSON.parse(savedUserStr)
        } else if (savedSuperHeadStr) {
          const sh = JSON.parse(savedSuperHeadStr)
          if (sh && sh.role === 'SUPER_HEAD') {
            targetUser = {
              id: 'user_superhead',
              name: sh.name || 'Super Head Administrator',
              email: sh.email,
              role: 'SUPER_HEAD',
              roleTitle: 'Super Head Administrator',
            }
          }
        }

        const currentStr = currentUser ? JSON.stringify(currentUser) : null
        const targetStr = targetUser ? JSON.stringify(targetUser) : null

        if (currentStr !== targetStr) {
          invalidatePendingRequests()
          if (!targetUser || targetUser.role !== currentUser?.role) {
            setRequests([])
          }
          setCurrentUser(targetUser)
        }
      } catch (err) {
        console.warn('[BookingContext] Auth sync error:', err)
      }
    }

    const handleStorageEvent = (e) => {
      if (
        !e.key ||
        e.key === STORAGE_KEYS.CURRENT_USER ||
        e.key === STORAGE_KEYS.AUTH_TOKEN ||
        e.key === STORAGE_KEYS.SUPER_HEAD_SESSION
      ) {
        handleAuthSync()
      }
    }

    window.addEventListener('storage', handleStorageEvent)

    let channel = null
    try {
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        channel = new BroadcastChannel(AUTH_BROADCAST_CHANNEL)
        channel.onmessage = (event) => {
          if (event.data && (event.data.type === 'LOGIN' || event.data.type === 'LOGOUT')) {
            handleAuthSync()
          } else if (event.data && event.data.type === 'BOOKING_UPDATED') {
            refreshRequests()
          }
        }
      }
    } catch {
      // BroadcastChannel ignore
    }

    return () => {
      window.removeEventListener('storage', handleStorageEvent)
      if (channel) channel.close()
    }
  }, [currentUser, refreshRequests, invalidatePendingRequests])

  // Logout on 401 session expiration events dispatched by api.js
  useEffect(() => {
    const handleSessionExpired = () => {
      clearLocalSessionState()
    }
    window.addEventListener('auditoria_session_expired', handleSessionExpired)
    return () => window.removeEventListener('auditoria_session_expired', handleSessionExpired)
  }, [clearLocalSessionState])

  // Initial mount load: public auditoriums directory
  useEffect(() => {
    refreshAuditoriums()
  }, [refreshAuditoriums])

  // Synchronize role-specific requests & staff directory whenever authenticated user changes
  useEffect(() => {
    if (currentUser) {
      refreshStaffData()
      refreshRequests(currentUser)
    }
  }, [currentUser, refreshStaffData, refreshRequests])

  // Periodic background polling every 6 seconds to keep all dashboards in real-time sync
  useEffect(() => {
    if (!currentUser) return
    const timer = setInterval(() => {
      if (!isAuthenticatingRef.current) {
        refreshRequests(currentUser)
      }
    }, 6000)
    return () => clearInterval(timer)
  }, [currentUser, refreshRequests])

  // Legacy role-switch helper disabled to prevent unauthenticated client-side login bypass
  const loginAs = async () => {
    throw new Error('Password authentication is required to sign in.')
  }

  // Direct login with explicit username/email and password from form
  const loginWithCredentials = async (identifier, password, role, extraStaffData = null) => {
    invalidatePendingRequests()
    isAuthenticatingRef.current = true
    try {
      const res = await api.auth.login(identifier, password, role, { autoStoreToken: false })
      if (res && res.user) {
        const isHodUser = String(res.user.role || '').toUpperCase() === 'HOD'
        const deptLabel = formatDepartmentLabel(res.user.department)
        const deptCode = getDepartmentByName(res.user.department)?.code || res.user.department || 'D'
        const displayName = isHodUser ? deptLabel : res.user.full_name
        const userObj = {
          id: `user_${res.user.id}`,
          dbId: res.user.id,
          name: displayName,
          email: res.user.email,
          role: res.user.role,
          roleTitle:
            res.user.role === 'SUPER_HEAD'
              ? 'Super Head Administrator'
              : res.user.role === 'DEAN'
              ? 'Dean (Academic Affairs)'
              : res.user.role === 'PRINCIPAL'
              ? 'Principal & Executive Head'
              : res.user.role === 'ADMIN'
              ? 'Auditorium & Estate Officer'
              : deptLabel,
          department: res.user.department || 'Campus Department',
          phone: res.user.phone_number || '',
          bookingStaffName: extraStaffData?.bookingStaffName || extraStaffData?.staffName || res.user.booking_staff_name || '',
          bookingStaffPhone: extraStaffData?.bookingStaffPhone || extraStaffData?.staffPhone || res.user.booking_staff_phone || '',
          avatarLetter: isHodUser
            ? String(deptCode).charAt(0).toUpperCase()
            : (res.user.full_name ? res.user.full_name.charAt(0) : 'U'),
          designation:
            res.user.role === 'SUPER_HEAD'
              ? 'Super Head Governance'
              : res.user.role === 'HOD'
              ? deptLabel
              : res.user.role === 'DEAN'
              ? 'Dean - Academic Affairs'
              : res.user.role === 'PRINCIPAL'
              ? 'Principal'
              : 'Auditorium In-Charge',
          employeeId: `EMP-${res.user.role}-${res.user.id}`,
          office: res.user.department || 'Campus Block',
        }

        // Cancel any lingering polls, detach any prior user's push binding on this browser, and commit token + user atomically
        const previousToken = getAuthToken()
        if (previousToken && previousToken !== res.token) {
          detachPushSubscriptionFromServerOnly(previousToken)
        }
        invalidatePendingRequests()
        setAuthToken(res.token)
        localStorage.setItem(STORAGE_KEYS.CURRENT_USER, JSON.stringify(userObj))
        if (res.user.role === 'SUPER_HEAD') {
          localStorage.setItem(STORAGE_KEYS.SUPER_HEAD_SESSION, JSON.stringify({
            username: identifier,
            role: 'SUPER_HEAD',
            name: res.user.full_name,
            email: res.user.email,
            token: res.token,
            loggedInAt: new Date().toISOString(),
          }))
        } else {
          localStorage.removeItem(STORAGE_KEYS.SUPER_HEAD_SESSION)
        }
        setRequests([])
        isAuthenticatingRef.current = false
        setCurrentUser(userObj)
        broadcastAuthEvent({ type: 'LOGIN', user: userObj })
        return userObj
      }
      return null
    } finally {
      isAuthenticatingRef.current = false
    }
  }

  // Logout and clear all shared browser storage across tabs
  const logout = useCallback(() => {
    clearLocalSessionState()
  }, [clearLocalSessionState])

  // Create a new event booking request (persisted in PostgreSQL db)
  const createRequest = async (data) => {
    const hall = HALLS.find((h) => h.id === data.auditoriumId)
    const targetDept = data.department || currentUser.department || DEPARTMENTS[0].name
    const targetHod = data.hodName || (currentUser.role === 'HOD' && currentUser.department === targetDept ? currentUser.name : getHodForDepartment(targetDept))
    const deptInfo = getDepartmentByName(targetDept)
    const requesterEmail = data.requesterEmail || (currentUser.role === 'HOD' && currentUser.department === targetDept ? currentUser.email : (deptInfo?.email || 'hod@college.edu'))

    const audName = hall ? hall.name : data.auditoriumName || 'SRL Auditorium'
    const periodSlot = data.period || 'FN'

    const to24h = (tStr, fallback) => {
      if (!tStr) return fallback
      const s = String(tStr).trim()
      const ampm = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)$/i)
      if (ampm) {
        let h = parseInt(ampm[1], 10)
        const m = ampm[2]
        const sec = ampm[3] || '00'
        const ap = ampm[4].toUpperCase()
        if (ap === 'PM' && h < 12) h += 12
        if (ap === 'AM' && h === 12) h = 0
        return `${String(h).padStart(2, '0')}:${m}:${sec}`
      }
      if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(s)) {
        const p = s.split(':')
        return `${p[0].padStart(2, '0')}:${p[1]}:${p[2] || '00'}`
      }
      return fallback
    }

    const startTime24 = to24h(data.startTime, (periodSlot === 'FN' || periodSlot === 'FULL_DAY') ? '09:00:00' : '14:00:00')
    const endTime24 = to24h(data.endTime, periodSlot === 'FN' ? '13:00:00' : '17:30:00')

    // Match DB auditorium ID if available
    let resolvedDbAudId = data.dbAuditoriumId || null
    if (!resolvedDbAudId && auditoriumsList.length > 0) {
      const matched = auditoriumsList.find((a) => a.name.toLowerCase() === audName.toLowerCase())
      if (matched) resolvedDbAudId = matched.id
    }
    if (!resolvedDbAudId) {
      if (audName.toLowerCase().includes('srl')) resolvedDbAudId = 1
      else if (audName.toLowerCase().includes('civil')) resolvedDbAudId = 2
      else resolvedDbAudId = 3
    }

    await ensureAuthForUser(currentUser?.role === 'HOD' ? currentUser : DUMMY_USERS.hod_cse)

    const staffNameVal = data.booking_staff_name || data.staffName || data.bookingStaffName || data.staff_name || currentUser?.bookingStaffName || currentUser?.staffName || ''
    const staffPhoneVal = data.booking_staff_phone || data.staffPhone || data.bookingStaffPhone || data.staff_phone || currentUser?.bookingStaffPhone || currentUser?.staffPhone || ''

    if (!data.posterFile && (!data.posterUrl || String(data.posterUrl).trim().length === 0)) {
      throw new Error('Event poster is required. Please upload a poster before submitting.')
    }

    let payload
    if (data.posterFile instanceof File) {
      payload = new FormData()
      payload.append('auditorium_id', resolvedDbAudId)
      payload.append('auditorium_name', audName)
      payload.append('event_name', data.eventName || `${targetDept} Academic Event`)
      payload.append('event_purpose', data.purpose || 'Department Technical Event & Student Presentation')
      payload.append('department', targetDept)
      payload.append('event_date', data.date)
      payload.append('start_time', startTime24)
      payload.append('end_time', endTime24)
      payload.append('period_slot', periodSlot)
      payload.append('participant_count', Number(data.expectedParticipants) || 200)
      payload.append('booking_staff_name', staffNameVal)
      payload.append('booking_staff_phone', staffPhoneVal)
      if (data.additionalRequirements) {
        payload.append('additional_requirements', data.additionalRequirements)
      }
      payload.append('poster', data.posterFile)
    } else {
      payload = {
        auditorium_id: resolvedDbAudId,
        auditorium_name: audName,
        event_name: data.eventName || `${targetDept} Academic Event`,
        event_purpose: data.purpose || 'Department Technical Event & Student Presentation',
        event_description: data.purpose || '',
        department: targetDept,
        event_date: data.date,
        start_time: startTime24,
        end_time: endTime24,
        period_slot: periodSlot,
        participant_count: Number(data.expectedParticipants) || 200,
        booking_staff_name: staffNameVal,
        booking_staff_phone: staffPhoneVal,
        poster_url: data.posterUrl || null,
      }
    }

    const backendRes = await api.bookings.create(payload)
    if (backendRes && backendRes.booking) {
      const normalized = normalizeBackendBooking({
        ...backendRes.booking,
        auditorium_name: audName,
        hod_name: targetHod,
        hod_email: requesterEmail,
      })
      setRequests((prev) => [normalized, ...prev.filter((r) => r.id !== normalized.id)])
      await refreshRequests()
      broadcastAuthEvent({ type: 'BOOKING_UPDATED' })
      return normalized
    }
    throw new Error('Failed to create booking request.')
  }

  // Approval Step 1: Principal
  const approveByPrincipal = async (reqId, remarks = 'Sanctioned. Forwarded to Dean for approval.') => {
    const target = requests.find((r) => r.id === reqId || r.dbId === reqId || r.bookingRef === reqId)
    const dbTargetId = target?.dbId || target?.bookingRef || reqId

    const token = await ensureAuthForUser(currentUser)
    if (!token || currentUser?.role !== 'PRINCIPAL') {
      throw new Error('Principal session required. Please sign in again.')
    }
    const res = await api.principal.approve(dbTargetId, remarks)
    await refreshRequests(currentUser)
    broadcastAuthEvent({ type: 'BOOKING_UPDATED' })
    return res
  }

  // Approval Step 2: Dean
  const approveByDean = async (reqId, remarks = 'Approved & Recommended. Forwarded to Hall Admin for confirmation.') => {
    const target = requests.find((r) => r.id === reqId || r.dbId === reqId || r.bookingRef === reqId)
    const dbTargetId = target?.dbId || target?.bookingRef || reqId

    const token = await ensureAuthForUser(currentUser)
    if (!token || currentUser?.role !== 'DEAN') {
      throw new Error('Dean session required. Please sign in again.')
    }
    const res = await api.dean.approve(dbTargetId, remarks)
    await refreshRequests(currentUser)
    broadcastAuthEvent({ type: 'BOOKING_UPDATED' })
    return res
  }

  // Approval Step 3a: Hall Admin records internal operational arrangements check (-> ARRANGEMENTS_CHECKED)
  const recordAdminArrangementCheck = async (
    reqId,
    remarks = 'Operational arrangements verified internally by Hall Admin.'
  ) => {
    const target = requests.find((r) => r.id === reqId || r.dbId === reqId || r.bookingRef === reqId)
    const dbTargetId = target?.dbId || target?.bookingRef || reqId

    const isHallRole = currentUser?.role === 'ADMIN' || currentUser?.role === 'AUDITORIUM HEAD'
    const token = await ensureAuthForUser(currentUser)
    if (!token || !isHallRole) {
      throw new Error('Hall Admin session required. Please sign in again.')
    }
    const cleanRemarks = (remarks && remarks.trim()) ? remarks.trim() : 'Operational arrangements verified internally by Hall Admin.'
    const res = await api.admin.updateArrangements(dbTargetId, [], cleanRemarks)

    if (res && res.booking) {
      const normalized = normalizeBackendBooking(res.booking)
      setRequests((prev) => {
        const index = prev.findIndex((r) => r.dbId === normalized.dbId || r.id === normalized.id || r.bookingRef === normalized.bookingRef)
        if (index !== -1) {
          const copy = [...prev]
          copy[index] = normalized
          return copy
        }
        return [...prev, normalized]
      })
    }

    await refreshRequests(currentUser)
    broadcastAuthEvent({ type: 'BOOKING_UPDATED' })
    return res
  }

  // Approval Step 3: Hall Admin / Auditorium Head (Final Confirmation -> CONFIRMED)
  const approveByAuditoriumHead = async (
    reqId,
    remarks = 'Venue inspected, acoustics & facilities confirmed. Booking confirmed.',
    options = {}
  ) => {
    const target = requests.find((r) => r.id === reqId || r.dbId === reqId || r.bookingRef === reqId)
    const dbTargetId = target?.dbId || target?.bookingRef || reqId

    const isHallRole = currentUser?.role === 'ADMIN' || currentUser?.role === 'AUDITORIUM HEAD'
    const token = await ensureAuthForUser(currentUser)
    if (!token || !isHallRole) {
      throw new Error('Hall Admin session required. Please sign in again.')
    }
    const res = await api.admin.confirm(dbTargetId, remarks, options)

    if (res && res.booking) {
      const normalized = normalizeBackendBooking(res.booking)
      setRequests((prev) => {
        const index = prev.findIndex((r) => r.dbId === normalized.dbId || r.id === normalized.id || r.bookingRef === normalized.bookingRef)
        if (index !== -1) {
          const copy = [...prev]
          copy[index] = normalized
          return copy
        }
        return [...prev, normalized]
      })
    }

    await refreshRequests(currentUser)
    broadcastAuthEvent({ type: 'BOOKING_UPDATED' })

    if (target) {
      const controller = getControllerForAuditorium(target.auditoriumId || target.auditoriumName)
      const primaryTechName = options.technicians?.[0]?.name || options.allocated_worker_name || controller.name
      const primaryTechPhone = options.technicians?.[0]?.phone || options.allocated_worker_phone || controller.phone

      setLatestConfirmationAlert({
        bookingId: target.id,
        eventName: target.eventName,
        auditoriumName: target.auditoriumName,
        date: target.date,
        period: target.period,
        status: 'CONFIRMED',
        controllerName: primaryTechName,
        controllerPhone: primaryTechPhone,
        timestamp: new Date().toISOString(),
      })
    }
    return res
  }

  // Reject Request at any stage (Dean / Principal / Hall Admin)
  const rejectRequest = async (
    reqId,
    roleName,
    remarks
  ) => {
    const target = requests.find((r) => r.id === reqId || r.dbId === reqId || r.bookingRef === reqId)
    const dbTargetId = target?.dbId || target?.bookingRef || reqId
    const isDean = (roleName && roleName.toLowerCase().includes('dean')) || currentUser?.role === 'DEAN'
    const isPrincipal = (roleName && roleName.toLowerCase().includes('principal')) || currentUser?.role === 'PRINCIPAL'

    const cleanRemarks = (remarks && remarks.trim()) ? remarks.trim() : ''

    if ((isDean || isPrincipal) && !cleanRemarks) {
      throw new Error('Rejection reason is required.')
    }

    const token = await ensureAuthForUser(currentUser)
    if (!token) {
      throw new Error('Authentication required. Please sign in again.')
    }

    let res
    if (isDean) {
      if (currentUser?.role !== 'DEAN') throw new Error('Dean session required.')
      res = await api.dean.reject(dbTargetId, cleanRemarks)
      await refreshRequests(currentUser)
    } else if (isPrincipal) {
      if (currentUser?.role !== 'PRINCIPAL') throw new Error('Principal session required.')
      res = await api.principal.reject(dbTargetId, cleanRemarks)
      await refreshRequests(currentUser)
    } else {
      const isHallRole = currentUser?.role === 'ADMIN' || currentUser?.role === 'AUDITORIUM HEAD'
      if (!isHallRole) throw new Error('Hall Admin session required.')
      const adminRemarks = cleanRemarks || 'Request rejected due to schedule clash or administrative reasons.'
      res = await api.admin.cancel(dbTargetId, adminRemarks)
      await refreshRequests(currentUser)
    }
    broadcastAuthEvent({ type: 'BOOKING_UPDATED' })
    return res
  }

  // HOD Cancels own booking
  const cancelHodBooking = async (reqId, reason = 'Cancelled by HOD.') => {
    const target = requests.find((r) => r.id === reqId || r.dbId === reqId || r.bookingRef === reqId)
    const dbTargetId = target?.dbId || target?.bookingRef || reqId

    const token = await ensureAuthForUser(currentUser)
    if (!token) {
      throw new Error('Authentication required. Please sign in again.')
    }
    const res = await api.bookings.cancel(dbTargetId, reason)
    await refreshRequests(currentUser)
    broadcastAuthEvent({ type: 'BOOKING_UPDATED' })
    return res
  }

  // Refresh all state directly from live PostgreSQL database
  const refreshLiveData = async () => {
    await Promise.all([
      refreshAuditoriums(),
      refreshStaffData(),
      refreshRequests(currentUser),
    ])
  }

  // Reset / Refresh helper
  const resetToDefaults = async () => {
    await refreshLiveData()
  }

  const clearConfirmationAlert = () => {
    setLatestConfirmationAlert(null)
  }

  // Derive the complete set of locked/booked slot keys for the Availability Calendar
  const bookedSet = useMemo(() => {
    const set = new Set()
    requests.forEach((req) => {
      if (
        req.overallStatus === REQUEST_STATUS.CONFIRMED ||
        req.overallStatus === 'APPROVED_BOOKED' ||
        req.rawStatus === 'CONFIRMED'
      ) {
        set.add(`${req.auditoriumId}_${req.date}_${req.period}`)
      }
    })
    return set
  }, [requests])

  // Helper to find details of a booking on a given slot
  const getSlotBookingInfo = (auditoriumId, dateStr, periodId) => {
    return requests.find(
      (r) =>
        r.auditoriumId === auditoriumId &&
        r.date === dateStr &&
        r.period === periodId &&
        (r.overallStatus === REQUEST_STATUS.CONFIRMED || r.overallStatus === 'APPROVED_BOOKED' || r.rawStatus === 'CONFIRMED')
    )
  }

  const updateAccountProfile = useCallback(async ({ email, phone }) => {
    const res = await api.auth.updateProfile({ email, phone_number: phone })
    if (res?.token) {
      setAuthToken(res.token)
    }
    if (res?.user) {
      setCurrentUser((prev) => {
        if (!prev) return prev
        const isHodUser = String(res.user.role || prev.role || '').toUpperCase() === 'HOD'
        const deptLabel = formatDepartmentLabel(res.user.department || prev.department)
        const updated = {
          ...prev,
          email: res.user.email,
          phone: res.user.phone_number || '',
          name: isHodUser ? deptLabel : (res.user.full_name || prev.name),
        }
        try {
          localStorage.setItem(STORAGE_KEYS.CURRENT_USER, JSON.stringify(updated))
        } catch {
          // ignore storage quota errors
        }
        return updated
      })
      await refreshStaffData()
    }
    return res
  }, [refreshStaffData])

  const changeAccountPassword = useCallback(async ({ currentPassword, newPassword }) => {
    const res = await api.auth.changePassword({
      current_password: currentPassword,
      new_password: newPassword,
    })
    if (res?.token) {
      setAuthToken(res.token)
      try {
        const savedSh = localStorage.getItem(STORAGE_KEYS.SUPER_HEAD_SESSION)
        if (savedSh) {
          const parsed = JSON.parse(savedSh)
          localStorage.setItem(
            STORAGE_KEYS.SUPER_HEAD_SESSION,
            JSON.stringify({ ...parsed, token: res.token })
          )
        }
      } catch {
        // ignore storage error
      }
    }
    return res
  }, [])

  const value = {
    currentUser,
    loginAs,
    loginWithCredentials,
    updateAccountProfile,
    changeAccountPassword,
    requests,
    auditoriumsList,
    isBackendConnected,
    refreshAuditoriums,
    refreshRequests,
    refreshStaffData,
    refreshLiveData,
    latestConfirmationAlert,
    clearConfirmationAlert,
    createRequest,
    approveByDean,
    approveByPrincipal,
    recordAdminArrangementCheck,
    approveByAuditoriumHead,
    rejectRequest,
    cancelHodBooking,
    resetToDefaults,
    logout,
    bookedSet,
    getSlotBookingInfo,
    usersList: Object.values(DUMMY_USERS),
  }

  return <BookingContext.Provider value={value}>{children}</BookingContext.Provider>
}

export function useBooking() {
  const context = useContext(BookingContext)
  if (!context) {
    throw new Error('useBooking must be used within a BookingProvider')
  }
  return context
}
