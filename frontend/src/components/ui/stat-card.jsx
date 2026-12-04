import React from 'react'
import { cn } from '../../lib/utils'

/**
 * Watermelon UI KPI Metric Card patterned after `tallie-dashboard` & `library-dashboard`.
 * Uses uniform mild slate-navy / clean porcelain styling for administrative restraint.
 */
export function MetricCard({
  label,
  value,
  helper,
  icon: Icon,
  accent = false,
  badge,
  onClick,
  className = '',
}) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cn(
        'text-left w-full rounded-2xl border p-4 sm:p-5 transition-all duration-200',
        accent
          ? 'bg-[#234060] border-[#234060] text-white shadow-sm'
          : 'bg-white border-[#E2E8F0] text-[#0F172A] shadow-2xs',
        onClick &&
          (accent
            ? 'hover:bg-[#182D44] cursor-pointer'
            : 'hover:border-[#234060]/35 hover:shadow-sm cursor-pointer'),
        className
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <span
          className={cn(
            'text-[11px] font-bold uppercase tracking-wider',
            accent ? 'text-slate-200' : 'text-[#475569]'
          )}
        >
          {label}
        </span>
        {Icon && (
          <span
            className={cn(
              'w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border',
              accent
                ? 'bg-white/15 border-white/20 text-white'
                : 'bg-[#EEF3F8] border-[#234060]/12 text-[#234060]'
            )}
          >
            <Icon className="w-4 h-4" />
          </span>
        )}
      </div>

      <div className="mt-3 flex items-baseline justify-between gap-2">
        <span
          className={cn(
            'text-2xl sm:text-[28px] font-bold tracking-tight tabular-nums leading-none',
            accent ? 'text-white' : 'text-[#0F172A]'
          )}
        >
          {value}
        </span>
        {badge && <div>{badge}</div>}
      </div>

      {helper && (
        <p
          className={cn(
            'mt-2 text-xs leading-snug truncate',
            accent ? 'text-slate-200/85' : 'text-[#475569]'
          )}
        >
          {helper}
        </p>
      )}
    </Tag>
  )
}
