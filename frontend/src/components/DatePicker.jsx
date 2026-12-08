import { useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  Calendar as CalendarIcon,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  X,
} from 'lucide-react'

const MONTH_NAMES_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
]

const MONTH_NAMES_FULL = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

/**
 * Normalizes any date input (string YYYY-MM-DD or Date object) to a midnight-aligned Date object.
 */
export function parseToDate(val) {
  if (!val) return null
  if (val instanceof Date) {
    if (isNaN(val.getTime())) return null
    const d = new Date(val)
    d.setHours(0, 0, 0, 0)
    return d
  }
  if (typeof val === 'string') {
    const parts = val.trim().split('-')
    if (parts.length === 3) {
      const [y, m, d] = parts.map(Number)
      if (!isNaN(y) && !isNaN(m) && !isNaN(d)) {
        return new Date(y, m - 1, d, 0, 0, 0, 0)
      }
    }
    const parsed = new Date(val)
    if (!isNaN(parsed.getTime())) {
      parsed.setHours(0, 0, 0, 0)
      return parsed
    }
  }
  return null
}

/**
 * Formats a Date object to YYYY-MM-DD string.
 */
export function toDateKey(date) {
  if (!date || isNaN(date.getTime())) return ''
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/**
 * Formats Date object for user display (e.g. MM / DD / YYYY as in reference design).
 */
export function formatDisplayDate(date) {
  if (!date) return ''
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  const y = date.getFullYear()
  return `${m} / ${d} / ${y}`
}

export function isSameDay(d1, d2) {
  if (!d1 || !d2) return false
  return (
    d1.getFullYear() === d2.getFullYear() &&
    d1.getMonth() === d2.getMonth() &&
    d1.getDate() === d2.getDate()
  )
}

/**
 * Horizontal Date-Card Selector Component
 * Displays dates as individual rounded cards arranged in a single horizontal row.
 * - Weekday on top (e.g. WED)
 * - Date number in center (no dots)
 * - Abbreviated month at bottom (e.g. OCT)
 * - Full-card background shades show reservation status:
 *   - Available: Very light green background with subtle green border
 *   - Pending: Very light amber background with subtle amber border
 *   - Fully booked: Very light red/pink background with subtle red border
 *   - Selected date: Solid dark forest-green background with white text
 *   - Disabled date: Light-grey background with muted text
 * - Status legend using rounded color swatches matching the card shades
 * - Previous/next date navigation buttons & clear "Today" button in forest-green theme
 * - Month/year header display and month navigation
 * - Horizontally scrollable without page overflow
 */
export function HorizontalDateSelector({
  selectedDate,
  onSelectDate,
  minDate,
  maxDate,
  disablePast = true,
  getSlotStatus,
  onJumpToToday,
  className = '',
}) {
  const today = useMemo(() => {
    const t = new Date()
    t.setHours(0, 0, 0, 0)
    return t
  }, [])

  const effectiveMinDate = useMemo(() => {
    if (minDate) return parseToDate(minDate)
    if (disablePast) return today
    return null
  }, [minDate, disablePast, today])

  const effectiveMaxDate = useMemo(() => {
    return maxDate ? parseToDate(maxDate) : null
  }, [maxDate])

  const parsedSelected = useMemo(() => parseToDate(selectedDate) || today, [selectedDate, today])

  const scrollContainerRef = useRef(null)
  const selectedCardRef = useRef(null)

  // Starting anchor for the 90-day horizontal date list
  const [rangeStart, setRangeStart] = useState(() => {
    const s = new Date(today)
    s.setDate(s.getDate() - 2)
    s.setHours(0, 0, 0, 0)
    return s
  })

  // Consecutive list of 90 dates for horizontal scrolling
  const dateCardsList = useMemo(() => {
    const list = []
    const totalDays = 90
    for (let i = 0; i < totalDays; i++) {
      const d = new Date(rangeStart)
      d.setDate(rangeStart.getDate() + i)
      d.setHours(0, 0, 0, 0)
      if (effectiveMaxDate && d > effectiveMaxDate) break
      list.push(d)
    }
    return list
  }, [rangeStart, effectiveMaxDate])

  // Scroll selected date card into view
  useEffect(() => {
    if (selectedCardRef.current) {
      selectedCardRef.current.scrollIntoView({
        behavior: 'smooth',
        inline: 'center',
        block: 'nearest',
      })
    }
  }, [parsedSelected])

  // Horizontal scroll buttons
  const handleScrollLeft = () => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollBy({ left: -320, behavior: 'smooth' })
    }
  }

  const handleScrollRight = () => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollBy({ left: 320, behavior: 'smooth' })
    }
  }

  // Month navigation: Jump to previous month or next month
  const handlePrevMonth = () => {
    const prev = new Date(parsedSelected)
    prev.setMonth(prev.getMonth() - 1)
    if (disablePast && prev < today) {
      prev.setTime(today.getTime())
    }
    if (prev < rangeStart) {
      const newStart = new Date(prev)
      newStart.setDate(1)
      setRangeStart(newStart)
    }
    onSelectDate?.(prev)
  }

  const handleNextMonth = () => {
    const next = new Date(parsedSelected)
    next.setMonth(next.getMonth() + 1)
    next.setDate(1)
    const lastDate = dateCardsList[dateCardsList.length - 1]
    if (!lastDate || next > lastDate) {
      const newStart = new Date(next)
      newStart.setDate(1)
      setRangeStart(newStart)
    }
    onSelectDate?.(next)
  }

  const handleTodayClick = () => {
    const t = new Date(today)
    const newStart = new Date(today)
    newStart.setDate(newStart.getDate() - 2)
    setRangeStart(newStart)
    onSelectDate?.(t)
    onJumpToToday?.()
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({ left: 0, behavior: 'smooth' })
    }
  }

  return (
    <div
      className={`bg-white rounded-2xl border border-[#E2E8E5] shadow-2xs p-4 sm:p-5 space-y-3.5 select-none w-full text-[#14221C] font-sans ${className}`}
    >
      {/* Top Header Row: Month / Year Steppers, Today Button, Scroll Buttons */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#EDF2EF] pb-3">
        {/* Left: Section Title & Current Month Navigation */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-[#234060] text-white text-xs font-bold flex items-center justify-center shadow-xs">
              <CalendarIcon className="w-4 h-4" />
            </span>
            <div>
              <h3 className="font-bold text-sm sm:text-base text-[#0F172A]">
                Select Reservation Date
              </h3>
              <p className="text-[11px] font-medium text-[#475569] tabular-nums">
                {parsedSelected.toLocaleDateString('en-US', {
                  weekday: 'short',
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })}
              </p>
            </div>
          </div>

          {/* Month / Year Stepper Badge */}
          <div className="flex items-center gap-1 bg-[#F1F5F9] px-2.5 py-1 rounded-xl border border-[#E2E8F0] text-xs font-bold text-[#0F172A]">
            <button
              type="button"
              onClick={handlePrevMonth}
              disabled={
                disablePast &&
                parsedSelected.getMonth() <= today.getMonth() &&
                parsedSelected.getFullYear() <= today.getFullYear()
              }
              className="p-1 rounded-lg hover:bg-[#EEF3F8] text-slate-600 hover:text-[#234060] disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer"
              title="Previous Month"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="px-1 text-xs font-bold">
              {MONTH_NAMES_FULL[parsedSelected.getMonth()]} {parsedSelected.getFullYear()}
            </span>
            <button
              type="button"
              onClick={handleNextMonth}
              className="p-1 rounded-lg hover:bg-[#EEF3F8] text-slate-600 hover:text-[#234060] transition cursor-pointer"
              title="Next Month"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Right: Today Button & Horizontal Scroll Buttons */}
        <div className="flex items-center gap-2 self-end sm:self-auto">
          <button
            type="button"
            onClick={handleTodayClick}
            className="h-8 px-3.5 rounded-xl text-xs font-bold bg-[#EEF3F8] text-[#234060] border border-[#234060]/25 hover:bg-[#234060] hover:text-white transition cursor-pointer shadow-2xs active:scale-[0.98]"
          >
            Today
          </button>

          <div className="flex items-center gap-1 border-l border-slate-200 pl-2">
            <button
              type="button"
              onClick={handleScrollLeft}
              aria-label="Scroll left"
              className="w-8 h-8 rounded-xl border border-slate-200 bg-white hover:bg-[#EEF3F8] hover:text-[#234060] hover:border-[#234060]/30 flex items-center justify-center text-slate-600 transition cursor-pointer active:scale-95 shadow-2xs"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleScrollRight}
              aria-label="Scroll right"
              className="w-8 h-8 rounded-xl border border-slate-200 bg-white hover:bg-[#EEF3F8] hover:text-[#234060] hover:border-[#234060]/30 flex items-center justify-center text-slate-600 transition cursor-pointer active:scale-95 shadow-2xs"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Horizontal Date Cards Container (One Horizontal Row) */}
      <div
        ref={scrollContainerRef}
        className="flex items-center gap-2 sm:gap-2.5 overflow-x-auto py-2.5 px-0.5 scroll-smooth [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden select-none"
      >
        {dateCardsList.map((d) => {
          const isSelected = isSameDay(d, parsedSelected)
          const disabled =
            (effectiveMinDate && d < effectiveMinDate) ||
            (effectiveMaxDate && d > effectiveMaxDate)
          const dStr = toDateKey(d)
          const status = !disabled && getSlotStatus ? getSlotStatus(dStr) : null

          let cardClasses = ''
          let weekdayColor = ''
          let dateNumberColor = ''
          let monthColor = ''

          if (isSelected) {
            // Selected date: Solid mild Slate-Navy background with crisp white text
            cardClasses =
              'bg-[#234060] text-white border-2 border-[#234060] shadow-md ring-2 ring-[#234060]/25 scale-[1.03] z-10'
            weekdayColor = 'text-white/80 font-bold'
            dateNumberColor = 'text-white font-extrabold'
            monthColor = 'text-white/90 font-semibold'
          } else if (disabled) {
            // Disabled date: Light-grey background with muted text
            cardClasses =
              'bg-[#F1F5F9] text-slate-400 border border-slate-200/60 cursor-not-allowed opacity-50'
            weekdayColor = 'text-slate-400 font-medium'
            dateNumberColor = 'text-slate-400 font-bold'
            monthColor = 'text-slate-400 font-normal'
          } else if (status?.statusType === 'RED') {
            // Fully booked date: Very light red/pink background with a subtle red border
            cardClasses =
              'bg-[#FEF2F2] border border-[#FECACA] hover:bg-[#FEE2E2] hover:border-[#FCA5A5] shadow-2xs hover:shadow-xs cursor-pointer'
            weekdayColor = 'text-[#991B1B] font-semibold'
            dateNumberColor = 'text-[#7F1D1D] font-extrabold'
            monthColor = 'text-[#B91C1C] font-medium'
          } else if (status?.statusType === 'YELLOW') {
            // Pending date: Very light amber/orange background with a subtle amber border
            cardClasses =
              'bg-[#FFFBEB] border border-[#FDE68A] hover:bg-[#FEF3C7] hover:border-[#FCD34D] shadow-2xs hover:shadow-xs cursor-pointer'
            weekdayColor = 'text-[#92400E] font-semibold'
            dateNumberColor = 'text-[#78350F] font-extrabold'
            monthColor = 'text-[#B45309] font-medium'
          } else {
            // Available date: Soft pastel mint background with subtle border
            cardClasses =
              'bg-[#F0FDF4] border border-[#BBF7D0] hover:bg-[#DCFCE7] hover:border-[#86EFAC] shadow-2xs hover:shadow-xs cursor-pointer'
            weekdayColor = 'text-[#166534] font-semibold'
            dateNumberColor = 'text-emerald-900 font-extrabold'
            monthColor = 'text-[#15803D] font-medium'
          }

          return (
            <button
              key={dStr}
              ref={isSelected ? selectedCardRef : null}
              type="button"
              disabled={disabled}
              onClick={() => {
                if (!disabled) {
                  onSelectDate?.(d)
                }
              }}
              title={disabled ? 'Date unavailable' : status?.statusLabel || d.toDateString()}
              className={`shrink-0 w-[68px] sm:w-[76px] h-[94px] sm:h-[102px] rounded-2xl p-2.5 flex flex-col items-center justify-between transition-all duration-150 ${cardClasses}`}
            >
              {/* Weekday */}
              <span className={`text-[10px] sm:text-[10.5px] uppercase tracking-wider ${weekdayColor}`}>
                {d.toLocaleDateString('en-US', { weekday: 'short' })}
              </span>

              {/* Date Number (Clean center display without dot) */}
              <span className={`text-xl sm:text-2xl leading-none my-0.5 ${dateNumberColor}`}>
                {d.getDate()}
              </span>

              {/* Abbreviated Month */}
              <span className={`text-[10px] uppercase tracking-wider ${monthColor}`}>
                {d.toLocaleDateString('en-US', { month: 'short' })}
              </span>
            </button>
          )
        })}
      </div>

      {/* Status Legend at Bottom (Rounded color swatches instead of dots) */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 pt-2.5 border-t border-slate-100 text-[11px] text-slate-500 font-medium">
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3.5 h-3.5 rounded-md bg-[#F0FDF4] border border-[#A7F3D0] shrink-0 shadow-2xs" />
            <span className="text-[#166534] font-medium">Available</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3.5 h-3.5 rounded-md bg-[#FFFBEB] border border-[#FDE68A] shrink-0 shadow-2xs" />
            <span className="text-[#92400E] font-medium">Pending</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3.5 h-3.5 rounded-md bg-[#FEF2F2] border border-[#FECACA] shrink-0 shadow-2xs" />
            <span className="text-[#991B1B] font-medium">Fully Booked</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3.5 h-3.5 rounded-md bg-[#234060] border border-[#234060] shrink-0 shadow-2xs" />
            <span className="font-semibold text-slate-800">Selected Date</span>
          </span>
        </div>

        <div className="flex items-center gap-1 text-[11px] text-slate-400">
          <span>Scroll horizontally for more dates</span>
          <span>→</span>
        </div>
      </div>
    </div>
  )
}

/**
 * Pure Calendar Body Component matching reference design.
 * Can be rendered directly inline or inside a popover dropdown.
 */
export function CalendarCard({
  selectedDate,
  onSelectDate,
  minDate,
  maxDate,
  disablePast = false,
  getSlotStatus,
  showPresets = false,
  showFooter = false,
  showLegend = false,
  onClear,
  onApply,
  className = '',
}) {
  const today = useMemo(() => {
    const t = new Date()
    t.setHours(0, 0, 0, 0)
    return t
  }, [])

  const effectiveMinDate = useMemo(() => {
    if (minDate) return parseToDate(minDate)
    if (disablePast) return today
    return null
  }, [minDate, disablePast, today])

  const effectiveMaxDate = useMemo(() => {
    return maxDate ? parseToDate(maxDate) : null
  }, [maxDate])

  const parsedSelected = useMemo(() => parseToDate(selectedDate), [selectedDate])

  // View state: current year & month displayed
  const [viewDate, setViewDate] = useState(() => {
    if (parsedSelected) return new Date(parsedSelected.getFullYear(), parsedSelected.getMonth(), 1)
    return new Date(today.getFullYear(), today.getMonth(), 1)
  })

  // Toggles month selection grid
  const [viewMode, setViewMode] = useState('DAYS') // 'DAYS' | 'MONTHS'
  const [activePreset, setActivePreset] = useState('Calendar')

  // Keep viewDate in sync when selectedDate changes externally
  useEffect(() => {
    if (parsedSelected) {
      setViewDate(new Date(parsedSelected.getFullYear(), parsedSelected.getMonth(), 1))
    }
  }, [parsedSelected])

  const currentYear = viewDate.getFullYear()
  const currentMonthIdx = viewDate.getMonth()

  const isPrevDisabled = useMemo(() => {
    if (!effectiveMinDate) return false
    return (
      viewDate.getFullYear() < effectiveMinDate.getFullYear() ||
      (viewDate.getFullYear() === effectiveMinDate.getFullYear() &&
        viewDate.getMonth() <= effectiveMinDate.getMonth())
    )
  }, [effectiveMinDate, viewDate])

  const isNextDisabled = useMemo(() => {
    if (!effectiveMaxDate) return false
    return (
      viewDate.getFullYear() > effectiveMaxDate.getFullYear() ||
      (viewDate.getFullYear() === effectiveMaxDate.getFullYear() &&
        viewDate.getMonth() >= effectiveMaxDate.getMonth())
    )
  }, [effectiveMaxDate, viewDate])

  const handlePrev = () => {
    if (isPrevDisabled) return
    if (viewMode === 'MONTHS') {
      setViewDate(new Date(currentYear - 1, currentMonthIdx, 1))
    } else {
      setViewDate(new Date(currentYear, currentMonthIdx - 1, 1))
    }
  }

  const handleNext = () => {
    if (isNextDisabled) return
    if (viewMode === 'MONTHS') {
      setViewDate(new Date(currentYear + 1, currentMonthIdx, 1))
    } else {
      setViewDate(new Date(currentYear, currentMonthIdx + 1, 1))
    }
  }

  const handleSelectMonth = (monthIdx) => {
    setViewDate(new Date(currentYear, monthIdx, 1))
    setViewMode('DAYS')
  }

  // Generate 7-column calendar grid starting Monday (Mon - Sun)
  const calendarCells = useMemo(() => {
    const year = viewDate.getFullYear()
    const month = viewDate.getMonth()

    // 0: Mon, 1: Tue, ... 6: Sun
    const firstDayIdx = (new Date(year, month, 1).getDay() + 6) % 7
    const daysInCurrentMonth = new Date(year, month + 1, 0).getDate()
    const daysInPrevMonth = new Date(year, month, 0).getDate()

    const cells = []

    // Previous month trailing days
    for (let i = firstDayIdx - 1; i >= 0; i--) {
      const d = new Date(year, month - 1, daysInPrevMonth - i)
      d.setHours(0, 0, 0, 0)
      cells.push({
        date: d,
        isCurrentMonth: false,
        isPrevMonth: true,
        isNextMonth: false,
      })
    }

    // Current month days
    for (let day = 1; day <= daysInCurrentMonth; day++) {
      const d = new Date(year, month, day)
      d.setHours(0, 0, 0, 0)
      cells.push({
        date: d,
        isCurrentMonth: true,
        isPrevMonth: false,
        isNextMonth: false,
      })
    }

    // Next month leading days (fill to 35 or 42 cells)
    const targetCount = cells.length > 35 ? 42 : 35
    const remaining = targetCount - cells.length
    for (let i = 1; i <= remaining; i++) {
      const d = new Date(year, month + 1, i)
      d.setHours(0, 0, 0, 0)
      cells.push({
        date: d,
        isCurrentMonth: false,
        isPrevMonth: false,
        isNextMonth: true,
      })
    }

    return cells
  }, [viewDate])

  const isDateDisabled = (date) => {
    if (effectiveMinDate && date < effectiveMinDate) return true
    if (effectiveMaxDate && date > effectiveMaxDate) return true
    return false
  }

  // Presets handling (matching reference top tabs)
  const handlePresetClick = (preset) => {
    setActivePreset(preset)
    if (preset === 'Calendar') {
      setViewMode('DAYS')
      return
    }
    if (preset === 'Today') {
      const d = new Date(today)
      onSelectDate?.(d)
      setViewDate(new Date(d.getFullYear(), d.getMonth(), 1))
      setViewMode('DAYS')
    } else if (preset === 'Tomorrow') {
      const d = new Date(today)
      d.setDate(d.getDate() + 1)
      onSelectDate?.(d)
      setViewDate(new Date(d.getFullYear(), d.getMonth(), 1))
      setViewMode('DAYS')
    } else if (preset === 'Next Week') {
      const d = new Date(today)
      d.setDate(d.getDate() + 7)
      onSelectDate?.(d)
      setViewDate(new Date(d.getFullYear(), d.getMonth(), 1))
      setViewMode('DAYS')
    }
  }

  const maxWidthClass = className.includes('max-w-') ? '' : 'max-w-[340px]'

  return (
    <div
      className={`bg-white rounded-2xl border border-slate-200/90 shadow-sm p-3 sm:p-3.5 select-none w-full mx-auto text-[#26332D] font-sans transition-all ${maxWidthClass} ${className}`}
    >
      {/* Top Presets Navigation (optional pill tabs) */}
      {showPresets && (
        <div className="flex items-center justify-between gap-1 p-1 mb-2.5 bg-slate-100/90 rounded-xl text-xs font-semibold text-slate-600">
          {[
            { id: 'Calendar', label: 'Calendar' },
            { id: 'Today', label: 'Today' },
            { id: 'Tomorrow', label: 'Tomorrow' },
            { id: 'Next Week', label: 'Next Week' },
          ].map((tab) => {
            const isActive = activePreset === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handlePresetClick(tab.id)}
                className={`flex-1 py-1 px-1.5 rounded-lg text-center transition-all cursor-pointer text-[11px] ${
                  isActive
                    ? 'bg-white text-[#234060] shadow-2xs font-bold'
                    : 'text-slate-500 hover:text-[#0F172A] hover:bg-white/50'
                }`}
              >
                {tab.label}
              </button>
            )
          })}
        </div>
      )}

      {/* Header: Prev Month / Month & Year / Next Month */}
      <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
        <button
          type="button"
          onClick={handlePrev}
          disabled={isPrevDisabled}
          aria-label={viewMode === 'MONTHS' ? 'Previous Year' : 'Previous Month'}
          className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg border border-slate-200/90 flex items-center justify-center transition ${
            isPrevDisabled
              ? 'opacity-30 cursor-not-allowed bg-slate-50 text-slate-400'
              : 'hover:bg-slate-50 hover:border-slate-300 text-slate-600 cursor-pointer'
          }`}
        >
          <ChevronLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-600" />
        </button>

        <button
          type="button"
          onClick={() => setViewMode(viewMode === 'DAYS' ? 'MONTHS' : 'DAYS')}
          className="px-2 py-1 rounded-lg hover:bg-slate-50 text-slate-800 font-bold text-xs sm:text-sm flex items-center gap-1 transition cursor-pointer group"
        >
          <span>
            {viewMode === 'MONTHS'
              ? currentYear
              : `${MONTH_NAMES_FULL[currentMonthIdx]} ${currentYear}`}
          </span>
          {viewMode === 'DAYS' ? (
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-600 transition" />
          ) : (
            <ChevronUp className="w-3.5 h-3.5 text-[#234060] transition" />
          )}
        </button>

        <button
          type="button"
          onClick={handleNext}
          disabled={isNextDisabled}
          aria-label={viewMode === 'MONTHS' ? 'Next Year' : 'Next Month'}
          className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg border border-slate-200/90 flex items-center justify-center transition ${
            isNextDisabled
              ? 'opacity-30 cursor-not-allowed bg-slate-50 text-slate-400'
              : 'hover:bg-slate-50 hover:border-slate-300 text-slate-600 cursor-pointer'
          }`}
        >
          <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-600" />
        </button>
      </div>

      {/* Mode 1: Month Picker Grid */}
      {viewMode === 'MONTHS' ? (
        <div className="py-1 animate-in fade-in zoom-in-95 duration-150">
          <div className="grid grid-cols-4 gap-1.5 text-center">
            {MONTH_NAMES_SHORT.map((mName, idx) => {
              const isSelectedMonth =
                parsedSelected &&
                parsedSelected.getMonth() === idx &&
                parsedSelected.getFullYear() === currentYear
              const isCurrentMonth =
                today.getMonth() === idx && today.getFullYear() === currentYear
              return (
                <button
                  key={mName}
                  type="button"
                  onClick={() => handleSelectMonth(idx)}
                  className={`py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    isSelectedMonth
                      ? 'bg-[#234060] text-white shadow-2xs font-bold'
                      : isCurrentMonth
                      ? 'bg-[#EEF3F8] text-[#234060] border border-[#234060]/30 font-bold'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  {mName}
                </button>
              )
            })}
          </div>
        </div>
      ) : (
        /* Mode 2: Standard Day Calendar Grid (Mon - Sun) */
        <div className="space-y-1 animate-in fade-in duration-150">
          {/* Weekday Labels (Mon, Tue, Wed, Thu, Fri, Sat, Sun) */}
          <div className="grid grid-cols-7 text-center mb-1">
            {WEEKDAYS.map((day) => (
              <div
                key={day}
                className="text-[10px] font-semibold text-slate-400 py-0.5 uppercase tracking-wider"
              >
                {day}
              </div>
            ))}
          </div>

          {/* Days Grid - 7 Columns */}
          <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {calendarCells.map((cell, idx) => {
              const isSelected = isSameDay(cell.date, parsedSelected)
              const isTodayDate = isSameDay(cell.date, today)
              const disabled = isDateDisabled(cell.date)
              const dateStr = toDateKey(cell.date)
              const slotStatus = !disabled && getSlotStatus ? getSlotStatus(dateStr) : null

              // Circular background/border status styling:
              // - Selected date: solid dark forest green with white text
              // - Available date: light-green circular shade
              // - Pending date: light-orange circular shade
              // - Fully booked date: light-red circular shade
              // - Disabled dates: subtle light-grey styling
              // - Apply status colours directly to circular date cells. No dots below dates.
              let statusStyle = ''

              if (isSelected) {
                statusStyle =
                  'bg-[#234060] text-white font-bold shadow-xs scale-105 border-2 border-[#234060]'
              } else if (disabled) {
                statusStyle =
                  'bg-[#F1F5F9] text-[#94A3B8] border border-[#E2E8F0] cursor-not-allowed select-none opacity-60'
              } else if (slotStatus?.statusType === 'RED') {
                statusStyle =
                  'bg-[#FEE2E2] text-[#991B1B] border border-[#FCA5A5] hover:bg-[#FECACA] font-semibold cursor-pointer'
              } else if (slotStatus?.statusType === 'YELLOW') {
                statusStyle =
                  'bg-[#FFEDD5] text-[#9A3412] border border-[#FDBA74] hover:bg-[#FED7AA] font-semibold cursor-pointer'
              } else if (slotStatus?.statusType === 'GREEN') {
                statusStyle =
                  'bg-[#DCFCE7] text-[#14532D] border border-[#86EFAC] hover:bg-[#BBF7D0] font-medium cursor-pointer'
              } else {
                statusStyle = cell.isCurrentMonth
                  ? 'bg-[#DCFCE7] text-[#14532D] border border-[#86EFAC] hover:bg-[#BBF7D0] font-medium cursor-pointer'
                  : 'text-slate-400 hover:bg-slate-100 cursor-pointer border border-transparent'
              }

              if (isTodayDate && !isSelected) {
                statusStyle += ' ring-2 ring-[#234060]/60 ring-offset-1'
              }

              // Fade days spilling over from the previous/next month so the current month reads clearly
              if (!cell.isCurrentMonth && !isSelected && !disabled) {
                statusStyle += ' opacity-45'
              }

              return (
                <div key={idx} className="flex flex-col items-center justify-center p-0">
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      if (!disabled) {
                        onSelectDate?.(cell.date)
                        setActivePreset('Calendar')
                        if (!cell.isCurrentMonth) {
                          setViewDate(new Date(cell.date.getFullYear(), cell.date.getMonth(), 1))
                        }
                      }
                    }}
                    title={slotStatus?.statusLabel || cell.date.toDateString()}
                    className={`relative w-8 h-8 sm:w-8.5 sm:h-8.5 rounded-full flex items-center justify-center text-xs font-semibold transition-all ${statusStyle}`}
                  >
                    <span className="leading-none">{cell.date.getDate()}</span>
                  </button>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Slot Availability Legend */}
      {showLegend && (
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 pt-2.5 mt-2.5 border-t border-slate-100 text-[10.5px] font-medium text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#DCFCE7] border border-[#86EFAC] shrink-0" />
            <span>Available</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#FFEDD5] border border-[#FDBA74] shrink-0" />
            <span>Pending</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#FEE2E2] border border-[#FCA5A5] shrink-0" />
            <span>Fully Booked</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#234060] border border-[#234060] shrink-0" />
            <span>Selected</span>
          </span>
        </div>
      )}

      {/* Footer: Date Input Display & Action Buttons */}
      {showFooter && (
        <div className="pt-2 mt-2 border-t border-slate-100 flex items-center justify-between gap-2">
          {/* Selected Date Summary Display */}
          <div className="flex items-center gap-1.5 bg-slate-50 px-2 py-1 rounded-lg border border-slate-200/80 text-xs">
            <span className="text-[9px] uppercase font-bold text-slate-400">Date</span>
            <span className="font-semibold text-slate-700 font-mono text-[11px]">
              {parsedSelected ? formatDisplayDate(parsedSelected) : '–– / –– / ––––'}
            </span>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-1">
            {onClear && (
              <button
                type="button"
                onClick={onClear}
                className="px-2.5 py-1 rounded-lg text-xs font-semibold text-slate-600 hover:text-slate-900 border border-slate-200 hover:bg-slate-50 transition cursor-pointer"
              >
                Clear
              </button>
            )}
            {onApply && (
              <button
                type="button"
                onClick={onApply}
                className="px-3 py-1 rounded-lg text-xs font-semibold bg-[#234060] hover:bg-[#182D44] text-white shadow-xs transition cursor-pointer flex items-center gap-1"
              >
                <span>Apply</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * Universal DatePicker Component.
 * Supports both standalone inline calendar mode AND popover trigger input mode.
 */
export default function DatePicker({
  value,
  onChange,
  minDate,
  maxDate,
  disablePast = false,
  placeholder = 'Select date',
  label,
  id,
  inline = false,
  getSlotStatus,
  showPresets = false,
  showFooter = true,
  showLegend = false,
  className = '',
  buttonClassName = '',
  align = 'auto', // 'auto' | 'left' | 'right'
  onApply,
}) {
  const autoId = useId()
  const inputId = id || autoId
  const containerRef = useRef(null)
  const [isOpen, setIsOpen] = useState(false)
  const [popoverPlacement, setPopoverPlacement] = useState('left')

  // Normalize controlled value
  const selectedDate = useMemo(() => parseToDate(value), [value])

  // Smart popover positioning calculation to prevent viewport clipping
  useEffect(() => {
    if (!isOpen || inline) return

    if (align === 'right') {
      setPopoverPlacement('right')
      return
    }
    if (align === 'left') {
      setPopoverPlacement('left')
      return
    }

    // Auto alignment: check distance from right edge
    if (containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect()
      const spaceOnRight = window.innerWidth - rect.left
      if (spaceOnRight < 390 && rect.right > 390) {
        setPopoverPlacement('right')
      } else {
        setPopoverPlacement('left')
      }
    }
  }, [isOpen, inline, align])

  // Click outside and ESC key to dismiss popover
  useEffect(() => {
    if (!isOpen || inline) return

    const handleOutsideClick = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false)
      }
    }

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIsOpen(false)
      }
    }

    document.addEventListener('mousedown', handleOutsideClick)
    document.addEventListener('touchstart', handleOutsideClick)
    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      document.removeEventListener('touchstart', handleOutsideClick)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen, inline])

  const handleSelectDate = (dateObj) => {
    const key = toDateKey(dateObj)
    onChange?.(key, dateObj)
    if (!inline && !showFooter) {
      setIsOpen(false)
    }
  }

  const handleClear = () => {
    onChange?.('', null)
  }

  const handleApply = () => {
    setIsOpen(false)
    onApply?.(toDateKey(selectedDate), selectedDate)
  }

  // Inline mode: directly renders the calendar card
  if (inline) {
    return (
      <div className={className}>
        {label && (
          <label htmlFor={inputId} className="block text-xs font-semibold text-slate-700 mb-1.5">
            {label}
          </label>
        )}
        <CalendarCard
          selectedDate={selectedDate}
          onSelectDate={handleSelectDate}
          minDate={minDate}
          maxDate={maxDate}
          disablePast={disablePast}
          getSlotStatus={getSlotStatus}
          showPresets={showPresets}
          showFooter={showFooter}
          showLegend={showLegend}
          onClear={handleClear}
          onApply={handleApply}
          className={className}
        />
      </div>
    )
  }

  // Popover placement classes
  const placementClass =
    popoverPlacement === 'right'
      ? 'sm:right-0 sm:left-auto'
      : 'sm:left-0 sm:right-auto'

  // Popover mode with interactive input trigger
  return (
    <div ref={containerRef} className={`relative inline-block w-full ${className}`}>
      {label && (
        <label htmlFor={inputId} className="block text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
          {label}
        </label>
      )}

      {/* Input Trigger Button */}
      <div className="relative">
        <button
          id={inputId}
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          className={`w-full flex items-center justify-between px-3 py-1.5 rounded-lg border text-xs sm:text-sm bg-white transition cursor-pointer text-left ${
            isOpen
              ? 'border-[#234060] ring-2 ring-[#234060]/15'
              : 'border-slate-200 hover:border-slate-300'
          } ${buttonClassName}`}
        >
          <div className="flex items-center gap-2 overflow-hidden">
            <CalendarIcon className="w-4 h-4 text-[#234060] shrink-0" />
            <span
              className={`truncate font-medium ${
                selectedDate ? 'text-slate-800' : 'text-slate-400'
              }`}
            >
              {selectedDate
                ? selectedDate.toLocaleDateString('en-US', {
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                  })
                : placeholder}
            </span>
          </div>

          <div className="flex items-center gap-1 pl-1">
            {selectedDate && (
              <span
                role="button"
                tabIndex={0}
                aria-label="Clear date"
                onClick={(e) => {
                  e.stopPropagation()
                  handleClear()
                }}
                className="p-0.5 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition"
              >
                <X className="w-3.5 h-3.5" />
              </span>
            )}
            <ChevronDown
              className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                isOpen ? 'rotate-180 text-[#234060]' : ''
              }`}
            />
          </div>
        </button>

        {/* Popover Card */}
        {isOpen && (
          <>
            {/* Mobile backdrop overlay to prevent clipping & tap to close */}
            <div
              className="fixed inset-0 bg-slate-900/25 backdrop-blur-2xs z-40 sm:hidden animate-in fade-in"
              onClick={() => setIsOpen(false)}
            />

            {/* Floating Popover Container */}
            <div
              className={`fixed left-1/2 -translate-x-1/2 top-1/2 -translate-y-1/2 sm:translate-x-0 sm:translate-y-0 sm:top-full sm:mt-2 z-50 w-[calc(100vw-32px)] sm:w-auto max-w-[340px] animate-in fade-in zoom-in-95 duration-150 ${placementClass}`}
            >
              <CalendarCard
                selectedDate={selectedDate}
                onSelectDate={handleSelectDate}
                minDate={minDate}
                maxDate={maxDate}
                disablePast={disablePast}
                getSlotStatus={getSlotStatus}
                showPresets={showPresets}
                showFooter={showFooter}
                showLegend={showLegend}
                onClear={() => {
                  handleClear()
                  setIsOpen(false)
                }}
                onApply={handleApply}
              />
            </div>
          </>
        )}
      </div>
    </div>
  )
}
