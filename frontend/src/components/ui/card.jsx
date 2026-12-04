import React from 'react'
import { cn } from '../../lib/utils'

export function Card({ className = '', interactive = false, children, ...props }) {
  return (
    <div
      className={cn(
        interactive ? 'wm-card-interactive' : 'wm-card',
        className
      )}
      {...props}
    >
      {children}
    </div>
  )
}

export function CardHeader({ className = '', children, ...props }) {
  return (
    <div
      className={cn('px-5 py-4 border-b border-[#EDF2F7] flex items-start justify-between gap-4', className)}
      {...props}
    >
      {children}
    </div>
  )
}

export function CardTitle({ className = '', children, ...props }) {
  return (
    <h3
      className={cn('text-base font-bold text-[#0F172A] tracking-tight leading-snug', className)}
      {...props}
    >
      {children}
    </h3>
  )
}

export function CardDescription({ className = '', children, ...props }) {
  return (
    <p
      className={cn('text-xs text-[#475569] mt-0.5 leading-relaxed', className)}
      {...props}
    >
      {children}
    </p>
  )
}

export function CardContent({ className = '', children, ...props }) {
  return (
    <div className={cn('p-5', className)} {...props}>
      {children}
    </div>
  )
}

export function CardFooter({ className = '', children, ...props }) {
  return (
    <div
      className={cn('px-5 py-3.5 border-t border-[#EDF2F7] bg-[#F8FAFC] rounded-b-[inherit] flex items-center justify-between gap-3', className)}
      {...props}
    >
      {children}
    </div>
  )
}
