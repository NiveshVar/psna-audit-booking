import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  LayoutDashboard,
  CalendarPlus,
  CalendarDays,
  ListChecks,
  FileWarning,
  Search,
  RefreshCw,
  ClipboardList,
  Download,
} from 'lucide-react'
import { useBooking } from '../context/BookingContext'
import { PortalHeader, PageHeader } from './ui/app-shell'
import { Card } from './ui/card'
import { Button } from './ui/button'
import { MetricCard } from './ui/stat-card'
import { SegmentedTabs } from './ui/tabs'
import { StatusBadge } from './ui/badge'
import { EmptyState, NotificationBanner } from './ui/feedback'
import { TableContainer, Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from './ui/table'
import NotificationBell from './NotificationBell'
import { LetterButton, LETTER_HELP } from './ui/letter-button'
import ReportsPanel from './ReportsPanel'
import DownloadsPanel from './DownloadsPanel'
import { getUnifiedStatusMeta, formatTime12h } from '../utils/bookingFormatters'

const STATUS_FILTERS = [
  { value: 'ALL', label: 'All statuses' },
  { value: 'PENDING', label: 'Awaiting Dean' },
  { value: 'CONFIRMED', label: 'Confirmed' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'CANCELLED', label: 'Withdrawn / Cancelled' },
]

const PERIODS = [
  { value: 'MONTH', label: 'This month' },
  { value: 'YEAR', label: 'This year' },
  { value: 'ALL', label: 'All time' },
]

const selectClass =
  'h-10 rounded-xl border border-[#CBD5E1] bg-white px-3 text-sm text-[#0F172A] outline-none focus:border-[#234060] focus:ring-2 focus:ring-[#234060]/15'

// Group raw statuses into the four buckets used for counting and filtering
function statusBucket(r) {
  const s = String(r.rawStatus || '').toUpperCase()
  if (s === 'CONFIRMED') return 'CONFIRMED'
  if (s === 'CANCELLED') return 'CANCELLED'
  if (s.includes('REJECT')) return 'REJECTED'
  return 'PENDING'
}

function formatDate(dateStr) {
  if (!dateStr) return '—'
  const d = new Date(`${dateStr}T00:00:00`)
  return Number.isNaN(d.getTime())
    ? dateStr
    : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

function timeRange(r) {
  if (r.startTime && r.endTime) return `${formatTime12h(r.startTime)} – ${formatTime12h(r.endTime)}`
  return r.periodName || r.period || '—'
}

function countBy(list, keyFn) {
  const map = new Map()
  list.forEach((r) => {
    const key = keyFn(r) || '—'
    const row = map.get(key) || { key, total: 0, CONFIRMED: 0, PENDING: 0, REJECTED: 0, CANCELLED: 0 }
    row.total += 1
    row[statusBucket(r)] += 1
    map.set(key, row)
  })
  return [...map.values()].sort((a, b) => b.total - a.total || a.key.localeCompare(b.key))
}

function StatusCell({ request }) {
  const meta = getUnifiedStatusMeta(request.rawStatus || request.overallStatus)
  return <StatusBadge status={meta.statusKey} labelOverride={meta.label} />
}

function CountTable({ title, rows, firstColumn }) {
  return (
    <Card className="p-5 space-y-3">
      <h3 className="text-sm font-bold text-[#0F172A]">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-sm text-[#64748B]">No bookings in this period.</p>
      ) : (
        <TableContainer>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{firstColumn}</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="text-right">Confirmed</TableHead>
                <TableHead className="text-right">Awaiting</TableHead>
                <TableHead className="text-right">Rejected</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.key}>
                  <TableCell className="font-medium text-[#0F172A]">{row.key}</TableCell>
                  <TableCell className="text-right tabular-nums font-semibold">{row.total}</TableCell>
                  <TableCell className="text-right tabular-nums">{row.CONFIRMED}</TableCell>
                  <TableCell className="text-right tabular-nums">{row.PENDING}</TableCell>
                  <TableCell className="text-right tabular-nums">{row.REJECTED}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </Card>
  )
}

export default function OversightDashboard() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { currentUser, requests, logout, refreshRequests, cancelHodBooking } = useBooking()

  const tab = ['overview', 'all', 'mine', 'reports', 'downloads'].includes(searchParams.get('tab'))
    ? searchParams.get('tab')
    : 'overview'
  const setTab = (value) => setSearchParams(value === 'overview' ? {} : { tab: value }, { replace: true })

  const [period, setPeriod] = useState('MONTH')
  const [filters, setFilters] = useState({ search: '', department: 'ALL', hall: 'ALL', status: 'ALL', from: '', to: '' })
  const [banner, setBanner] = useState(null)
  const [refreshing, setRefreshing] = useState(false)

  const roleLabel = currentUser?.role === 'MANAGEMENT' ? 'Management' : 'Principal'

  // De-duplicated list of every booking (the sync merges "all" and "mine")
  const allBookings = useMemo(() => {
    const seen = new Map()
    requests.forEach((r) => {
      const key = r.dbId ?? r.id
      if (!seen.has(key)) seen.set(key, r)
    })
    return [...seen.values()].sort((a, b) => String(b.date).localeCompare(String(a.date)))
  }, [requests])

  const myBookings = useMemo(
    () => allBookings.filter((r) => currentUser?.dbId && Number(r.requesterId) === Number(currentUser.dbId)),
    [allBookings, currentUser?.dbId]
  )

  const periodBookings = useMemo(() => {
    if (period === 'ALL') return allBookings
    const now = new Date()
    const prefix = period === 'YEAR'
      ? String(now.getFullYear())
      : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
    return allBookings.filter((r) => String(r.date || '').startsWith(prefix))
  }, [allBookings, period])

  const metrics = useMemo(() => {
    const m = { total: periodBookings.length, CONFIRMED: 0, PENDING: 0, REJECTED: 0, CANCELLED: 0 }
    periodBookings.forEach((r) => { m[statusBucket(r)] += 1 })
    return m
  }, [periodBookings])

  const departments = useMemo(
    () => [...new Set(allBookings.map((r) => r.department).filter(Boolean))].sort(),
    [allBookings]
  )
  const halls = useMemo(
    () => [...new Set(allBookings.map((r) => r.auditoriumName).filter(Boolean))].sort(),
    [allBookings]
  )

  const filteredBookings = useMemo(() => {
    const q = filters.search.trim().toLowerCase()
    return allBookings.filter((r) => {
      if (filters.department !== 'ALL' && r.department !== filters.department) return false
      if (filters.hall !== 'ALL' && r.auditoriumName !== filters.hall) return false
      if (filters.status !== 'ALL' && statusBucket(r) !== filters.status) return false
      if (filters.from && String(r.date) < filters.from) return false
      if (filters.to && String(r.date) > filters.to) return false
      if (q) {
        const hay = [r.eventName, r.department, r.auditoriumName, r.bookingStaffName, r.bookingRef]
          .filter(Boolean).join(' ').toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [allBookings, filters])

  const handleRefresh = async () => {
    setRefreshing(true)
    try { await refreshRequests(currentUser) } finally { setRefreshing(false) }
  }

  const handleWithdraw = async (request) => {
    if (!window.confirm(`Withdraw the request for "${request.eventName}" on ${formatDate(request.date)}?`)) return
    try {
      await cancelHodBooking(request.id, 'Withdrawn by requester.')
      setBanner({ variant: 'success', title: 'Request withdrawn', message: `${request.eventName} has been withdrawn.` })
    } catch (err) {
      setBanner({ variant: 'error', title: 'Could not withdraw', message: err.message })
    }
  }

  const handleSignOut = () => {
    logout()
    navigate('/login', { replace: true })
  }

  const setFilter = (key, value) => setFilters((prev) => ({ ...prev, [key]: value }))

  const tabItems = [
    { value: 'overview', label: 'Overview', icon: LayoutDashboard },
    { value: 'all', label: 'All Bookings', icon: ListChecks, count: allBookings.length },
    { value: 'mine', label: 'My Bookings', icon: ClipboardList, count: myBookings.length },
    { value: 'reports', label: 'Reports', icon: FileWarning },
    { value: 'downloads', label: 'Downloads', icon: Download },
  ]

  return (
    <div className="min-h-screen bg-[#F7F9FB] text-[#0F172A] pb-16">
      <PortalHeader
        brandTitle="PSNA Auditorium"
        portalBadge={roleLabel}
        onBrandClick={() => setTab('overview')}
        navItems={[
          { key: 'overview', label: 'Overview', icon: LayoutDashboard, active: true, onClick: () => setTab('overview') },
          { key: 'book', label: 'Book a Hall', icon: CalendarPlus, onClick: () => navigate('/booking') },
          { key: 'calendar', label: 'Calendar', icon: CalendarDays, onClick: () => navigate('/overall-booking') },
        ]}
        userName={currentUser?.name}
        userRole={roleLabel}
        userAvatarLetter={(currentUser?.name || roleLabel).charAt(0).toUpperCase()}
        onSignOut={handleSignOut}
        rightActions={<NotificationBell />}
      />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 space-y-6">
        <PageHeader
          eyebrow={roleLabel}
          title="Auditorium Bookings"
          description="All bookings across departments, with counts and filters."
          actions={
            <>
              <Button variant="outline" onClick={handleRefresh} disabled={refreshing}>
                <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </Button>
              <Button variant="primary" onClick={() => navigate('/booking')}>
                <CalendarPlus className="w-4 h-4" />
                <span>Book a Hall</span>
              </Button>
            </>
          }
        />

        {banner && (
          <NotificationBanner
            variant={banner.variant}
            title={banner.title}
            message={banner.message}
            onDismiss={() => setBanner(null)}
          />
        )}

        <SegmentedTabs items={tabItems} value={tab} onChange={setTab} />

        {tab === 'overview' && (
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <h2 className="text-base font-bold text-[#0F172A]">Summary</h2>
              <select value={period} onChange={(e) => setPeriod(e.target.value)} className={selectClass} aria-label="Period">
                {PERIODS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              <MetricCard accent label="Total bookings" value={metrics.total} helper={PERIODS.find((p) => p.value === period)?.label} />
              <MetricCard label="Confirmed" value={metrics.CONFIRMED} helper="Approved by the Dean" />
              <MetricCard label="Awaiting Dean" value={metrics.PENDING} helper="Not yet decided" />
              <MetricCard label="Rejected / Withdrawn" value={metrics.REJECTED + metrics.CANCELLED} helper="Not going ahead" />
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <CountTable title="Bookings by department" firstColumn="Department" rows={countBy(periodBookings, (r) => r.department)} />
              <CountTable title="Bookings by hall" firstColumn="Hall" rows={countBy(periodBookings, (r) => r.auditoriumName)} />
            </div>
          </div>
        )}

        {tab === 'all' && (
          <Card className="p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
              <div className="relative lg:col-span-2">
                <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={filters.search}
                  onChange={(e) => setFilter('search', e.target.value)}
                  placeholder="Search event, department, staff…"
                  className={`${selectClass} w-full pl-9`}
                />
              </div>
              <select value={filters.department} onChange={(e) => setFilter('department', e.target.value)} className={selectClass} aria-label="Department">
                <option value="ALL">All departments</option>
                {departments.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
              <select value={filters.hall} onChange={(e) => setFilter('hall', e.target.value)} className={selectClass} aria-label="Hall">
                <option value="ALL">All halls</option>
                {halls.map((h) => <option key={h} value={h}>{h}</option>)}
              </select>
              <select value={filters.status} onChange={(e) => setFilter('status', e.target.value)} className={selectClass} aria-label="Status">
                {STATUS_FILTERS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input type="date" value={filters.from} onChange={(e) => setFilter('from', e.target.value)} className={`${selectClass} px-2`} aria-label="From date" />
                <input type="date" value={filters.to} onChange={(e) => setFilter('to', e.target.value)} className={`${selectClass} px-2`} aria-label="To date" />
              </div>
            </div>
            <p className="text-xs text-[#64748B]">{filteredBookings.length} of {allBookings.length} bookings</p>
            {filteredBookings.length === 0 ? (
              <EmptyState icon={ListChecks} title="No bookings match these filters" />
            ) : (
              <TableContainer>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Hall</TableHead>
                      <TableHead>Department</TableHead>
                      <TableHead>Event</TableHead>
                      <TableHead>Time</TableHead>
                      <TableHead>Staff</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead title={LETTER_HELP}>Signed letter</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredBookings.map((r) => (
                      <TableRow key={r.dbId ?? r.id}>
                        <TableCell className="whitespace-nowrap tabular-nums">{formatDate(r.date)}</TableCell>
                        <TableCell className="whitespace-nowrap">{r.auditoriumName}</TableCell>
                        <TableCell className="whitespace-nowrap font-medium text-[#0F172A]">{r.department}</TableCell>
                        <TableCell className="max-w-[220px] truncate" title={r.eventName}>{r.eventName}</TableCell>
                        <TableCell className="whitespace-nowrap text-xs">{timeRange(r)}</TableCell>
                        <TableCell className="whitespace-nowrap text-xs">
                          {r.bookingStaffName || '—'}
                          {r.bookingStaffPhone && <span className="block text-[#64748B] tabular-nums">{r.bookingStaffPhone}</span>}
                        </TableCell>
                        <TableCell className="whitespace-nowrap"><StatusCell request={r} /></TableCell>
                        <TableCell className="whitespace-nowrap"><LetterButton request={r} /></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </Card>
        )}

        {tab === 'mine' && (
          <Card className="p-5 space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <h2 className="text-base font-bold text-[#0F172A]">My booking requests</h2>
              <Button variant="primary" size="sm" onClick={() => navigate('/booking')}>
                <CalendarPlus className="w-3.5 h-3.5" />
                <span>Book a Hall</span>
              </Button>
            </div>
            {myBookings.length === 0 ? (
              <EmptyState
                icon={ClipboardList}
                title="No requests yet"
                description="Requests you make go to the Dean for approval."
              />
            ) : (
              <TableContainer>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Hall</TableHead>
                      <TableHead>Event</TableHead>
                      <TableHead>Time</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {myBookings.map((r) => (
                      <TableRow key={r.dbId ?? r.id}>
                        <TableCell className="whitespace-nowrap tabular-nums">{formatDate(r.date)}</TableCell>
                        <TableCell className="whitespace-nowrap">{r.auditoriumName}</TableCell>
                        <TableCell className="max-w-[240px] truncate" title={r.eventName}>{r.eventName}</TableCell>
                        <TableCell className="whitespace-nowrap text-xs">{timeRange(r)}</TableCell>
                        <TableCell className="whitespace-nowrap">
                          <StatusCell request={r} />
                          {r.rejectionReason && statusBucket(r) === 'REJECTED' && (
                            <span className="block text-xs text-red-700 mt-1 max-w-[220px]">{r.rejectionReason}</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          {statusBucket(r) === 'PENDING' ? (
                            <Button variant="destructive-outline" size="xs" onClick={() => handleWithdraw(r)}>Withdraw</Button>
                          ) : (
                            <span className="text-xs text-[#94A3B8]">—</span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </Card>
        )}

        {tab === 'reports' && <ReportsPanel audience="oversight" />}

        {tab === 'downloads' && <DownloadsPanel />}
      </main>
    </div>
  )
}
