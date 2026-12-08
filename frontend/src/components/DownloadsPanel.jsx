import { useEffect, useMemo, useState } from 'react'
import { FileSpreadsheet, FileText, Eye, History, FileWarning, RefreshCw } from 'lucide-react'
import api from '../services/api'
import { useBooking } from '../context/BookingContext'
import { DEPARTMENTS } from '../data/departments'
import { Card } from './ui/card'
import { Button } from './ui/button'
import { NotificationBanner } from './ui/feedback'
import { TableContainer, Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from './ui/table'
import { downloadTablePdf, downloadTableXlsx } from '../utils/exportFiles'
import { getUnifiedStatusMeta, formatTime12h } from '../utils/bookingFormatters'

const selectClass =
  'h-10 w-full rounded-xl border border-[#CBD5E1] bg-white px-3 text-sm text-[#0F172A] outline-none focus:border-[#234060] focus:ring-2 focus:ring-[#234060]/15'
const labelClass = 'block text-[12px] font-medium text-[#475569] mb-1'

const PERIODS = [
  { value: 'THIS_MONTH', label: 'This month' },
  { value: 'THIS_YEAR', label: 'This year' },
  { value: 'LAST_YEAR', label: 'Last year' },
  { value: 'ALL', label: 'All time' },
  { value: 'CUSTOM', label: 'Custom dates' },
]

const STATUSES = [
  { value: 'ALL', label: 'All statuses' },
  { value: 'CONFIRMED', label: 'Confirmed' },
  { value: 'PENDING', label: 'Awaiting Dean' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'CANCELLED', label: 'Withdrawn / Cancelled' },
]

const REPORT_STATUS = { SUBMITTED: 'Awaiting Dean', FORWARDED: 'Forwarded', CANCELLED: 'Cancelled by Dean' }

const pad = (n) => String(n).padStart(2, '0')
const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

function resolveRange(period, from, to) {
  const now = new Date()
  if (period === 'THIS_MONTH') return { from: key(new Date(now.getFullYear(), now.getMonth(), 1)), to: key(new Date(now.getFullYear(), now.getMonth() + 1, 0)) }
  if (period === 'THIS_YEAR') return { from: `${now.getFullYear()}-01-01`, to: `${now.getFullYear()}-12-31` }
  if (period === 'LAST_YEAR') return { from: `${now.getFullYear() - 1}-01-01`, to: `${now.getFullYear() - 1}-12-31` }
  if (period === 'CUSTOM') return { from: from || '', to: to || '' }
  return { from: '', to: '' }
}

const prettyDate = (k) => {
  if (!k) return ''
  const d = new Date(`${String(k).slice(0, 10)}T00:00:00`)
  return Number.isNaN(d.getTime()) ? String(k) : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}
const isoDay = (val) => {
  if (!val) return ''
  const s = String(val)
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s
  const d = new Date(s)
  return Number.isNaN(d.getTime()) ? s.slice(0, 10) : key(d)
}
const rangeLabel = ({ from, to }) => (from || to ? `${from ? prettyDate(from) : 'Start'} – ${to ? prettyDate(to) : 'Today'}` : 'All dates')
const normDept = (s) => String(s || '').toLowerCase().replace(/&/g, 'and').replace(/\s+/g, ' ').trim()
const slug = (s) => String(s || 'all').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'all'

const BOOKING_COLUMNS = [
  { key: 'booking_ref', label: 'Ref', width: 22 },
  { key: 'date', label: 'Date', width: 14, preview: true },
  { key: 'time', label: 'Time', width: 20, preview: true },
  { key: 'auditorium_name', label: 'Hall', width: 22, preview: true },
  { key: 'department', label: 'Department', width: 30, preview: true },
  { key: 'event_name', label: 'Event', width: 34, preview: true },
  { key: 'participant_count', label: 'Participants', width: 12 },
  { key: 'staff', label: 'Staff', width: 24, preview: true },
  { key: 'booking_staff_phone', label: 'Staff phone', width: 14 },
  { key: 'status', label: 'Status', width: 16, preview: true },
  { key: 'requested_on', label: 'Requested on', width: 14 },
  { key: 'dean_decided_on', label: 'Dean decided on', width: 15 },
  { key: 'technicians', label: 'Technicians', width: 26, preview: true },
  { key: 'rejection_reason', label: 'Rejection reason', width: 30 },
]

const REPORT_COLUMNS = [
  { key: 'event_date', label: 'Event date', width: 14, preview: true },
  { key: 'auditorium_name', label: 'Hall', width: 22, preview: true },
  { key: 'department', label: 'Department', width: 30, preview: true },
  { key: 'event_name', label: 'Event', width: 32, preview: true },
  { key: 'booking_ref', label: 'Ref', width: 22 },
  { key: 'staff', label: 'Booking staff', width: 24 },
  { key: 'reporter', label: 'Reported by', width: 26, preview: true },
  { key: 'reported_on', label: 'Reported on', width: 14, preview: true },
  { key: 'remarks', label: 'Note', width: 36, preview: true },
  { key: 'status', label: 'Status', width: 14, preview: true },
  { key: 'dean_remarks', label: "Dean's note", width: 30 },
  { key: 'forwarded_on', label: 'Forwarded on', width: 14 },
]

function PeriodFields({ value, onChange }) {
  return (
    <>
      <div>
        <label className={labelClass}>Period</label>
        <select value={value.period} onChange={(e) => onChange({ ...value, period: e.target.value })} className={selectClass} aria-label="Period">
          {PERIODS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
        </select>
      </div>
      {value.period === 'CUSTOM' && (
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className={labelClass}>From</label>
            <input type="date" value={value.from} onChange={(e) => onChange({ ...value, from: e.target.value })} className={`${selectClass} px-2`} />
          </div>
          <div>
            <label className={labelClass}>To</label>
            <input type="date" value={value.to} onChange={(e) => onChange({ ...value, to: e.target.value })} className={`${selectClass} px-2`} />
          </div>
        </div>
      )}
    </>
  )
}

function PreviewTable({ columns, rows, loading, error, emptyText }) {
  const shown = columns.filter((c) => c.preview)
  if (error) return <NotificationBanner variant="error" title="Could not load the preview" message={error} />
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs text-[#64748B]">
        <span>{loading ? 'Loading preview…' : `${rows.length} record${rows.length === 1 ? '' : 's'}`}</span>
        <span>Preview shows the main columns; the files include every column.</span>
      </div>
      <TableContainer className={`max-h-[460px] overflow-y-auto ${loading ? 'opacity-60' : ''}`}>
        <Table>
          <TableHeader className="sticky top-0 z-10">
            <TableRow>
              {shown.map((c) => <TableHead key={c.key}>{c.label}</TableHead>)}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={shown.length} className="text-center text-sm text-[#64748B] py-8">
                  {loading ? 'Loading…' : emptyText}
                </TableCell>
              </TableRow>
            ) : (
              rows.map((r, i) => (
                <TableRow key={r.booking_ref ? `${r.booking_ref}-${r.id || i}` : i}>
                  {shown.map((c) => (
                    <TableCell key={c.key} className={`text-xs ${c.key === 'event_name' || c.key === 'remarks' ? 'max-w-[240px] whitespace-normal' : 'whitespace-nowrap'}`}>
                      {r[c.key] === '' || r[c.key] === null || r[c.key] === undefined ? '—' : String(r[c.key])}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </TableContainer>
    </div>
  )
}

function ActionButtons({ disabled, busy, onPreview, onPdf, onExcel }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" onClick={onPreview} disabled={disabled || Boolean(busy)}>
        <Eye className="w-4 h-4" />
        <span>{busy === 'preview' ? 'Opening…' : 'Preview PDF'}</span>
      </Button>
      <Button variant="primary" onClick={onPdf} disabled={disabled || Boolean(busy)}>
        <FileText className="w-4 h-4" />
        <span>{busy === 'pdf' ? 'Preparing…' : 'Download PDF'}</span>
      </Button>
      <Button variant="outline" onClick={onExcel} disabled={disabled || Boolean(busy)}>
        <FileSpreadsheet className="w-4 h-4" />
        <span>{busy === 'xlsx' ? 'Preparing…' : 'Download Excel'}</span>
      </Button>
    </div>
  )
}

function useFileActions(buildFile, setBanner) {
  const [busy, setBusy] = useState(null)
  const run = async (format) => {
    // The preview tab is opened inside the click so pop-up blockers allow it
    const previewWindow = format === 'preview' ? window.open('', '_blank') : null
    setBusy(format)
    setBanner(null)
    try {
      const file = buildFile()
      if (format === 'xlsx') await downloadTableXlsx(file)
      else await downloadTablePdf({ ...file, previewWindow })
      if (format !== 'preview') {
        setBanner({ variant: 'success', title: 'Download ready', message: `${file.rows.length} record(s) exported.` })
      }
    } catch (err) {
      if (previewWindow) previewWindow.close()
      setBanner({ variant: 'error', title: 'Something went wrong', message: err.message || 'Please try again.' })
    } finally {
      setBusy(null)
    }
  }
  return { busy, run }
}

function HistoryView({ role, currentUser, halls, departmentOptions, setBanner }) {
  const isDepartment = role === 'HOD'
  const [filters, setFilters] = useState({ period: 'THIS_YEAR', from: '', to: '', hall: 'ALL', status: 'ALL', department: 'ALL' })
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const range = resolveRange(filters.period, filters.from, filters.to)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError('')
    const timer = setTimeout(() => {
      api.exports
        .bookings({
          from: range.from,
          to: range.to,
          auditorium_id: filters.hall,
          status: filters.status,
          department: isDepartment ? undefined : filters.department,
        })
        .then((res) => {
          if (cancelled) return
          setRows((res.bookings || []).map((b) => ({
            ...b,
            date: prettyDate(b.event_date),
            time: b.start_time && b.end_time ? `${formatTime12h(b.start_time)} – ${formatTime12h(b.end_time)}` : b.period_slot,
            staff: b.booking_staff_name || '',
            status: getUnifiedStatusMeta(b.status).label,
            requested_on: prettyDate(b.requested_on),
            dean_decided_on: prettyDate(b.dean_decided_on),
            technicians: b.allocated_worker_name || '',
            participant_count: Number(b.participant_count) || '',
          })))
        })
        .catch((err) => { if (!cancelled) setError(err.message || 'Unable to load bookings.') })
        .finally(() => { if (!cancelled) setLoading(false) })
    }, 300)
    return () => { cancelled = true; clearTimeout(timer) }
    // range is derived from filters
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters, isDepartment, reloadKey])

  const scope = isDepartment ? currentUser?.department : filters.department === 'ALL' ? 'All departments' : filters.department
  const hallName = filters.hall === 'ALL' ? 'All halls' : halls.find((h) => String(h.id) === String(filters.hall))?.name || filters.hall
  const buildFile = () => ({
    title: 'Booking History',
    details: [
      `Department: ${scope}`,
      `Period: ${rangeLabel(range)}`,
      `Hall: ${hallName}   ·   Status: ${STATUSES.find((s) => s.value === filters.status)?.label}`,
      `Records: ${rows.length}`,
    ],
    columns: BOOKING_COLUMNS,
    rows,
    fileName: `booking-history-${slug(scope)}-${range.from || 'start'}-to-${range.to || 'today'}`,
    sheetName: 'Booking History',
  })
  const { busy, run } = useFileActions(buildFile, setBanner)
  const set = (k, v) => setFilters((prev) => ({ ...prev, [k]: v }))

  return (
    <Card className="p-5 space-y-4">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-base font-bold text-[#0F172A]">Booking history</h2>
          <p className="text-xs text-[#475569] mt-0.5">
            {isDepartment
              ? `Bookings made by ${currentUser?.department || 'your department'}: dates, halls, events and their status.`
              : 'Bookings across departments with dates, halls, events and their status.'}
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={() => setReloadKey((k) => k + 1)} disabled={loading}>
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </Button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <PeriodFields value={filters} onChange={setFilters} />
        <div>
          <label className={labelClass}>Hall</label>
          <select value={filters.hall} onChange={(e) => set('hall', e.target.value)} className={selectClass} aria-label="Hall">
            <option value="ALL">All halls</option>
            {halls.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
          </select>
        </div>
        <div>
          <label className={labelClass}>Status</label>
          <select value={filters.status} onChange={(e) => set('status', e.target.value)} className={selectClass} aria-label="Status">
            {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </div>
        <div>
          <label className={labelClass}>Department</label>
          {isDepartment ? (
            <input value={currentUser?.department || ''} disabled className={`${selectClass} bg-[#F1F5F9] text-[#475569]`} aria-label="Department" />
          ) : (
            <select value={filters.department} onChange={(e) => set('department', e.target.value)} className={selectClass} aria-label="Department">
              <option value="ALL">All departments</option>
              {departmentOptions.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          )}
        </div>
      </div>
      <PreviewTable columns={BOOKING_COLUMNS} rows={rows} loading={loading} error={error} emptyText="No bookings for these filters." />
      <ActionButtons disabled={loading} busy={busy} onPreview={() => run('preview')} onPdf={() => run('pdf')} onExcel={() => run('xlsx')} />
    </Card>
  )
}

function ReportsView({ role, halls, departmentOptions, setBanner }) {
  const [filters, setFilters] = useState({ period: 'THIS_YEAR', from: '', to: '', hall: 'ALL', department: 'ALL', status: 'ALL' })
  const [all, setAll] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const oversight = role === 'PRINCIPAL' || role === 'MANAGEMENT'
  const range = resolveRange(filters.period, filters.from, filters.to)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError('')
    api.reports
      .list()
      .then((res) => { if (!cancelled) setAll(res.reports || []) })
      .catch((err) => { if (!cancelled) setError(err.message || 'Unable to load reports.') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [reloadKey])

  const selectedHall = filters.hall === 'ALL' ? null : halls.find((h) => String(h.id) === String(filters.hall))?.name
  const rows = useMemo(
    () =>
      all
        .map((r) => ({ ...r, eventKey: isoDay(r.event_date) }))
        .filter((r) => (!range.from || r.eventKey >= range.from) && (!range.to || r.eventKey <= range.to))
        .filter((r) => filters.department === 'ALL' || normDept(r.department) === normDept(filters.department))
        .filter((r) => !selectedHall || r.auditorium_name === selectedHall)
        .filter((r) => filters.status === 'ALL' || r.status === filters.status)
        .map((r) => ({
          ...r,
          event_date: prettyDate(r.eventKey),
          staff: [r.booking_staff_name, r.booking_staff_phone].filter(Boolean).join(' · '),
          reporter: `${r.reporter_name} (${String(r.reporter_role).toUpperCase() === 'ADMIN' ? 'Hall Admin' : 'Technician'})`,
          reported_on: prettyDate(isoDay(r.created_at)),
          status: REPORT_STATUS[r.status] || r.status,
          dean_remarks: r.status === 'CANCELLED' ? r.cancel_reason || '' : r.dean_remarks || '',
          forwarded_on: r.forwarded_at ? prettyDate(isoDay(r.forwarded_at)) : '',
        })),
    [all, range.from, range.to, filters.department, filters.status, selectedHall]
  )

  const buildFile = () => ({
    title: 'No-show Reports',
    details: [
      oversight ? 'Reports forwarded by the Dean' : 'All reports',
      `Period (event date): ${rangeLabel(range)}`,
      `Department: ${filters.department === 'ALL' ? 'All departments' : filters.department}   ·   Hall: ${selectedHall || 'All halls'}`,
      `Records: ${rows.length}`,
    ],
    columns: REPORT_COLUMNS,
    rows,
    fileName: `no-show-reports-${range.from || 'start'}-to-${range.to || 'today'}`,
    sheetName: 'No-show Reports',
  })
  const { busy, run } = useFileActions(buildFile, setBanner)
  const set = (k, v) => setFilters((prev) => ({ ...prev, [k]: v }))

  return (
    <Card className="p-5 space-y-4">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-base font-bold text-[#0F172A]">No-show reports</h2>
          <p className="text-xs text-[#475569] mt-0.5">
            {oversight ? 'Reports the Dean has forwarded.' : 'Reports raised by the Hall Admin and technicians, with their status.'}
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={() => setReloadKey((k) => k + 1)} disabled={loading}>
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </Button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <PeriodFields value={filters} onChange={setFilters} />
        <div>
          <label className={labelClass}>Hall</label>
          <select value={filters.hall} onChange={(e) => set('hall', e.target.value)} className={selectClass} aria-label="Hall">
            <option value="ALL">All halls</option>
            {halls.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
          </select>
        </div>
        <div>
          <label className={labelClass}>Department</label>
          <select value={filters.department} onChange={(e) => set('department', e.target.value)} className={selectClass} aria-label="Department">
            <option value="ALL">All departments</option>
            {departmentOptions.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </div>
        {!oversight && (
          <div>
            <label className={labelClass}>Status</label>
            <select value={filters.status} onChange={(e) => set('status', e.target.value)} className={selectClass} aria-label="Report status">
              <option value="ALL">All statuses</option>
              <option value="SUBMITTED">Awaiting Dean</option>
              <option value="FORWARDED">Forwarded</option>
              <option value="CANCELLED">Cancelled by Dean</option>
            </select>
          </div>
        )}
      </div>
      <PreviewTable columns={REPORT_COLUMNS} rows={rows} loading={loading} error={error} emptyText="No reports for these filters." />
      <ActionButtons disabled={loading} busy={busy} onPreview={() => run('preview')} onPdf={() => run('pdf')} onExcel={() => run('xlsx')} />
    </Card>
  )
}

/**
 * Downloads: booking history (every role except technicians; departments only their own department)
 * and no-show reports (Hall Admin, Dean, Principal, Management). Each has a live preview, PDF preview,
 * and PDF / Excel downloads.
 */
export default function DownloadsPanel() {
  const { currentUser, auditoriumsList, requests } = useBooking()
  const role = String(currentUser?.role || '').toUpperCase()
  const canDownloadReports = ['ADMIN', 'DEAN', 'PRINCIPAL', 'MANAGEMENT'].includes(role)
  const [view, setView] = useState('history')
  const [banner, setBanner] = useState(null)

  const halls = useMemo(() => (auditoriumsList || []).map((a) => ({ id: a.id, name: a.name })), [auditoriumsList])
  // Department names as stored on bookings (they come from each account), plus the standard list
  const departmentOptions = useMemo(() => {
    const merged = new Map()
    ;[...(requests || []).map((r) => r.department).filter(Boolean), ...DEPARTMENTS.map((d) => d.name), 'Principal', 'Management'].forEach((name) => {
      const k = normDept(name)
      if (!merged.has(k)) merged.set(k, name)
    })
    return [...merged.values()].sort((a, b) => a.localeCompare(b))
  }, [requests])

  const choices = [
    { value: 'history', label: 'Booking history', helper: 'Past and upcoming bookings', icon: History },
    ...(canDownloadReports ? [{ value: 'reports', label: 'No-show reports', helper: 'Reports raised by technicians and the Hall Admin', icon: FileWarning }] : []),
  ]

  return (
    <div className="space-y-5">
      {choices.length > 1 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" role="tablist" aria-label="Download type">
          {choices.map((c) => {
            const Icon = c.icon
            const active = view === c.value
            return (
              <button
                key={c.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => { setView(c.value); setBanner(null) }}
                className={`flex items-center gap-3 rounded-2xl border p-4 text-left transition-colors ${
                  active ? 'bg-[#234060] border-[#234060] text-white' : 'bg-white border-[#E2E8F0] text-[#0F172A] hover:border-[#234060]/40'
                }`}
              >
                <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${active ? 'bg-white/15' : 'bg-[#EEF3F8] text-[#234060]'}`}>
                  <Icon className="w-5 h-5" />
                </span>
                <span>
                  <span className="block text-sm font-bold">{c.label}</span>
                  <span className={`block text-xs ${active ? 'text-slate-200' : 'text-[#64748B]'}`}>{c.helper}</span>
                </span>
              </button>
            )
          })}
        </div>
      )}

      {banner && (
        <NotificationBanner variant={banner.variant} title={banner.title} message={banner.message} onDismiss={() => setBanner(null)} />
      )}

      {view === 'history' || !canDownloadReports ? (
        <HistoryView role={role} currentUser={currentUser} halls={halls} departmentOptions={departmentOptions} setBanner={setBanner} />
      ) : (
        <ReportsView role={role} halls={halls} departmentOptions={departmentOptions} setBanner={setBanner} />
      )}
    </div>
  )
}
