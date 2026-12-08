import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Lock, Users, MapPin } from 'lucide-react'
import api from '../services/api'
import { useBooking } from '../context/BookingContext'
import { CalendarCard } from './DatePicker'
import { getHomeRouteForRole } from '../utils/roleRoutes'
import { formatTime12h } from '../utils/bookingFormatters'

const pad = (n) => String(n).padStart(2, '0')
const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

// "09:00 AM" / "14:00" -> minutes since midnight
function toMinutes(t) {
  const s = String(t || '').trim()
  const m = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i)
  if (!m) return null
  let h = parseInt(m[1], 10)
  const min = parseInt(m[2], 10)
  if (m[3]) {
    const ap = m[3].toUpperCase()
    if (ap === 'PM' && h < 12) h += 12
    if (ap === 'AM' && h === 12) h = 0
  }
  return h * 60 + min
}

// Session windows follow the timings set in Administration when this browser has them, else the defaults
function getSessions() {
  let fn = { start: '09:00 AM', end: '01:00 PM' }
  let an = { start: '02:00 PM', end: '05:30 PM' }
  try {
    const saved = JSON.parse(localStorage.getItem('auditoria_session_timings') || 'null')
    if (saved?.FN?.start && saved?.AN?.start) {
      fn = { start: saved.FN.start, end: saved.FN.end }
      an = { start: saved.AN.start, end: saved.AN.end }
    }
  } catch {
    // keep defaults
  }
  return [
    { id: 'FN', name: 'Forenoon', start: fn.start, end: fn.end },
    { id: 'AN', name: 'Afternoon', start: an.start, end: an.end },
    { id: 'FULL', name: 'Full day', start: fn.start, end: an.end },
  ]
}

const STATUS_STYLE = {
  FREE: { label: 'Free', cls: 'bg-[#DCFCE7] text-[#14532D] border-[#86EFAC]' },
  PENDING: { label: 'Awaiting Dean', cls: 'bg-[#FFEDD5] text-[#9A3412] border-[#FDBA74]' },
  BOOKED: { label: 'Booked', cls: 'bg-[#FEE2E2] text-[#991B1B] border-[#FCA5A5]' },
}

export default function PublicAvailabilityPage() {
  const { currentUser } = useBooking()
  const [halls, setHalls] = useState([])
  const [hallId, setHallId] = useState(null)
  const [bookings, setBookings] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedDate, setSelectedDate] = useState(() => {
    const d = new Date()
    d.setHours(0, 0, 0, 0)
    return d
  })
  const sessions = useMemo(() => getSessions(), [])

  useEffect(() => {
    api.auditoriums
      .getAll()
      .then((res) => {
        const list = (res.auditoriums || []).filter((a) => a.is_active !== false)
        setHalls(list)
        if (list.length) setHallId(list[0].id)
        else setLoading(false)
      })
      .catch(() => {
        setError('Unable to load halls right now. Please try again later.')
        setLoading(false)
      })
  }, [])

  useEffect(() => {
    if (!hallId) return
    let cancelled = false
    setLoading(true)
    setError('')
    const today = new Date()
    const until = new Date(today)
    until.setDate(until.getDate() + 180)
    api.public
      .availability({ auditoriumId: hallId, from: dateKey(today), to: dateKey(until) })
      .then((res) => { if (!cancelled) setBookings(res.bookings || []) })
      .catch((err) => { if (!cancelled) setError(err.message || 'Unable to load availability.') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [hallId])

  const byDate = useMemo(() => {
    const map = new Map()
    bookings.forEach((b) => {
      if (!map.has(b.date)) map.set(b.date, [])
      map.get(b.date).push(b)
    })
    return map
  }, [bookings])

  const getSlotStatus = (dStr) => {
    const list = byDate.get(dStr) || []
    if (list.some((b) => b.status === 'BOOKED')) return { statusType: 'RED', statusLabel: 'Booked' }
    if (list.length) return { statusType: 'YELLOW', statusLabel: 'Awaiting Dean approval' }
    return { statusType: 'GREEN', statusLabel: 'Available' }
  }

  const selectedKey = dateKey(selectedDate)
  const dayBookings = byDate.get(selectedKey) || []
  const sessionStatus = (session) => {
    const s = toMinutes(session.start)
    const e = toMinutes(session.end)
    const overlapping = dayBookings.filter((b) => toMinutes(b.start_time) < e && toMinutes(b.end_time) > s)
    if (overlapping.some((b) => b.status === 'BOOKED')) return 'BOOKED'
    if (overlapping.length) return 'PENDING'
    return 'FREE'
  }
  const hall = halls.find((h) => h.id === hallId)
  const signedIn = Boolean(currentUser)

  return (
    <div className="min-h-screen bg-[#F4F6F9] flex flex-col">
      <header className="bg-white border-b border-[#E2E8F0]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <Link to="/login" className="flex items-center gap-2.5 min-w-0">
            <img src="/psna-logo.png" alt="PSNA College" className="w-9 h-9 object-contain shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#0F172A] truncate">PSNA College of Engineering and Technology</p>
              <p className="text-[11px] text-[#64748B]">Auditorium Booking System</p>
            </div>
          </Link>
          <Link
            to={signedIn ? getHomeRouteForRole(currentUser.role) : '/login'}
            className="h-9 px-4 rounded-lg bg-[#234060] text-white text-sm font-semibold flex items-center shrink-0 hover:bg-[#182D44]"
          >
            {signedIn ? 'Open dashboard' : 'Sign in'}
          </Link>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#0F172A]">Hall availability</h1>
          <p className="text-sm text-[#475569] mt-1">Choose a hall and a date to see which sessions are free.</p>
        </div>

        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Hall">
          {halls.map((h) => {
            const active = h.id === hallId
            return (
              <button
                key={h.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setHallId(h.id)}
                className={`px-4 py-2.5 rounded-xl border text-left transition-colors ${
                  active ? 'bg-[#234060] border-[#234060] text-white' : 'bg-white border-[#E2E8F0] text-[#0F172A] hover:border-[#234060]/40'
                }`}
              >
                <span className="block text-sm font-semibold">{h.name}</span>
                <span className={`block text-[11px] ${active ? 'text-slate-200' : 'text-[#64748B]'}`}>{h.capacity} seats</span>
              </button>
            )
          })}
        </div>

        {error && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-[minmax(0,420px)_1fr] gap-5 items-start">
          <div className={loading ? 'opacity-60 pointer-events-none' : ''}>
            <CalendarCard
              selectedDate={selectedDate}
              onSelectDate={(d) => setSelectedDate(d)}
              disablePast
              getSlotStatus={getSlotStatus}
              showLegend
              className="max-w-[420px] md:mx-0"
            />
          </div>

          <section className="bg-white rounded-2xl border border-[#E2E8F0] p-5 space-y-4">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">Selected date</p>
              <h2 className="text-lg font-semibold text-[#0F172A] mt-0.5">
                {selectedDate.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
              </h2>
              {hall && (
                <p className="text-sm text-[#475569] mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="inline-flex items-center gap-1"><MapPin className="w-3.5 h-3.5" />{hall.name}{hall.location ? `, ${hall.location}` : ''}</span>
                  <span className="inline-flex items-center gap-1"><Users className="w-3.5 h-3.5" />{hall.capacity} seats</span>
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {sessions.map((session) => {
                const st = STATUS_STYLE[sessionStatus(session)]
                return (
                  <div key={session.id} className={`rounded-xl border px-3 py-2.5 ${st.cls}`}>
                    <p className="text-sm font-semibold">{session.name}</p>
                    <p className="text-[11px] opacity-80">{session.start} – {session.end}</p>
                    <p className="text-xs font-bold mt-1">{st.label}</p>
                  </div>
                )
              })}
            </div>

            {dayBookings.length > 0 ? (
              <ul className="space-y-2">
                {dayBookings.map((b, i) => (
                  <li
                    key={`${b.start_time}-${i}`}
                    className={`rounded-xl border px-3.5 py-2.5 text-sm ${b.status === 'BOOKED' ? 'bg-[#FEF2F2] border-[#FECACA]' : 'bg-[#FFFBEB] border-[#FDE68A]'}`}
                  >
                    <p className="font-semibold text-[#0F172A]">{b.department} · {b.event_name}</p>
                    <p className="text-xs text-[#475569] mt-0.5">
                      {formatTime12h(b.start_time)} – {formatTime12h(b.end_time)} ·{' '}
                      <span className={`font-semibold ${b.status === 'BOOKED' ? 'text-[#991B1B]' : 'text-[#92400E]'}`}>
                        {b.status === 'BOOKED' ? 'Booked' : 'Awaiting Dean approval'}
                      </span>
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-[#475569]">{loading ? 'Loading…' : 'No bookings on this day. All sessions are free.'}</p>
            )}

            {!signedIn && (
              <div className="pt-3 border-t border-[#EDF2F7] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-[#64748B] flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  Sign in to see more details about a booking, or to book a hall.
                </p>
                <div className="flex gap-2 shrink-0">
                  <Link to="/login" className="h-9 px-3.5 rounded-lg border border-[#CBD5E1] text-sm font-semibold text-[#0F172A] flex items-center hover:bg-[#F7F9FB]">
                    Sign in to see details
                  </Link>
                  <Link to="/login" className="h-9 px-3.5 rounded-lg bg-[#234060] text-white text-sm font-semibold flex items-center hover:bg-[#182D44]">
                    Sign in to book
                  </Link>
                </div>
              </div>
            )}
          </section>
        </div>
      </main>

      <footer className="pb-6 text-center text-xs text-[#94A3B8]">
        © {new Date().getFullYear()} PSNA College of Engineering and Technology
      </footer>
    </div>
  )
}
