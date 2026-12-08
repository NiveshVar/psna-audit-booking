import { REQUEST_STATUS } from '../data/mockData.js'

/**
 * Resolve human-readable slot window and label for FN, AN, FULL_DAY, or custom times.
 */
export function getSlotTimes(period, startTime = null, endTime = null) {
  const p = String(period || '').toUpperCase().trim()

  let name = period || 'Session'
  let code = period || 'Slot'
  let defaultStart = '09:00 AM'
  let defaultEnd = '01:00 PM'

  if (p === 'FN' || p.includes('FORENOON')) {
    name = 'Forenoon'
    code = 'FN'
    defaultStart = '09:00 AM'
    defaultEnd = '01:00 PM'
  } else if (p === 'AN' || p.includes('AFTERNOON')) {
    name = 'Afternoon'
    code = 'AN'
    defaultStart = '02:00 PM'
    defaultEnd = '05:30 PM'
  } else if (p === 'FULL_DAY' || p === 'FD' || p.includes('FULL')) {
    name = 'Full Day'
    code = 'Full Day'
    defaultStart = '09:00 AM'
    defaultEnd = '05:30 PM'
  }

  if (startTime && endTime) {
    const startFormatted = formatTime12h(startTime)
    const endFormatted = formatTime12h(endTime)
    const isStandardWindow =
      (code === 'FN' && startFormatted === '09:00 AM' && endFormatted === '01:00 PM') ||
      (code === 'AN' && startFormatted === '02:00 PM' && endFormatted === '05:30 PM') ||
      (code === 'Full Day' && startFormatted === '09:00 AM' && endFormatted === '05:30 PM')

    return {
      start: startFormatted,
      end: endFormatted,
      name: isStandardWindow ? name : 'Custom Hours',
      code: isStandardWindow ? code : 'Custom',
    }
  }

  return { start: defaultStart, end: defaultEnd, name, code }
}

/**
 * Convert 24-hour DB time string ("09:00:00" or "14:30") to "09:00 AM" format.
 */
export function formatTime12h(timeStr) {
  if (!timeStr) return ''
  const s = String(timeStr).trim()
  if (/AM|PM/i.test(s)) return s
  const match = s.match(/^(\d{1,2}):(\d{2})/)
  if (!match) return s
  let hours = parseInt(match[1], 10)
  const minutes = match[2]
  const ampm = hours >= 12 ? 'PM' : 'AM'
  hours = hours % 12 || 12
  return `${String(hours).padStart(2, '0')}:${minutes} ${ampm}`
}

/**
 * Format YYYY-MM-DD date string to clean institutional display format.
 */
export function formatDisplayDate(dateStr) {
  if (!dateStr) return 'N/A'
  try {
    const clean = String(dateStr).slice(0, 10)
    const [y, m, d] = clean.split('-')
    if (!y || !m || !d) return dateStr
    const dateObj = new Date(parseInt(y, 10), parseInt(m, 10) - 1, parseInt(d, 10))
    return dateObj.toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    })
  } catch {
    return dateStr
  }
}

/**
 * Format ISO timestamp to compact DD/MM/YYYY · HH:MM AM/PM for timeline details.
 */
export function formatTimelineDate(dateVal) {
  if (!dateVal) return null
  try {
    const d = new Date(dateVal)
    if (isNaN(d.getTime())) return null
    const day = String(d.getDate()).padStart(2, '0')
    const month = String(d.getMonth() + 1).padStart(2, '0')
    const year = d.getFullYear()
    let hours = d.getHours()
    const minutes = String(d.getMinutes()).padStart(2, '0')
    const ampm = hours >= 12 ? 'PM' : 'AM'
    hours = hours % 12 || 12
    const strHours = String(hours).padStart(2, '0')
    return `${day}/${month}/${year} · ${strHours}:${minutes} ${ampm}`
  } catch {
    return null
  }
}

/**
 * Unified booking status label & StatusBadge key mapper across all dashboards.
 */
export function getUnifiedStatusMeta(rawOrOverallStatus) {
  const s = String(rawOrOverallStatus || '').toUpperCase().trim()

  if (s === 'CONFIRMED' || s === 'APPROVED_BOOKED') {
    return { statusKey: REQUEST_STATUS.CONFIRMED, label: 'Confirmed' }
  }
  if (
    s === 'APPROVED_BY_DEAN' ||
    s === 'PENDING_ADMIN' ||
    s === 'ADMIN_CHECKING' ||
    s === 'ARRANGEMENTS_CHECKED' ||
    s === 'APPROVED'
  ) {
    return { statusKey: REQUEST_STATUS.APPROVED, label: 'Dean Approved' }
  }
  if (s === 'APPROVED_BY_PRINCIPAL' || s === 'PENDING_DEAN' || s === 'PENDING_PRINCIPAL') {
    return { statusKey: REQUEST_STATUS.PENDING_DEAN, label: 'Awaiting Dean' }
  }
  if (s === 'CANCELLED' || s.includes('CANCEL')) {
    return { statusKey: 'CANCELLED', label: 'Cancelled' }
  }
  if (s === 'REJECTED_BY_PRINCIPAL') {
    return { statusKey: REQUEST_STATUS.REJECTED, label: 'Rejected by Principal' }
  }
  if (s === 'REJECTED_BY_DEAN') {
    return { statusKey: REQUEST_STATUS.REJECTED, label: 'Rejected by Dean' }
  }
  if (s === 'REJECTED' || s.includes('REJECT')) {
    return { statusKey: REQUEST_STATUS.REJECTED, label: 'Rejected' }
  }

  return { statusKey: REQUEST_STATUS.PENDING_DEAN, label: 'Awaiting Dean' }
}

/**
 * Match a normalized booking against a hall object (supports both slug IDs and numeric DB IDs).
 */
export function bookingMatchesHall(booking, hall) {
  if (!booking || !hall) return false
  if (booking.auditoriumId && hall.id && String(booking.auditoriumId) === String(hall.id)) {
    return true
  }
  if (
    booking.dbAuditoriumId &&
    (String(booking.dbAuditoriumId) === String(hall.id) ||
      (hall.dbId && String(booking.dbAuditoriumId) === String(hall.dbId)))
  ) {
    return true
  }
  if (booking.auditoriumName && hall.name) {
    return booking.auditoriumName.toLowerCase().trim() === hall.name.toLowerCase().trim()
  }
  return false
}

/**
 * Build a safe `tel:` URI from a phone number string for one-tap mobile calling.
 * Strips whitespace, hyphens, parentheses, and non-dialable characters while
 * preserving a leading `+` country prefix if present.
 */
export function toTelHref(phone) {
  if (!phone) return null
  const raw = String(phone).trim()
  const hasPlus = raw.startsWith('+')
  const digits = raw.replace(/\D/g, '')
  if (digits.length < 5) return null
  return `tel:${hasPlus ? '+' : ''}${digits}`
}
