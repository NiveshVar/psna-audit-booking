import React from 'react'
import { cn } from '../../lib/utils'

const VARIANT_CLASSES = {
  primary:
    'bg-[#234060] text-white border border-[#234060] shadow-xs hover:bg-[#182D44] hover:border-[#182D44] focus-visible:ring-[#234060]/25',
  secondary:
    'bg-[#F1F5F9] text-[#1E293B] border border-[#DCE3EC] hover:bg-[#E2E8F0] focus-visible:ring-[#234060]/20',
  outline:
    'bg-white text-[#1E293B] border border-[#E2E8F0] shadow-2xs hover:bg-[#F7F9FB] hover:border-[#CBD5E1] focus-visible:ring-[#234060]/20',
  subtle:
    'bg-[#EEF3F8] text-[#234060] border border-[#234060]/15 hover:bg-[#E2EAF3] focus-visible:ring-[#234060]/20',
  ghost:
    'bg-transparent text-[#475569] border border-transparent hover:bg-[#F1F5F9] hover:text-[#0F172A] focus-visible:ring-[#234060]/20',
  destructive:
    'bg-red-600 text-white border border-red-600 shadow-xs hover:bg-red-700 hover:border-red-700 focus-visible:ring-red-600/25',
  'destructive-outline':
    'bg-white text-red-700 border border-red-200 hover:bg-red-50 hover:border-red-300 focus-visible:ring-red-500/20',
}

const SIZE_CLASSES = {
  xs: 'h-7 px-2.5 text-xs rounded-lg gap-1.5',
  sm: 'h-8 px-3 text-xs rounded-lg gap-1.5',
  md: 'h-9.5 px-4 text-[13px] rounded-xl gap-2',
  lg: 'h-11 px-5 text-sm rounded-xl gap-2',
  icon: 'h-9 w-9 p-0 rounded-lg justify-center',
}

export function buttonVariantClass(variant = 'primary', size = 'md', className = '') {
  return cn(
    'inline-flex items-center justify-center font-semibold tracking-tight transition-all duration-150 select-none',
    'focus-visible:outline-none focus-visible:ring-2 active:scale-[0.99]',
    'disabled:opacity-50 disabled:pointer-events-none',
    VARIANT_CLASSES[variant] || VARIANT_CLASSES.primary,
    SIZE_CLASSES[size] || SIZE_CLASSES.md,
    className
  )
}

export const Button = React.forwardRef(function Button(
  { variant = 'primary', size = 'md', type = 'button', className = '', children, ...props },
  ref
) {
  return (
    <button
      ref={ref}
      type={type}
      className={buttonVariantClass(variant, size, className)}
      {...props}
    >
      {children}
    </button>
  )
})
