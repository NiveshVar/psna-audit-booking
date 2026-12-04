import React from 'react'
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react'
import { cn } from '../../lib/utils'

/**
 * Notification / confirmation banner modeled on Watermelon `notification-1`.
 */
export function NotificationBanner({
  variant = 'success',
  title,
  message,
  action,
  onDismiss,
  className = '',
}) {
  const styles = {
    success: {
      wrap: 'bg-emerald-50/80 border-emerald-200 text-emerald-950',
      iconWrap: 'bg-emerald-100 text-emerald-700',
      Icon: CheckCircle2,
    },
    error: {
      wrap: 'bg-red-50/90 border-red-200 text-red-950',
      iconWrap: 'bg-red-100 text-red-700',
      Icon: AlertCircle,
    },
    info: {
      wrap: 'bg-[#EEF3F8] border-[#234060]/18 text-[#0F172A]',
      iconWrap: 'bg-white text-[#234060]',
      Icon: Info,
    },
  }

  const meta = styles[variant] || styles.info
  const Icon = meta.Icon

  return (
    <div
      role="status"
      className={cn(
        'wm-enter rounded-xl border px-4 py-3 flex items-start justify-between gap-3 shadow-2xs',
        meta.wrap,
        className
      )}
    >
      <div className="flex items-start gap-3 min-w-0">
        <div
          className={cn(
            'w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5',
            meta.iconWrap
          )}
        >
          <Icon className="w-4 h-4" />
        </div>
        <div className="text-xs sm:text-[13px] leading-relaxed min-w-0">
          {title && <div className="font-bold">{title}</div>}
          {message && <div className="opacity-90 break-words">{message}</div>}
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {action}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss notification"
            className="p-1 rounded-lg opacity-70 hover:opacity-100 hover:bg-black/5 transition-colors shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  )
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className = '',
}) {
  return (
    <div
      className={cn(
        'rounded-2xl border border-dashed border-[#CBD5E1] bg-white px-6 py-12 text-center flex flex-col items-center justify-center',
        className
      )}
    >
      {Icon && (
        <div className="w-12 h-12 rounded-2xl bg-[#F1F5F9] border border-[#E2E8F0] text-[#475569] flex items-center justify-center mb-3.5">
          <Icon className="w-5.5 h-5.5" />
        </div>
      )}
      <h3 className="text-base font-bold text-[#0F172A]">{title}</h3>
      {description && (
        <p className="text-xs sm:text-sm text-[#475569] max-w-md mt-1 leading-relaxed">
          {description}
        </p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}
