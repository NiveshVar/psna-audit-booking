import React, { useEffect } from 'react'
import { X } from 'lucide-react'
import { cn } from '../../lib/utils'

/**
 * Centered accessible Dialog Modal matching mild slate-navy Watermelon surface tokens.
 */
export function DialogModal({
  open,
  onClose,
  title,
  subtitle,
  icon: Icon,
  maxWidth = 'max-w-lg',
  footer,
  children,
}) {
  useEffect(() => {
    if (!open) return undefined
    const handleKey = (e) => {
      if (e.key === 'Escape' && onClose) onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/45 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget && onClose) onClose()
      }}
    >
      <div
        className={cn(
          'wm-scale-in w-full bg-white rounded-2xl border border-[#E2E8F0] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]',
          maxWidth
        )}
      >
        {(title || onClose) && (
          <div className="px-6 py-4 border-b border-[#EDF2F7] flex items-center justify-between gap-4 shrink-0 bg-[#F8FAFC]">
            <div className="flex items-center gap-3 min-w-0">
              {Icon && (
                <div className="w-9 h-9 rounded-xl bg-[#EEF3F8] text-[#234060] flex items-center justify-center shrink-0 border border-[#234060]/15">
                  <Icon className="w-4.5 h-4.5" />
                </div>
              )}
              <div className="min-w-0">
                {title && (
                  <h3 className="text-base font-bold text-[#0F172A] tracking-tight truncate">
                    {title}
                  </h3>
                )}
                {subtitle && (
                  <p className="text-xs text-[#475569] mt-0.5 truncate">{subtitle}</p>
                )}
              </div>
            </div>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close dialog"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        <div className="overflow-y-auto p-6 flex-1">{children}</div>

        {footer && (
          <div className="px-6 py-4 border-t border-[#EDF2F7] bg-[#F8FAFC] flex flex-wrap items-center justify-end gap-2.5 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}

/**
 * Right-side slide-over Sheet drawer patterned after Watermelon `tallie-dashboard`.
 */
export function Sheet({
  open,
  onClose,
  title,
  subtitle,
  badge,
  maxWidth = 'max-w-xl',
  footer,
  children,
}) {
  useEffect(() => {
    if (!open) return undefined
    const handleKey = (e) => {
      if (e.key === 'Escape' && onClose) onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/40 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget && onClose) onClose()
      }}
    >
      <div
        className={cn(
          'wm-sheet-in w-full h-full bg-white border-l border-[#E2E8F0] shadow-2xl flex flex-col',
          maxWidth
        )}
      >
        <div className="px-6 py-4 border-b border-[#EDF2F7] bg-[#F8FAFC] flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            {badge && <div className="mb-1.5">{badge}</div>}
            {title && (
              <h3 className="text-lg font-bold text-[#0F172A] tracking-tight leading-snug">
                {title}
              </h3>
            )}
            {subtitle && (
              <p className="text-xs text-[#475569] mt-0.5">{subtitle}</p>
            )}
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close drawer"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition-colors shrink-0"
            >
              <X className="w-4.5 h-4.5" />
            </button>
          )}
        </div>

        <div className="overflow-y-auto p-6 flex-1 space-y-5">{children}</div>

        {footer && (
          <div className="px-6 py-4 border-t border-[#EDF2F7] bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-3 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}
