import React from 'react'
import { cn } from '../../lib/utils'

export function TableContainer({ className = '', children }) {
  return (
    <div className={cn('w-full overflow-x-auto rounded-xl border border-[#E2E8F0] bg-white', className)}>
      {children}
    </div>
  )
}

export function Table({ className = '', children, ...props }) {
  return (
    <table className={cn('w-full border-collapse text-left text-sm', className)} {...props}>
      {children}
    </table>
  )
}

export function TableHeader({ className = '', children, ...props }) {
  return (
    <thead
      className={cn('bg-[#F7F9FB] border-b border-[#E2E8F0]', className)}
      {...props}
    >
      {children}
    </thead>
  )
}

export function TableBody({ className = '', children, ...props }) {
  return (
    <tbody className={cn('divide-y divide-[#EDF2F7]', className)} {...props}>
      {children}
    </tbody>
  )
}

export function TableRow({ className = '', children, ...props }) {
  return (
    <tr
      className={cn('transition-colors hover:bg-[#F8FAFC]', className)}
      {...props}
    >
      {children}
    </tr>
  )
}

export function TableHead({ className = '', children, ...props }) {
  return (
    <th
      className={cn(
        'px-4 py-3 text-[11px] font-bold uppercase tracking-wider text-[#475569] whitespace-nowrap',
        className
      )}
      {...props}
    >
      {children}
    </th>
  )
}

export function TableCell({ className = '', children, ...props }) {
  return (
    <td
      className={cn('px-4 py-3.5 text-[13px] text-[#0F172A] align-middle', className)}
      {...props}
    >
      {children}
    </td>
  )
}
