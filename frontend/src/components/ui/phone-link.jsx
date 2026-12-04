import { Phone } from 'lucide-react'
import { toTelHref } from '../../utils/bookingFormatters'

/**
 * Clickable `tel:` link for phone numbers so mobile/desktop users can tap to call directly.
 */
export function PhoneLink({
  phone,
  variant = 'inline',
  showIcon = true,
  className = '',
  iconClassName = 'w-3 h-3 shrink-0',
}) {
  if (!phone) return null
  const href = toTelHref(phone)
  const variantClass =
    variant === 'pill'
      ? 'inline-flex items-center gap-1.5 font-mono tabular-nums font-semibold text-[#234060] bg-[#EEF3F8] hover:bg-[#E2EAF3] active:bg-[#D5E1EE] px-2 py-0.5 rounded-md border border-[#DCE3EC] transition-colors whitespace-nowrap'
      : 'inline-flex items-center gap-1.5 font-mono tabular-nums font-medium text-[#234060] hover:text-[#1A314A] hover:underline transition-colors whitespace-nowrap'

  if (!href) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 font-mono tabular-nums text-[#475569] ${className}`.trim()}
      >
        {showIcon && <Phone className={iconClassName} />}
        <span>{phone}</span>
      </span>
    )
  }

  return (
    <a
      href={href}
      onClick={(e) => e.stopPropagation()}
      title={`Call ${phone}`}
      aria-label={`Call ${phone}`}
      className={`${variantClass} ${className}`.trim()}
    >
      {showIcon && <Phone className={iconClassName} />}
      <span>{phone}</span>
    </a>
  )
}
