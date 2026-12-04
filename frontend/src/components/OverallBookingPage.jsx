import { useState, useEffect, useMemo } from 'react'
import Navbar from './Navbar'
import { useBooking } from '../context/BookingContext'
import api, { getAuthToken, getTokenRole } from '../services/api'
import { HALLS } from '../data/halls'
import { DEPARTMENTS, formatDepartmentLabel } from '../data/departments'
import { REQUEST_STATUS } from '../data/mockData'
import {
  getSlotTimes,
  formatDisplayDate,
  formatTime12h,
  getUnifiedStatusMeta,
} from '../utils/bookingFormatters'
import DatePicker from './DatePicker'
import {
  Building2,
  Search,
  RefreshCw,
  LayoutGrid,
  Table as TableIcon,
  Eye,
  Calendar,
  FileText,
  X,
  Lock,
} from 'lucide-react'
import { Button } from './ui/button'
import { Card, CardContent } from './ui/card'
import { Badge, StatusBadge } from './ui/badge'
import { SegmentedTabs } from './ui/tabs'
import { DialogModal } from './ui/sheet'
import {
  TableContainer,
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from './ui/table'
import { PageHeader } from './ui/app-shell'
import { NotificationBanner, EmptyState } from './ui/feedback'
import { PhoneLink } from './ui/phone-link'

function getStatusConfig(rawStatus) {
  return getUnifiedStatusMeta(rawStatus)
}

export default function OverallBookingPage() {
  const { currentUser, requests: contextRequests, auditoriumsList, refreshRequests } = useBooking()
  const hallsSource = auditoriumsList?.length ? auditoriumsList : HALLS

  const tokenRole = getTokenRole(getAuthToken())
  const userRole = String(currentUser?.role || '').toUpperCase().trim()
  const canFetchOverallApi =
    Boolean(tokenRole) &&
    ['HOD', 'ADMIN', 'AUDITORIUM HEAD'].includes(tokenRole) &&
    ['HOD', 'ADMIN', 'AUDITORIUM HEAD'].includes(userRole) &&
    (tokenRole === userRole || (userRole === 'AUDITORIUM HEAD' && tokenRole === 'ADMIN'))

  const mapContextRequestsToDbShape = (list) =>
    (list || []).map((r) => ({
      id: r.dbId || r.id,
      booking_ref: r.bookingRef || r.id,
      event_name: r.eventName,
      department: r.department,
      hod_name: r.hodName,
      auditorium_name: r.auditoriumName,
      event_date: r.date,
      start_time:
        r.startTime ||
        (r.period === 'FN' || r.period === 'FULL_DAY' ? '09:00:00' : '14:00:00'),
      end_time: r.endTime || (r.period === 'FN' ? '13:00:00' : '17:30:00'),
      period_slot: r.period,
      booking_staff_name: r.bookingStaffName,
      booking_staff_phone: r.bookingStaffPhone,
      status: r.rawStatus || r.overallStatus,
      poster_url: r.posterUrl,
      event_purpose: r.purpose,
      participant_count: r.expectedParticipants,
    }))

  const [dbBookings, setDbBookings] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  // Filters state
  const [searchHod, setSearchHod] = useState('')
  const [searchDept, setSearchDept] = useState('ALL')
  const [searchEvent, setSearchEvent] = useState('')
  const [filterAuditorium, setFilterAuditorium] = useState('ALL')
  const [filterDate, setFilterDate] = useState('')
  const [filterStatus, setFilterStatus] = useState('ALL')
  const [activeDateTab, setActiveDateTab] = useState('ALL') // 'ALL' | 'TODAY' | 'UPCOMING' | 'PAST'
  const [viewMode, setViewMode] = useState('cards') // 'cards' | 'table'

  const [selectedBooking, setSelectedBooking] = useState(null)

  const fetchOverallBookings = async (forceRefresh = false) => {
    setLoading(true)
    setError(null)
    try {
      if (canFetchOverallApi) {
        const res = await api.bookings.getOverallBookings()
        if (res && res.bookings) {
          setDbBookings(res.bookings)
        } else {
          setDbBookings([])
        }
      } else {
        if (forceRefresh && refreshRequests) {
          await refreshRequests()
        }
        setDbBookings(mapContextRequestsToDbShape(contextRequests))
      }
    } catch (err) {
      console.warn('[OverallBookingPage] Backend fetch notice:', err.message)
      if (contextRequests && contextRequests.length > 0) {
        setDbBookings(mapContextRequestsToDbShape(contextRequests))
      } else {
        setError('Unable to load bookings at this time.')
      }
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchOverallBookings(false)
  }, [canFetchOverallApi])

  useEffect(() => {
    if (!canFetchOverallApi && Array.isArray(contextRequests)) {
      setDbBookings(mapContextRequestsToDbShape(contextRequests))
      setLoading(false)
    }
  }, [canFetchOverallApi, contextRequests])

  const normalizedBookings = useMemo(() => {
    return dbBookings.map((b) => {
      const dbDate = b.event_date ? String(b.event_date).slice(0, 10) : ''
      const period =
        b.period_slot || (b.start_time && String(b.start_time).startsWith('09') ? 'FN' : 'AN')
      const slotInfo = getSlotTimes(period, b.start_time, b.end_time)
      const statusConfig = getStatusConfig(b.status)

      return {
        raw: b,
        id: b.booking_ref || (b.id ? `REQ-${b.id}` : 'N/A'),
        dbId: b.id,
        hodName: b.department ? formatDepartmentLabel(b.department) : (b.hod_name || b.hodName || 'Department HOD'),
        department: b.department || 'General',
        eventName: b.event_name || b.eventName || 'Department Event',
        auditoriumName: b.auditorium_name || b.auditoriumName || 'Auditorium',
        eventDate: dbDate,
        startTime: b.start_time || '09:00:00',
        endTime: b.end_time || '17:30:00',
        period: period,
        periodLabel: slotInfo.name,
        bookingStaffName: b.booking_staff_name || b.staff_name || b.bookingStaffName || 'N/A',
        bookingStaffPhone: b.booking_staff_phone || b.staff_phone || b.bookingStaffPhone || '',
        status: b.status || 'PENDING',
        statusConfig: statusConfig,
        participantCount: b.participant_count || 0,
        purpose: b.event_purpose || b.event_description || '',
        posterUrl: b.poster_url || null,
      }
    })
  }, [dbBookings])

  const sortedBookings = useMemo(() => {
    return [...normalizedBookings].sort((a, b) => {
      const dateA = a.eventDate ? new Date(a.eventDate).getTime() : 0
      const dateB = b.eventDate ? new Date(b.eventDate).getTime() : 0
      if (dateA !== dateB) return dateA - dateB
      return String(a.startTime).localeCompare(String(b.startTime))
    })
  }, [normalizedBookings])

  const filteredBookings = useMemo(() => {
    return sortedBookings.filter((b) => {
      if (searchHod && !b.hodName.toLowerCase().includes(searchHod.toLowerCase().trim())) {
        return false
      }
      if (searchDept !== 'ALL' && !b.department.toLowerCase().includes(searchDept.toLowerCase().trim())) {
        return false
      }
      if (searchEvent && !b.eventName.toLowerCase().includes(searchEvent.toLowerCase().trim())) {
        return false
      }
      if (
        filterAuditorium !== 'ALL' &&
        !b.auditoriumName.toLowerCase().includes(filterAuditorium.toLowerCase().trim())
      ) {
        return false
      }
      if (filterDate && b.eventDate !== filterDate) {
        return false
      }
      if (filterStatus !== 'ALL') {
        if (filterStatus === 'Pending' && b.statusConfig.statusKey !== REQUEST_STATUS.PENDING_PRINCIPAL && b.statusConfig.statusKey !== REQUEST_STATUS.PENDING_DEAN) return false
        if (filterStatus === 'Principal Approved' && b.statusConfig.statusKey !== REQUEST_STATUS.PENDING_DEAN) return false
        if (filterStatus === 'Dean Approved' && b.statusConfig.statusKey !== REQUEST_STATUS.APPROVED) return false
        if (filterStatus === 'Confirmed' && b.statusConfig.statusKey !== REQUEST_STATUS.CONFIRMED) return false
        if (filterStatus === 'Rejected' && b.statusConfig.statusKey !== REQUEST_STATUS.REJECTED) return false
        if (filterStatus === 'Cancelled' && b.statusConfig.statusKey !== 'CANCELLED') return false
      }
      return true
    })
  }, [sortedBookings, searchHod, searchDept, searchEvent, filterAuditorium, filterDate, filterStatus])

  const todayStr = useMemo(() => {
    const today = new Date()
    const y = today.getFullYear()
    const m = String(today.getMonth() + 1).padStart(2, '0')
    const d = String(today.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  }, [])

  const { todayBookings, upcomingBookings, pastBookings } = useMemo(() => {
    const todayList = []
    const upcomingList = []
    const pastList = []

    filteredBookings.forEach((b) => {
      if (!b.eventDate) {
        upcomingList.push(b)
      } else if (b.eventDate === todayStr) {
        todayList.push(b)
      } else if (b.eventDate > todayStr) {
        upcomingList.push(b)
      } else {
        pastList.push(b)
      }
    })

    return {
      todayBookings: todayList,
      upcomingBookings: upcomingList,
      pastBookings: pastList,
    }
  }, [filteredBookings, todayStr])

  const hasActiveFilters =
    searchHod ||
    searchDept !== 'ALL' ||
    searchEvent ||
    filterAuditorium !== 'ALL' ||
    filterDate ||
    filterStatus !== 'ALL'

  const resetFilters = () => {
    setSearchHod('')
    setSearchDept('ALL')
    setSearchEvent('')
    setFilterAuditorium('ALL')
    setFilterDate('')
    setFilterStatus('ALL')
    setActiveDateTab('ALL')
  }

  const renderBookingCard = (booking) => {
    const { statusConfig } = booking

    return (
      <Card
        key={booking.id + '-' + booking.dbId}
        interactive
        className="flex flex-col justify-between"
      >
        <CardContent className="p-4 sm:p-5 flex-1 flex flex-col justify-between space-y-3">
          <div>
            <div className="flex items-start justify-between gap-3 mb-2.5">
              <div className="min-w-0">
                <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-[#475569] px-2 py-0.5 rounded bg-[#F7F9FB] border border-[#E2E8F0] tabular-nums">
                  {booking.id}
                </span>
                <div className="text-xs font-semibold text-[#0F172A] mt-1.5 flex items-center gap-1.5 truncate">
                  <Building2 className="w-3.5 h-3.5 text-[#234060] shrink-0" />
                  <span className="truncate">{booking.auditoriumName}</span>
                </div>
              </div>
              <StatusBadge
                status={statusConfig.statusKey}
                labelOverride={statusConfig.label}
              />
            </div>

            <h3 className="text-[15px] font-bold text-[#0F172A] leading-snug line-clamp-2">
              {booking.eventName}
            </h3>

            <div className="grid grid-cols-2 gap-2.5 text-xs py-2.5 border-y border-[#EDF2F7] my-3 bg-[#F7F9FB] rounded-xl px-3">
              <div>
                <span className="text-[#64748B] block text-[10px] uppercase font-bold tracking-wider">
                  Booking Raised By
                </span>
                <span className="font-semibold text-[#0F172A] truncate block mt-0.5">
                  {booking.hodName}
                </span>
              </div>
              <div>
                <span className="text-[#64748B] block text-[10px] uppercase font-bold tracking-wider">
                  Department
                </span>
                <span className="font-semibold text-[#0F172A] truncate block mt-0.5">
                  {booking.department}
                </span>
              </div>
              <div>
                <span className="text-[#64748B] block text-[10px] uppercase font-bold tracking-wider">
                  Date
                </span>
                <span className="font-medium text-[#0F172A] block mt-0.5 tabular-nums">
                  {formatDisplayDate(booking.eventDate)}
                </span>
              </div>
              <div>
                <span className="text-[#64748B] block text-[10px] uppercase font-bold tracking-wider">
                  Timing
                </span>
                <span className="font-semibold text-[#234060] block mt-0.5 tabular-nums">
                  {formatTime12h(booking.startTime)} – {formatTime12h(booking.endTime)} ({booking.periodLabel})
                </span>
              </div>
            </div>

            <div className="text-xs space-y-1 text-[#475569]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#64748B] text-[11px]">Booking Staff:</span>
                <span className="font-semibold text-[#0F172A] truncate">
                  {booking.bookingStaffName}
                </span>
              </div>
              {booking.bookingStaffPhone && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#64748B] text-[11px]">Staff Contact:</span>
                  <PhoneLink phone={booking.bookingStaffPhone} variant="pill" className="text-[11px]" />
                </div>
              )}
            </div>
          </div>

          <div className="pt-3 border-t border-[#EDF2F7] flex items-center justify-between">
            <span className="text-[11px] text-[#64748B] inline-flex items-center gap-1">
              <Lock className="w-3 h-3" />
              <span>View-Only Record</span>
            </span>
            <Button
              variant="outline"
              size="xs"
              onClick={() => setSelectedBooking(booking)}
            >
              <span>Details</span>
              <Search className="w-3 h-3" />
            </Button>
          </div>
        </CardContent>
      </Card>
    )
  }

  const renderBookingTable = (bookingsList) => {
    if (bookingsList.length === 0) return null

    return (
      <TableContainer>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>ID</TableHead>
              <TableHead>Event Name</TableHead>
              <TableHead>Booking Raised By</TableHead>
              <TableHead>Department</TableHead>
              <TableHead>Auditorium</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Timing</TableHead>
              <TableHead>Staff Contact</TableHead>
              <TableHead className="text-center">Status</TableHead>
              <TableHead className="text-right">View</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {bookingsList.map((b) => (
              <TableRow key={b.id + '-' + b.dbId}>
                <TableCell className="font-mono font-semibold text-[#234060] tabular-nums whitespace-nowrap">
                  {b.id}
                </TableCell>
                <TableCell className="font-semibold text-[#0F172A] max-w-[200px] truncate">
                  {b.eventName}
                </TableCell>
                <TableCell className="text-[#1E293B] whitespace-nowrap">{b.hodName}</TableCell>
                <TableCell className="text-[#475569] whitespace-nowrap">{b.department}</TableCell>
                <TableCell className="text-[#0F172A] font-medium whitespace-nowrap">
                  {b.auditoriumName}
                </TableCell>
                <TableCell className="text-[#1E293B] tabular-nums whitespace-nowrap">
                  {formatDisplayDate(b.eventDate)}
                </TableCell>
                <TableCell className="text-[#1E293B] whitespace-nowrap tabular-nums">
                  <div>
                    {formatTime12h(b.startTime)} – {formatTime12h(b.endTime)}
                  </div>
                  <span className="text-[11px] text-[#64748B] font-medium">{b.periodLabel}</span>
                </TableCell>
                <TableCell className="text-[#1E293B] whitespace-nowrap">
                  <div>{b.bookingStaffName}</div>
                  {b.bookingStaffPhone && (
                    <div className="mt-0.5">
                      <PhoneLink phone={b.bookingStaffPhone} variant="inline" className="text-[11px]" />
                    </div>
                  )}
                </TableCell>
                <TableCell className="text-center whitespace-nowrap">
                  <StatusBadge
                    status={b.statusConfig.statusKey}
                    labelOverride={b.statusConfig.label}
                  />
                </TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={() => setSelectedBooking(b)}
                  >
                    <span>View</span>
                    <Search className="w-3 h-3" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    )
  }

  const dateTabItems = [
    { value: 'ALL', label: 'All Bookings', count: filteredBookings.length },
    { value: 'TODAY', label: 'Today', count: todayBookings.length },
    { value: 'UPCOMING', label: 'Upcoming', count: upcomingBookings.length },
    { value: 'PAST', label: 'Past', count: pastBookings.length },
  ]

  const viewTabItems = [
    { value: 'cards', label: 'Cards', icon: LayoutGrid },
    { value: 'table', label: 'Table', icon: TableIcon },
  ]

  return (
    <div className="min-h-screen bg-[#F7F9FB] text-[#0F172A] pb-16">
      <Navbar />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 space-y-6">
        {/* Page Header */}
        <PageHeader
          eyebrow="Campus-Wide Overview"
          eyebrowIcon={Eye}
          title="Overall Booking Registry"
          description="Live read-only schedule of auditorium reservations across all academic departments."
          actions={
            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                variant="outline"
                onClick={() => fetchOverallBookings(true)}
                disabled={loading}
              >
                <RefreshCw className={`w-3.5 h-3.5 text-[#234060] ${loading ? 'animate-spin' : ''}`} />
                <span>{loading ? 'Refreshing...' : 'Refresh Records'}</span>
              </Button>
              <SegmentedTabs
                items={viewTabItems}
                value={viewMode}
                onChange={setViewMode}
                size="sm"
              />
            </div>
          }
        />

        {/* Filters Panel */}
        <Card className="p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2 border-b border-[#EDF2F7] pb-2.5">
            <div className="flex items-center gap-2">
              <Search className="w-4 h-4 text-[#234060]" />
              <h2 className="text-sm font-bold text-[#0F172A]">Filter &amp; Search Bookings</h2>
            </div>
            {hasActiveFilters && (
              <Button variant="destructive-outline" size="xs" onClick={resetFilters}>
                <span>Reset Filters</span>
                <X className="w-3.5 h-3.5" />
              </Button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 text-xs">
            <div>
              <label className="block text-[10px] font-bold text-[#475569] uppercase tracking-wider mb-1.5">
                Booking Raised By
              </label>
              <input
                type="text"
                value={searchHod}
                onChange={(e) => setSearchHod(e.target.value)}
                placeholder="Search Department of IT, CSE..."
                className="w-full h-9.5 px-3 rounded-xl border border-[#DCE3EC] bg-white text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#234060] focus:ring-2 focus:ring-[#234060]/12 transition-all"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-[#475569] uppercase tracking-wider mb-1.5">
                Department
              </label>
              <select
                value={searchDept}
                onChange={(e) => setSearchDept(e.target.value)}
                className="w-full h-9.5 px-3 rounded-xl border border-[#DCE3EC] bg-white text-[#0F172A] font-medium focus:outline-none focus:border-[#234060] focus:ring-2 focus:ring-[#234060]/12 transition-all cursor-pointer"
              >
                <option value="ALL">All Departments</option>
                {DEPARTMENTS.map((dept) => (
                  <option key={dept.code || dept.name} value={dept.name}>
                    {dept.name} ({dept.code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-[#475569] uppercase tracking-wider mb-1.5">
                Event Name
              </label>
              <input
                type="text"
                value={searchEvent}
                onChange={(e) => setSearchEvent(e.target.value)}
                placeholder="Search event title..."
                className="w-full h-9.5 px-3 rounded-xl border border-[#DCE3EC] bg-white text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#234060] focus:ring-2 focus:ring-[#234060]/12 transition-all"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-[#475569] uppercase tracking-wider mb-1.5">
                Auditorium / Hall
              </label>
              <select
                value={filterAuditorium}
                onChange={(e) => setFilterAuditorium(e.target.value)}
                className="w-full h-9.5 px-3 rounded-xl border border-[#DCE3EC] bg-white text-[#0F172A] font-medium focus:outline-none focus:border-[#234060] focus:ring-2 focus:ring-[#234060]/12 transition-all cursor-pointer"
              >
                <option value="ALL">All Auditoriums</option>
                {hallsSource.map((hall) => (
                  <option key={hall.id || hall.name} value={hall.name}>
                    {hall.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <DatePicker
                label="Event Date"
                value={filterDate}
                onChange={(dateStr) => setFilterDate(dateStr)}
                placeholder="Filter by date..."
                showPresets={true}
                showFooter={true}
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-[#475569] uppercase tracking-wider mb-1.5">
                Booking Status
              </label>
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="w-full h-9.5 px-3 rounded-xl border border-[#DCE3EC] bg-white text-[#0F172A] font-semibold focus:outline-none focus:border-[#234060] focus:ring-2 focus:ring-[#234060]/12 transition-all cursor-pointer"
              >
                <option value="ALL">All Statuses</option>
                <option value="Pending">Pending</option>
                <option value="Principal Approved">Principal Approved</option>
                <option value="Dean Approved">Dean Approved</option>
                <option value="Confirmed">Confirmed</option>
                <option value="Rejected">Rejected</option>
                <option value="Cancelled">Cancelled</option>
              </select>
            </div>
          </div>
        </Card>

        {/* Date Tabs */}
        <SegmentedTabs
          items={dateTabItems}
          value={activeDateTab}
          onChange={setActiveDateTab}
        />

        {/* Loading Indicator */}
        {loading && (
          <Card className="py-16 text-center">
            <div className="w-8 h-8 border-[3px] border-[#234060] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            <p className="text-xs font-semibold text-[#475569]">
              Fetching overall bookings from database...
            </p>
          </Card>
        )}

        {/* Error Notice */}
        {error && !loading && (
          <NotificationBanner
            variant="error"
            title="Could Not Load Overall Bookings"
            message={error}
            action={
              <Button variant="destructive" size="xs" onClick={fetchOverallBookings}>
                Retry
              </Button>
            }
          />
        )}

        {/* Empty State */}
        {!loading && filteredBookings.length === 0 && (
          <EmptyState
            icon={Building2}
            title="No Auditorium Bookings Found"
            description={
              hasActiveFilters
                ? 'No booking records match your filter criteria. Try clearing filters.'
                : 'There are currently no auditorium bookings recorded in the system.'
            }
            action={
              hasActiveFilters ? (
                <Button variant="primary" onClick={resetFilters}>
                  Clear Filters
                </Button>
              ) : null
            }
          />
        )}

        {/* Bookings Display Sections */}
        {!loading && filteredBookings.length > 0 && (
          <div className="space-y-8">
            {/* 1. TODAY'S BOOKINGS */}
            {(activeDateTab === 'ALL' || activeDateTab === 'TODAY') && (
              <section className="space-y-3.5">
                <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] pb-2.5">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-[#234060] shrink-0" />
                    <h2 className="text-base font-bold text-[#0F172A]">Today&apos;s Bookings</h2>
                  </div>
                  <Badge variant="emerald" className="tabular-nums">
                    {todayBookings.length} {todayBookings.length === 1 ? 'Booking' : 'Bookings'}
                  </Badge>
                </div>

                {todayBookings.length === 0 ? (
                  <Card className="p-6 text-xs text-[#64748B] italic text-center">
                    No auditorium bookings scheduled for today.
                  </Card>
                ) : viewMode === 'cards' ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {todayBookings.map(renderBookingCard)}
                  </div>
                ) : (
                  renderBookingTable(todayBookings)
                )}
              </section>
            )}

            {/* 2. UPCOMING BOOKINGS */}
            {(activeDateTab === 'ALL' || activeDateTab === 'UPCOMING') && (
              <section className="space-y-3.5">
                <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] pb-2.5">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-[#234060] shrink-0" />
                    <h2 className="text-base font-bold text-[#0F172A]">Upcoming Bookings</h2>
                  </div>
                  <Badge variant="brand" className="tabular-nums">
                    {upcomingBookings.length}{' '}
                    {upcomingBookings.length === 1 ? 'Booking' : 'Bookings'}
                  </Badge>
                </div>

                {upcomingBookings.length === 0 ? (
                  <Card className="p-6 text-xs text-[#64748B] italic text-center">
                    No upcoming auditorium bookings recorded.
                  </Card>
                ) : viewMode === 'cards' ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {upcomingBookings.map(renderBookingCard)}
                  </div>
                ) : (
                  renderBookingTable(upcomingBookings)
                )}
              </section>
            )}

            {/* 3. PAST BOOKINGS */}
            {(activeDateTab === 'ALL' || activeDateTab === 'PAST') && (
              <section className="space-y-3.5">
                <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] pb-2.5">
                  <div className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-[#475569] shrink-0" />
                    <h2 className="text-base font-bold text-[#0F172A]">Past Bookings</h2>
                  </div>
                  <Badge variant="neutral" className="tabular-nums">
                    {pastBookings.length} {pastBookings.length === 1 ? 'Booking' : 'Bookings'}
                  </Badge>
                </div>

                {pastBookings.length === 0 ? (
                  <Card className="p-6 text-xs text-[#64748B] italic text-center">
                    No past booking records available.
                  </Card>
                ) : viewMode === 'cards' ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {pastBookings.map(renderBookingCard)}
                  </div>
                ) : (
                  renderBookingTable(pastBookings)
                )}
              </section>
            )}
          </div>
        )}
      </main>

      {/* View-Only Details Modal */}
      <DialogModal
        open={Boolean(selectedBooking)}
        onClose={() => setSelectedBooking(null)}
        title={selectedBooking?.eventName}
        subtitle={
          selectedBooking
            ? `${selectedBooking.id} · ${selectedBooking.auditoriumName}`
            : ''
        }
        icon={Building2}
        maxWidth="max-w-xl"
        footer={
          <div className="w-full flex items-center justify-between gap-3">
            <span className="text-xs text-[#64748B] inline-flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5" />
              <span>View-Only Mode</span>
            </span>
            <Button variant="secondary" onClick={() => setSelectedBooking(null)}>
              Close
            </Button>
          </div>
        }
      >
        {selectedBooking && (
          <div className="space-y-3.5 text-xs">
            <div className="p-3 rounded-xl bg-[#F7F9FB] border border-[#E2E8F0] flex items-center justify-between">
              <span className="font-bold text-[#475569] uppercase tracking-wider text-[10px]">
                Current Status
              </span>
              <StatusBadge
                status={selectedBooking.statusConfig.statusKey}
                labelOverride={selectedBooking.statusConfig.label}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-[#F7F9FB] border border-[#E2E8F0]">
              <div>
                <span className="text-[#64748B] block text-[10px] uppercase font-bold tracking-wider">
                  Booking Raised By
                </span>
                <span className="font-semibold text-[#0F172A] text-sm block mt-0.5">
                  {selectedBooking.hodName}
                </span>
              </div>
              <div>
                <span className="text-[#64748B] block text-[10px] uppercase font-bold tracking-wider">
                  Department
                </span>
                <span className="font-semibold text-[#0F172A] text-sm block mt-0.5">
                  {selectedBooking.department}
                </span>
              </div>
              <div>
                <span className="text-[#64748B] block text-[10px] uppercase font-bold tracking-wider">
                  Event Date
                </span>
                <span className="font-semibold text-[#0F172A] text-sm block mt-0.5 tabular-nums">
                  {formatDisplayDate(selectedBooking.eventDate)}
                </span>
              </div>
              <div>
                <span className="text-[#64748B] block text-[10px] uppercase font-bold tracking-wider">
                  Timing
                </span>
                <span className="font-semibold text-[#234060] text-sm block mt-0.5 tabular-nums">
                  {formatTime12h(selectedBooking.startTime)} – {formatTime12h(selectedBooking.endTime)} (
                  {selectedBooking.periodLabel})
                </span>
              </div>
              <div>
                <span className="text-[#64748B] block text-[10px] uppercase font-bold tracking-wider">
                  Booking Staff
                </span>
                <span className="font-semibold text-[#0F172A] block mt-0.5">
                  {selectedBooking.bookingStaffName}
                </span>
              </div>
              {selectedBooking.bookingStaffPhone && (
                <div>
                  <span className="text-[#64748B] block text-[10px] uppercase font-bold tracking-wider">
                    Staff Phone
                  </span>
                  <div className="mt-1">
                    <PhoneLink
                      phone={selectedBooking.bookingStaffPhone}
                      variant="pill"
                      className="text-xs"
                      iconClassName="w-3.5 h-3.5 shrink-0"
                    />
                  </div>
                </div>
              )}
              {selectedBooking.participantCount > 0 && (
                <div>
                  <span className="text-[#64748B] block text-[10px] uppercase font-bold tracking-wider">
                    Expected Attendees
                  </span>
                  <span className="font-semibold text-[#0F172A] block mt-0.5 tabular-nums">
                    {selectedBooking.participantCount} People
                  </span>
                </div>
              )}
            </div>

            {selectedBooking.purpose && (
              <div>
                <span className="text-[#475569] block text-[10px] uppercase font-bold tracking-wider mb-1">
                  Event Purpose
                </span>
                <div className="p-3 rounded-xl bg-[#F7F9FB] border border-[#E2E8F0] text-[#1E293B] leading-relaxed">
                  {selectedBooking.purpose}
                </div>
              </div>
            )}

            {selectedBooking.posterUrl && (
              <div>
                <span className="text-[#475569] block text-[10px] uppercase font-bold tracking-wider mb-1">
                  Event Poster
                </span>
                <div className="rounded-xl overflow-hidden border border-[#E2E8F0] bg-[#F7F9FB] max-h-52 flex items-center justify-center p-2">
                  <img
                    src={selectedBooking.posterUrl}
                    alt={selectedBooking.eventName}
                    className="max-h-48 object-contain rounded-lg"
                    onError={(e) => {
                      e.target.onerror = null
                      e.target.style.display = 'none'
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        )}
      </DialogModal>
    </div>
  )
}
