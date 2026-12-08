import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronLeft, ChevronRight, RefreshCw, Wrench, MapPin, Clock, Users, Phone, FileWarning, CheckCircle2 } from 'lucide-react'
import { useBooking } from '../context/BookingContext'
import api from '../services/api'
import { PortalHeader, PageHeader } from './ui/app-shell'
import { Card } from './ui/card'
import { Button } from './ui/button'
import { EmptyState, NotificationBanner } from './ui/feedback'
import { DialogModal } from './ui/sheet'
import NotificationBell from './NotificationBell'
import { formatTime12h } from '../utils/bookingFormatters'

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

function dateKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function eventDateKey(val) {
  if (!val) return ''
  const s = String(val)
  // Dates arrive as "YYYY-MM-DD" or ISO timestamps; convert ISO through local time so the day is right
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s
  const d = new Date(s)
  return Number.isNaN(d.getTime()) ? s.slice(0, 10) : dateKey(d)
}

function prettyDate(key) {
  const d = new Date(`${key}T00:00:00`)
  return d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
}

function MonthCalendar({ month, onMonthChange, eventDays, selected, onSelect, todayKey }) {
  const cells = useMemo(() => {
    const year = month.getFullYear()
    const m = month.getMonth()
    const lead = (new Date(year, m, 1).getDay() + 6) % 7
    const days = new Date(year, m + 1, 0).getDate()
    const list = []
    for (let i = 0; i < lead; i += 1) list.push(null)
    for (let d = 1; d <= days; d += 1) list.push(new Date(year, m, d))
    return list
  }, [month])

  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-center justify-between mb-3">
        <button
          type="button"
          onClick={() => onMonthChange(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
          aria-label="Previous month"
          className="w-8 h-8 rounded-lg border border-[#E2E8F0] flex items-center justify-center hover:bg-[#F7F9FB]"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <span className="text-sm font-bold text-[#0F172A]">
          {month.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}
        </span>
        <button
          type="button"
          onClick={() => onMonthChange(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
          aria-label="Next month"
          className="w-8 h-8 rounded-lg border border-[#E2E8F0] flex items-center justify-center hover:bg-[#F7F9FB]"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
      <div className="grid grid-cols-7 text-center mb-1">
        {WEEKDAYS.map((d) => (
          <div key={d} className="text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8] py-1">{d}</div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {cells.map((date, i) => {
          if (!date) return <div key={`blank-${i}`} />
          const key = dateKey(date)
          const count = eventDays.get(key) || 0
          const isSelected = key === selected
          const isToday = key === todayKey
          return (
            <button
              key={key}
              type="button"
              onClick={() => onSelect(isSelected ? null : key)}
              className={`relative h-10 rounded-lg text-xs font-semibold transition-colors ${
                isSelected
                  ? 'bg-[#234060] text-white'
                  : count > 0
                  ? 'bg-[#EEF3F8] text-[#234060] hover:bg-[#E2EAF3]'
                  : 'text-[#475569] hover:bg-[#F1F5F9]'
              } ${isToday && !isSelected ? 'ring-2 ring-[#234060]/50' : ''}`}
              aria-label={`${prettyDate(key)}${count ? `, ${count} event${count > 1 ? 's' : ''}` : ''}`}
            >
              {date.getDate()}
              {count > 0 && (
                <span className={`absolute bottom-1 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full ${isSelected ? 'bg-white' : 'bg-[#234060]'}`} />
              )}
            </button>
          )
        })}
      </div>
      <p className="mt-3 text-[11px] text-[#64748B] flex items-center gap-1.5">
        <span className="w-2.5 h-2.5 rounded bg-[#EEF3F8] border border-[#234060]/20" /> Days you are assigned
      </p>
    </Card>
  )
}

export default function TechnicianDashboard() {
  const navigate = useNavigate()
  const { currentUser, logout } = useBooking()
  const [assignments, setAssignments] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [month, setMonth] = useState(() => {
    const d = new Date()
    return new Date(d.getFullYear(), d.getMonth(), 1)
  })
  const [selectedDay, setSelectedDay] = useState(null)
  const [reportTarget, setReportTarget] = useState(null)
  const [reportRemarks, setReportRemarks] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [banner, setBanner] = useState(null)

  const todayKey = dateKey(new Date())

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await api.technician.getAssignments()
      setAssignments(res.assignments || [])
    } catch (err) {
      setError(err.message || 'Could not load your assignments.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const eventDays = useMemo(() => {
    const map = new Map()
    assignments.forEach((a) => {
      const key = eventDateKey(a.event_date)
      map.set(key, (map.get(key) || 0) + 1)
    })
    return map
  }, [assignments])

  const visible = useMemo(() => {
    const list = assignments.map((a) => ({ ...a, dateKey: eventDateKey(a.event_date) }))
    if (selectedDay) return list.filter((a) => a.dateKey === selectedDay)
    // Default view: today and upcoming first, then recent past events
    const upcoming = list.filter((a) => a.dateKey >= todayKey)
    const past = list.filter((a) => a.dateKey < todayKey).reverse()
    return [...upcoming, ...past]
  }, [assignments, selectedDay, todayKey])

  const submitReport = async () => {
    if (!reportTarget) return
    setSubmitting(true)
    try {
      await api.reports.create(reportTarget.id, reportRemarks.trim())
      setBanner({ variant: 'success', title: 'Report sent', message: 'The Dean and Hall Admin have been notified.' })
      setReportTarget(null)
      setReportRemarks('')
      await load()
    } catch (err) {
      setBanner({ variant: 'error', title: 'Could not send report', message: err.message })
    } finally {
      setSubmitting(false)
    }
  }

  const handleSignOut = () => {
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className="min-h-screen bg-[#F7F9FB] text-[#0F172A] pb-16">
      <PortalHeader
        brandTitle="PSNA Auditorium"
        portalBadge="Technician"
        onBrandClick={() => setSelectedDay(null)}
        userName={currentUser?.name}
        userRole="Technician"
        userAvatarLetter={(currentUser?.name || 'T').charAt(0).toUpperCase()}
        onSignOut={handleSignOut}
        rightActions={<NotificationBell />}
      />

      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 space-y-6">
        <PageHeader
          eyebrow="Technician"
          title="My Assignments"
          description="Events the Hall Admin has assigned to you."
          actions={
            <Button variant="outline" onClick={load} disabled={loading}>
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </Button>
          }
        />

        {banner && (
          <NotificationBanner variant={banner.variant} title={banner.title} message={banner.message} onDismiss={() => setBanner(null)} />
        )}
        {error && <NotificationBanner variant="error" title="Could not load assignments" message={error} />}

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,360px)_1fr] gap-6 items-start">
          <MonthCalendar
            month={month}
            onMonthChange={setMonth}
            eventDays={eventDays}
            selected={selectedDay}
            onSelect={setSelectedDay}
            todayKey={todayKey}
          />

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-[#0F172A]">
                {selectedDay ? prettyDate(selectedDay) : 'Upcoming and recent events'}
              </h2>
              {selectedDay && (
                <button type="button" onClick={() => setSelectedDay(null)} className="text-xs font-semibold text-[#234060] hover:underline">
                  Show all
                </button>
              )}
            </div>

            {!loading && visible.length === 0 ? (
              <EmptyState
                icon={Wrench}
                title={selectedDay ? 'No events on this day' : 'No assignments yet'}
                description="When the Hall Admin assigns you to an event, it appears here."
              />
            ) : (
              visible.map((a) => {
                const canReport = a.dateKey <= todayKey && !a.reported_by_me
                const team = (Array.isArray(a.allocated_technicians) ? a.allocated_technicians : [])
                  .filter((t) => Number(t.id) !== Number(currentUser?.dbId))
                return (
                  <Card key={a.id} className="p-4 sm:p-5 space-y-3">
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#234060]">{prettyDate(a.dateKey)}</p>
                        <h3 className="text-base font-bold text-[#0F172A] mt-0.5">{a.event_name}</h3>
                        <p className="text-sm text-[#475569]">{a.department}</p>
                      </div>
                      {a.reported_by_me ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2.5 py-1">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Reported
                        </span>
                      ) : (
                        <Button
                          variant="destructive-outline"
                          size="sm"
                          disabled={!canReport}
                          title={canReport ? '' : 'You can report on or after the event day'}
                          onClick={() => { setReportTarget(a); setReportRemarks('') }}
                        >
                          <FileWarning className="w-3.5 h-3.5" />
                          <span>Report no-show</span>
                        </Button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm text-[#334155]">
                      <span className="inline-flex items-center gap-2"><MapPin className="w-4 h-4 text-[#64748B]" />{a.auditorium_name}</span>
                      <span className="inline-flex items-center gap-2"><Clock className="w-4 h-4 text-[#64748B]" />{formatTime12h(a.start_time)} – {formatTime12h(a.end_time)}</span>
                      <span className="inline-flex items-center gap-2"><Users className="w-4 h-4 text-[#64748B]" />{a.participant_count} participants</span>
                      {a.booking_staff_name && (
                        <span className="inline-flex items-center gap-2">
                          <Phone className="w-4 h-4 text-[#64748B]" />
                          {a.booking_staff_name}
                          {a.booking_staff_phone && (
                            <a href={`tel:${a.booking_staff_phone}`} className="text-[#234060] font-semibold hover:underline tabular-nums">{a.booking_staff_phone}</a>
                          )}
                        </span>
                      )}
                    </div>
                    {team.length > 0 && (
                      <p className="text-xs text-[#64748B]">Also assigned: {team.map((t) => t.name).join(', ')}</p>
                    )}
                    {a.admin_remarks && <p className="text-xs text-[#64748B]">Hall Admin note: {a.admin_remarks}</p>}
                  </Card>
                )
              })
            )}
          </div>
        </div>
      </main>

      <DialogModal
        open={Boolean(reportTarget)}
        onClose={() => setReportTarget(null)}
        title="Report no-show"
        subtitle={reportTarget ? `${reportTarget.department} · ${reportTarget.event_name}` : ''}
        icon={FileWarning}
        maxWidth="max-w-md"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setReportTarget(null)}>Cancel</Button>
            <Button variant="destructive" onClick={submitReport} disabled={submitting}>
              {submitting ? 'Sending…' : 'Send report'}
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <p className="text-sm text-[#475569]">
            The department did not turn up for this event. The report goes to the Dean and the Hall Admin.
          </p>
          <label htmlFor="report-remarks" className="block text-[13px] font-medium text-[#334155]">Note (optional)</label>
          <textarea
            id="report-remarks"
            rows={3}
            value={reportRemarks}
            onChange={(e) => setReportRemarks(e.target.value)}
            placeholder="e.g. Hall was ready at 9:00, nobody arrived by 10:00"
            className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm outline-none focus:border-[#234060] focus:ring-2 focus:ring-[#234060]/15"
          />
        </div>
      </DialogModal>
    </div>
  )
}
