import React from 'react'
import { cn } from '../../lib/utils'
import { REQUEST_STATUS } from '../../data/mockData'

const BADGE_VARIANTS = {
  neutral: 'bg-[#F1F5F9] text-[#1E293B] border-[#DCE3EC]',
  brand: 'bg-[#EEF3F8] text-[#234060] border-[#234060]/15',
  amber: 'bg-amber-50 text-amber-800 border-amber-200',
  sky: 'bg-sky-50 text-sky-800 border-sky-200',
  emerald: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  red: 'bg-red-50 text-red-700 border-red-200',
  slate: 'bg-slate-100 text-slate-700 border-slate-200',
}

export function Badge({ variant = 'neutral', className = '', dot = false, dotColor = '', children, ...props }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap',
        BADGE_VARIANTS[variant] || BADGE_VARIANTS.neutral,
        className
      )}
      {...props}
    >
      {dot && <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', dotColor || 'bg-current')} />}
      {children}
    </span>
  )
}

const STATUS_META = {
  [REQUEST_STATUS.PENDING_DEAN]: {
    label: 'Pending Dean',
    variant: 'amber',
    dot: 'bg-amber-500',
  },
  [REQUEST_STATUS.PENDING_PRINCIPAL]: {
    label: 'Pending Principal',
    variant: 'sky',
    dot: 'bg-sky-500',
  },
  [REQUEST_STATUS.APPROVED]: {
    label: 'Dean Approved',
    variant: 'brand',
    dot: 'bg-[#234060]',
  },
  [REQUEST_STATUS.CONFIRMED]: {
    label: 'Confirmed & Booked',
    variant: 'emerald',
    dot: 'bg-emerald-600',
  },
  [REQUEST_STATUS.REJECTED]: {
    label: 'Rejected',
    variant: 'red',
    dot: 'bg-red-500',
  },
  [REQUEST_STATUS.COMPLETED]: {
    label: 'Completed',
    variant: 'slate',
    dot: 'bg-slate-500',
  },
  CANCELLED: {
    label: 'Cancelled',
    variant: 'slate',
    dot: 'bg-slate-400',
  },
}

export function StatusBadge({ status, labelOverride, className = '' }) {
  const meta = STATUS_META[status] || {
    label: status || 'Unknown',
    variant: 'neutral',
    dot: 'bg-slate-400',
  }
  return (
    <Badge variant={meta.variant} dot dotColor={meta.dot} className={className}>
      {labelOverride || meta.label}
    </Badge>
  )
}
