import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, BellOff, BellRing, Check, CheckCheck, Clock, ExternalLink, Headphones, X } from 'lucide-react'
import { useNotifications } from '../context/NotificationContext'
import { Badge } from './ui/badge'
import { PhoneLink } from './ui/phone-link'

function formatRelativeTime(iso) {
  if (!iso) return ''
  const date = new Date(iso)
  if (isNaN(date.getTime())) return ''
  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000))
  if (diffSec < 60) return 'Just now'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  const diffDays = Math.floor(diffHr / 24)
  if (diffDays < 7) return `${diffDays}d ago`
  return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })
}

export default function NotificationBell() {
  const navigate = useNavigate()
  const {
    notifications,
    unreadCount,
    pushSupported,
    pushConfigured,
    pushPermission,
    isPushSubscribed,
    isPushBusy,
    refreshNotifications,
    refreshPushState,
    markAsRead,
    markAllAsRead,
    enablePush,
    disablePush,
  } = useNotifications()

  const [open, setOpen] = useState(false)
  const [pushNotice, setPushNotice] = useState(null)
  const containerRef = useRef(null)

  useEffect(() => {
    if (!open) return
    refreshNotifications()
    if (typeof refreshPushState === 'function') {
      refreshPushState()
    }
  }, [open, refreshNotifications, refreshPushState])

  useEffect(() => {
    if (!open) return
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    const handleEsc = (e) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('keydown', handleEsc)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('keydown', handleEsc)
    }
  }, [open])

  const handleOpenNotification = async (item) => {
    if (!item.is_read) {
      await markAsRead(item.id)
    }
    setOpen(false)
    if (item.action_url) {
      navigate(item.action_url)
    }
  }

  const handleTogglePush = async () => {
    setPushNotice(null)
    if (isPushSubscribed) {
      await disablePush()
      setPushNotice('Device push alerts turned off.')
    } else {
      const res = await enablePush()
      if (res.ok) {
        setPushNotice('Push alerts enabled for this browser.')
      } else if (res.error) {
        setPushNotice(res.error)
      }
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
        aria-expanded={open}
        title="Notifications"
        className="relative inline-flex items-center justify-center w-9 h-9 rounded-xl border border-[#E2E8F0] bg-white text-[#1E293B] hover:bg-[#F7F9FB] hover:border-[#234060]/35 transition-colors cursor-pointer shrink-0"
      >
        <Bell className="w-4 h-4 text-[#234060]" />
        {unreadCount > 0 && (
          <span
            data-testid="notification-unread-badge"
            className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold leading-none flex items-center justify-center shadow-xs tabular-nums"
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notification Centre"
          className="fixed left-3 right-3 top-[68px] sm:absolute sm:left-auto sm:right-0 sm:top-11 sm:w-[390px] z-50 rounded-2xl bg-white border border-[#DCE3EC] shadow-xl overflow-hidden text-left"
        >
          {/* Header */}
          <div className="px-4 py-3 bg-[#F7F9FB] border-b border-[#E2E8F0] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-sm font-bold text-[#0F172A]">Notifications</span>
              {unreadCount > 0 && (
                <Badge variant="brand" className="tabular-nums text-[10px]">
                  {unreadCount} unread
                </Badge>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllAsRead}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#234060] hover:underline px-2 py-1 rounded-lg hover:bg-[#EEF3F8] cursor-pointer"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>Mark all read</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close notifications"
                className="p-1 rounded-lg text-[#64748B] hover:text-[#0F172A] hover:bg-[#E2E8F0]/60 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Web Push Control Bar (only when supported & VAPID configured) */}
          {pushSupported && pushConfigured && (
            <div className="px-4 py-2.5 bg-white border-b border-[#EDF2F7] flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                {isPushSubscribed ? (
                  <BellRing className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                ) : (
                  <BellOff className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                )}
                <span className="text-[#475569] truncate">
                  {pushPermission === 'denied'
                    ? 'Browser push blocked in site settings'
                    : isPushSubscribed
                    ? 'Background push alerts active'
                    : 'Enable browser background alerts'}
                </span>
              </div>
              {pushPermission !== 'denied' && (
                <button
                  type="button"
                  disabled={isPushBusy}
                  onClick={handleTogglePush}
                  className={`shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                    isPushSubscribed
                      ? 'bg-[#F7F9FB] text-[#475569] border-[#E2E8F0] hover:bg-slate-100'
                      : 'bg-[#234060] text-white border-[#234060] hover:bg-[#182D44]'
                  }`}
                >
                  {isPushBusy ? '...' : isPushSubscribed ? 'Disable' : 'Enable'}
                </button>
              )}
            </div>
          )}

          {pushNotice && (
            <div className="px-4 py-1.5 bg-[#EEF3F8] border-b border-[#DCE3EC] text-[11px] font-medium text-[#234060]">
              {pushNotice}
            </div>
          )}

          {/* List */}
          <div className="max-h-[380px] overflow-y-auto divide-y divide-[#EDF2F7]">
            {notifications.length === 0 ? (
              <div className="py-10 px-6 text-center space-y-1.5">
                <Bell className="w-7 h-7 text-[#94A3B8] mx-auto" />
                <p className="text-xs font-semibold text-[#0F172A]">No notifications yet</p>
                <p className="text-[11px] text-[#64748B]">
                  Booking submissions, approvals, and operational updates for your account will appear here.
                </p>
              </div>
            ) : (
              notifications.map((item) => {
                const isUnread = !item.is_read
                return (
                  <div
                    key={item.id}
                    className={`p-3.5 transition-colors flex items-start gap-2.5 ${
                      isUnread ? 'bg-[#EEF3F8]/65 hover:bg-[#EEF3F8]' : 'bg-white hover:bg-[#F7F9FB]'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${
                        isUnread ? 'bg-[#234060]' : 'bg-transparent'
                      }`}
                    />

                    <button
                      type="button"
                      onClick={() => handleOpenNotification(item)}
                      className="flex-1 min-w-0 text-left cursor-pointer group"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#0F172A] group-hover:text-[#234060] truncate">
                          {item.title}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[10px] text-[#64748B] tabular-nums shrink-0">
                          <Clock className="w-2.5 h-2.5" />
                          {formatRelativeTime(item.created_at)}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#475569] mt-0.5 leading-relaxed line-clamp-4">
                        {item.message}
                      </p>
                      {Array.isArray(item.metadata?.technicians) && item.metadata.technicians.length > 0 && (
                        <div
                          className="mt-1.5 flex flex-wrap items-center gap-1.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {item.metadata.technicians.map((tech, idx) => (
                            <span
                              key={idx}
                              className="inline-flex items-center gap-1.5 bg-white border border-[#E2E8F0] rounded-lg px-2 py-0.5 text-[10px] text-[#0F172A]"
                            >
                              <Headphones className="w-3 h-3 text-[#234060] shrink-0" />
                              <span className="font-semibold">{tech.name || 'Technician'}</span>
                              {tech.phone && (
                                <PhoneLink
                                  phone={tech.phone}
                                  variant="inline"
                                  className="text-[10px]"
                                  iconClassName="w-2.5 h-2.5 shrink-0"
                                />
                              )}
                            </span>
                          ))}
                        </div>
                      )}
                      <div className="mt-1.5 flex items-center gap-2 text-[10px] font-semibold text-[#234060]">
                        {item.booking_ref && (
                          <span className="font-mono px-1.5 py-0.5 rounded bg-white border border-[#E2E8F0]">
                            {item.booking_ref}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-0.5 opacity-80 group-hover:opacity-100">
                          <span>Open record</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </span>
                      </div>
                    </button>

                    {isUnread && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          markAsRead(item.id)
                        }}
                        title="Mark as read"
                        aria-label="Mark notification as read"
                        className="p-1.5 rounded-lg text-[#234060] hover:bg-white border border-transparent hover:border-[#E2E8F0] cursor-pointer shrink-0"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )
              })
            )}
          </div>
        </div>
      )}
    </div>
  )
}
