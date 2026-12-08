import { useCallback, useEffect, useState } from 'react'
import { FileWarning, Send, RefreshCw, XCircle, ChevronRight, Phone } from 'lucide-react'
import api from '../services/api'
import { Card } from './ui/card'
import { Button } from './ui/button'
import { Badge } from './ui/badge'
import { EmptyState, NotificationBanner } from './ui/feedback'
import { DialogModal } from './ui/sheet'
import { formatTime12h } from '../utils/bookingFormatters'

function formatDay(val) {
  if (!val) return ''
  const d = new Date(val)
  return Number.isNaN(d.getTime())
    ? String(val).slice(0, 10)
    : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

function formatDateTime(val) {
  if (!val) return ''
  const d = new Date(val)
  return Number.isNaN(d.getTime())
    ? String(val)
    : d.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
}

const reporterLabel = (role) => (String(role).toUpperCase() === 'ADMIN' ? 'Hall Admin' : 'Technician')

function StatusPill({ report }) {
  if (report.status === 'FORWARDED') return <Badge variant="emerald">Forwarded</Badge>
  if (report.status === 'CANCELLED') return <Badge variant="slate">Cancelled by Dean</Badge>
  return <Badge variant="amber">Awaiting Dean</Badge>
}

function DetailRow({ label, children }) {
  return (
    <div className="grid grid-cols-[120px_1fr] gap-3 py-2 border-b border-[#EDF2F7] last:border-b-0 text-sm">
      <span className="text-[#64748B]">{label}</span>
      <span className="text-[#0F172A] break-words">{children}</span>
    </div>
  )
}

const DESCRIPTIONS = {
  dean: 'Raised by the Hall Admin or technicians. Open a report to forward it to the Principal and Management, or cancel it.',
  admin: 'Raised by you or the technicians. The Dean reviews each one.',
  oversight: 'Reports the Dean has verified and forwarded.',
}

/**
 * No-show reports. audience: 'dean' (can forward or cancel), 'admin' (read-only, sees all),
 * 'oversight' (Principal / Management: forwarded reports only, read-only).
 */
export default function ReportsPanel({ audience = 'admin', canForward, refreshKey = 0 }) {
  const isDean = audience === 'dean' || canForward === true
  const [reports, setReports] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [banner, setBanner] = useState(null)
  const [selected, setSelected] = useState(null)
  const [action, setAction] = useState(null) // 'forward' | 'cancel'
  const [note, setNote] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await api.reports.list()
      setReports(res.reports || [])
    } catch (err) {
      setError(err.message || 'Could not load reports.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load, refreshKey])

  const closeAll = () => {
    setSelected(null)
    setAction(null)
    setNote('')
  }

  const submitAction = async () => {
    if (!selected || !action) return
    setSubmitting(true)
    try {
      if (action === 'forward') {
        await api.reports.forward(selected.id, note.trim())
        setBanner({ variant: 'success', title: 'Report forwarded', message: 'The Principal and Management can now read it.' })
      } else {
        await api.reports.cancel(selected.id, note.trim())
        setBanner({ variant: 'success', title: 'Report cancelled', message: 'It will not be sent to the Principal or Management.' })
      }
      closeAll()
      await load()
    } catch (err) {
      setBanner({ variant: 'error', title: action === 'forward' ? 'Could not forward' : 'Could not cancel', message: err.message })
    } finally {
      setSubmitting(false)
    }
  }

  const pendingCount = reports.filter((r) => r.status === 'SUBMITTED').length

  return (
    <Card className="p-5 space-y-4">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-base font-bold text-[#0F172A]">
            No-show reports{isDean && pendingCount > 0 ? ` · ${pendingCount} awaiting you` : ''}
          </h2>
          <p className="text-xs text-[#475569] mt-0.5">{DESCRIPTIONS[isDean ? 'dean' : audience] || DESCRIPTIONS.admin}</p>
        </div>
        <Button variant="outline" size="sm" onClick={load} disabled={loading}>
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </Button>
      </div>

      {banner && (
        <NotificationBanner variant={banner.variant} title={banner.title} message={banner.message} onDismiss={() => setBanner(null)} />
      )}
      {error && <NotificationBanner variant="error" title="Could not load reports" message={error} />}

      {!loading && reports.length === 0 ? (
        <EmptyState
          icon={FileWarning}
          title="No reports"
          description={audience === 'oversight' ? 'Reports appear here after the Dean forwards them.' : 'No-show reports will appear here.'}
        />
      ) : (
        <ul className="space-y-2.5">
          {reports.map((rep) => (
            <li key={rep.id}>
              <button
                type="button"
                onClick={() => { setSelected(rep); setAction(null); setNote('') }}
                className="w-full text-left rounded-xl border border-[#E2E8F0] bg-white p-4 hover:border-[#234060]/40 hover:bg-[#F7F9FB] transition-colors flex items-start gap-3"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <p className="text-sm font-bold text-[#0F172A]">
                      {rep.department} did not attend “{rep.event_name}”
                    </p>
                    <StatusPill report={rep} />
                  </div>
                  <p className="text-xs text-[#475569]">
                    {rep.auditorium_name} · {formatDay(rep.event_date)} · Reported by {rep.reporter_name} ({reporterLabel(rep.reporter_role)})
                  </p>
                  {rep.remarks && <p className="text-xs text-[#64748B] truncate">“{rep.remarks}”</p>}
                </div>
                <ChevronRight className="w-4 h-4 text-[#94A3B8] shrink-0 mt-1" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {/* Full report */}
      <DialogModal
        open={Boolean(selected) && !action}
        onClose={closeAll}
        title="No-show report"
        subtitle={selected ? `${selected.booking_ref} · ${selected.department}` : ''}
        icon={FileWarning}
        maxWidth="max-w-lg"
        footer={
          selected && isDean && selected.status === 'SUBMITTED' ? (
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="destructive-outline" onClick={() => { setAction('cancel'); setNote('') }}>
                <XCircle className="w-4 h-4" />
                <span>Cancel report</span>
              </Button>
              <Button variant="primary" onClick={() => { setAction('forward'); setNote('') }}>
                <Send className="w-4 h-4" />
                <span>Forward to Principal & Management</span>
              </Button>
            </div>
          ) : (
            <div className="flex justify-end">
              <Button variant="ghost" onClick={closeAll}>Close</Button>
            </div>
          )
        }
      >
        {selected && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-semibold text-[#0F172A]">{selected.event_name}</p>
              <StatusPill report={selected} />
            </div>
            <div className="rounded-xl border border-[#E2E8F0] px-4">
              <DetailRow label="Department">{selected.department}</DetailRow>
              <DetailRow label="Hall">{selected.auditorium_name}</DetailRow>
              <DetailRow label="Date">{formatDay(selected.event_date)}</DetailRow>
              <DetailRow label="Time">
                {selected.start_time && selected.end_time
                  ? `${formatTime12h(selected.start_time)} – ${formatTime12h(selected.end_time)}`
                  : selected.period_slot}
              </DetailRow>
              {selected.participant_count ? <DetailRow label="Participants">{selected.participant_count}</DetailRow> : null}
              {selected.booking_staff_name && (
                <DetailRow label="Booking staff">
                  {selected.booking_staff_name}
                  {selected.booking_staff_phone && (
                    <a href={`tel:${selected.booking_staff_phone}`} className="ml-2 inline-flex items-center gap-1 text-[#234060] font-semibold hover:underline">
                      <Phone className="w-3.5 h-3.5" />{selected.booking_staff_phone}
                    </a>
                  )}
                </DetailRow>
              )}
            </div>

            <div className="rounded-xl border border-[#E2E8F0] bg-[#F7F9FB] p-4 space-y-1.5">
              <p className="text-xs font-semibold text-[#475569]">
                Reported by {selected.reporter_name} ({reporterLabel(selected.reporter_role)}) · {formatDateTime(selected.created_at)}
              </p>
              <p className="text-sm text-[#0F172A] whitespace-pre-wrap">{selected.remarks || 'No note was added.'}</p>
            </div>

            {selected.status === 'FORWARDED' && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-1.5">
                <p className="text-xs font-semibold text-emerald-800">
                  Forwarded by {selected.forwarded_by_name || 'the Dean'} · {formatDateTime(selected.forwarded_at)}
                </p>
                <p className="text-sm text-emerald-900 whitespace-pre-wrap">{selected.dean_remarks || 'No note from the Dean.'}</p>
              </div>
            )}
            {selected.status === 'CANCELLED' && (
              <div className="rounded-xl border border-[#E2E8F0] bg-[#F1F5F9] p-4 space-y-1.5">
                <p className="text-xs font-semibold text-[#475569]">
                  Cancelled by {selected.cancelled_by_name || 'the Dean'} · {formatDateTime(selected.cancelled_at)}
                </p>
                <p className="text-sm text-[#334155] whitespace-pre-wrap">{selected.cancel_reason || 'No reason given.'}</p>
              </div>
            )}
          </div>
        )}
      </DialogModal>

      {/* Confirmation step for forward / cancel */}
      <DialogModal
        open={Boolean(selected) && Boolean(action)}
        onClose={() => setAction(null)}
        title={action === 'cancel' ? 'Cancel this report?' : 'Forward this report?'}
        subtitle={selected ? `${selected.department} · ${selected.event_name}` : ''}
        icon={action === 'cancel' ? XCircle : Send}
        maxWidth="max-w-md"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setAction(null)} disabled={submitting}>Back</Button>
            <Button variant={action === 'cancel' ? 'destructive' : 'primary'} onClick={submitAction} disabled={submitting}>
              {submitting ? 'Saving…' : action === 'cancel' ? 'Yes, cancel report' : 'Yes, forward'}
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <p className="text-sm text-[#475569]">
            {action === 'cancel'
              ? 'The report will be closed and not sent to the Principal or Management. The person who raised it will be notified. This cannot be undone.'
              : 'The Principal and Management will be notified and can read this report. This cannot be undone.'}
          </p>
          <label htmlFor="report-action-note" className="block text-[13px] font-medium text-[#334155]">
            {action === 'cancel' ? 'Reason (optional)' : 'Your note (optional)'}
          </label>
          <textarea
            id="report-action-note"
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={action === 'cancel' ? 'e.g. The department informed us in advance' : 'e.g. Verified with the department'}
            className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm outline-none focus:border-[#234060] focus:ring-2 focus:ring-[#234060]/15"
          />
        </div>
      </DialogModal>
    </Card>
  )
}
