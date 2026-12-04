import React from 'react'
import { cn } from '../../lib/utils'

/**
 * Watermelon UI inspired segmented control (`fluid-tabs` / `notification-1` aesthetic)
 */
export function SegmentedTabs({
  items = [],
  value,
  onChange,
  className = '',
  size = 'md',
}) {
  return (
    <div
      role="tablist"
      className={cn(
        'inline-flex flex-wrap sm:flex-nowrap items-center gap-1 p-1 rounded-xl bg-[#F1F5F9] border border-[#E2E8F0] max-w-full overflow-x-auto',
        className
      )}
    >
      {items.map((item) => {
        const Icon = item.icon
        const isActive = value === item.value
        return (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(item.value)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg font-semibold whitespace-nowrap transition-all duration-150',
              size === 'sm' ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-xs sm:text-[13px]',
              isActive
                ? 'bg-[#234060] text-white shadow-xs'
                : 'text-[#475569] hover:text-[#0F172A] hover:bg-white/80'
            )}
          >
            {Icon && <Icon className={cn('w-3.5 h-3.5 shrink-0', isActive ? 'text-white' : 'text-[#475569]')} />}
            <span>{item.label}</span>
            {typeof item.count === 'number' && (
              <span
                className={cn(
                  'inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold tabular-nums',
                  isActive
                    ? 'bg-white/20 text-white'
                    : item.highlight
                    ? 'bg-[#234060] text-white'
                    : 'bg-white text-[#1E293B] border border-[#E2E8F0]'
                )}
              >
                {item.count}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
