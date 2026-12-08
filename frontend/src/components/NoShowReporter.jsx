import { useMemo, useState } from 'react'
import { FileWarning } from 'lucide-react'
import api from '../services/api'
import { Card } from './ui/card'
import { Button } from './ui/button'
import { EmptyState, NotificationBanner } from './ui/feedback'
import { DialogModal } from './ui/sheet'
import { formatTime12h } from '../utils/bookingFormatters'

const DAYS_BACK = 30

function dateKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function prettyDate(key) {
  const d = new Date(`${key}T00:00:00`)
  return Number.isNaN(d.getTime()) ? key : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

/**
 * Hall Admin: confirmed events from the last 30 days (up to today) that can be reported as a no-show.
 */
export default function NoShowReporter({ requests = [], onReported }) {
  const [target, setTarget] = useState(null)
  const [remarks, setRemarks] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [banner, setBanner] = useState(null)
  const [reportedIds, setReportedIds] = useState(() => new Set())

  const recent = useMemo(() => {
    const today = new Date()
    const from = new Date(today)
    from.setDate(from.getDate() - DAYS_BACK)
    const todayKey = dateKey(today)
    const fromKey = dateKey(from)
    return requests
      .filter((r) => r.rawStatus === 'CONFIRMED' && r.date && r.date <= todayKey && r.date >= fromKey)
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))
  }, [requests])

  const submit = async () => {
    if (!target) return
    setSubmitting(true)
    try {
      await api.reports.create(target.dbId, remarks.trim())
      setReportedIds((prev) => new Set(prev).add(target.dbId))
      setBanner({ variant: 'success', title: 'Report sent', message: 'The Dean has been notified.' })
      setTarget(null)
      setRemarks('')
      onReported?.()
    } catch (err) {
      if (/already reported/i.test(err.message || '')) {
        setReportedIds((prev) => new Set(prev).add(target.dbId))
      }
      setBanner({ variant: 'error', title: 'Could not send report', message: err.message })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Card className="p-5 space-y-4">
      <div>
        <h2 className="text-base font-bold text-[#0F172A]">Report a no-show</h2>
        <p className="text-xs text-[#475569] mt-0.5">
          Confirmed events from the last {DAYS_BACK} days. Report one if the department did not turn up.
        </p>
      </div>
      {banner && (
        <NotificationBanner variant={banner.variant} title={banner.title} message={banner.message} onDismiss={() => setBanner(null)} />
      )}
      {recent.length === 0 ? (
        <EmptyState icon={FileWarning} title="No recent events" description="Confirmed events appear here on and after their date." />
      ) : (
        <ul className="divide-y divide-[#EDF2F7] rounded-xl border border-[#E2E8F0] bg-white">
          {recent.map((r) => (
            <li key={r.dbId} className="flex items-center justify-between gap-3 px-4 py-3 flex-wrap">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#0F172A]">{r.department} · {r.eventName}</p>
                <p className="text-xs text-[#475569]">
                  {prettyDate(r.date)} · {r.auditoriumName}
                  {r.startTime && r.endTime ? ` · ${formatTime12h(r.startTime)} – ${formatTime12h(r.endTime)}` : ''}
                </p>
              </div>
              {reportedIds.has(r.dbId) ? (
                <span className="text-xs font-semibold text-emerald-700">Reported</span>
              ) : (
                <Button variant="destructive-outline" size="sm" onClick={() => { setTarget(r); setRemarks('') }}>
                  <FileWarning className="w-3.5 h-3.5" />
                  <span>Report no-show</span>
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      <DialogModal
        open={Boolean(target)}
        onClose={() => setTarget(null)}
        title="Report no-show"
        subtitle={target ? `${target.department} · ${target.eventName}` : ''}
        icon={FileWarning}
        maxWidth="max-w-md"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setTarget(null)}>Cancel</Button>
            <Button variant="destructive" onClick={submit} disabled={submitting}>
              {submitting ? 'Sending…' : 'Send report'}
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <p className="text-sm text-[#475569]">The report goes to the Dean, who can forward it to the Principal and Management.</p>
          <label htmlFor="admin-report-remarks" className="block text-[13px] font-medium text-[#334155]">Note (optional)</label>
          <textarea
            id="admin-report-remarks"
            rows={3}
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder="e.g. Hall and technicians were ready; nobody arrived"
            className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm outline-none focus:border-[#234060] focus:ring-2 focus:ring-[#234060]/15"
          />
        </div>
      </DialogModal>
    </Card>
  )
}
