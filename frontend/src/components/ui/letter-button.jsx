import { useState } from 'react'
import { FileText } from 'lucide-react'
import api from '../../services/api'
import { cn } from '../../lib/utils'

export const LETTER_HELP =
  'The permission letter signed by the Principal, uploaded by the department when it requested the hall.'

/**
 * Opens the signed permission letter attached to a booking (private file, fetched with the session token).
 * variant: 'link' (inline text link) or 'button' (outlined small button).
 */
export function LetterButton({ request, variant = 'link', className = '', stopPropagation = false }) {
  const [error, setError] = useState('')
  const [opening, setOpening] = useState(false)

  if (!request?.hasLetter) {
    return <span className={cn('text-xs text-[#94A3B8]', className)} title="No letter was attached to this booking">No letter</span>
  }

  const open = async (e) => {
    if (stopPropagation) e.stopPropagation()
    setError('')
    setOpening(true)
    try {
      await api.bookings.openLetter(request.dbId)
    } catch (err) {
      setError(err.message || 'Unable to open the letter.')
    } finally {
      setOpening(false)
    }
  }

  const label = error ? 'Unavailable' : opening ? 'Opening…' : 'Signed letter'
  const title = error || `${LETTER_HELP}${request.letterFilename ? ` File: ${request.letterFilename}` : ''}`

  if (variant === 'button') {
    return (
      <button
        type="button"
        onClick={open}
        title={title}
        className={cn(
          'inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg border border-[#DCE3EC] bg-white text-xs font-semibold text-[#234060] hover:bg-[#EEF3F8] transition-colors whitespace-nowrap',
          className
        )}
      >
        <FileText className="w-3.5 h-3.5" />
        <span>{label}</span>
      </button>
    )
  }

  return (
    <button
      type="button"
      onClick={open}
      title={title}
      className={cn('inline-flex items-center gap-1 text-xs font-semibold text-[#234060] hover:underline whitespace-nowrap', className)}
    >
      <FileText className="w-3.5 h-3.5" />
      <span>{label}</span>
    </button>
  )
}
