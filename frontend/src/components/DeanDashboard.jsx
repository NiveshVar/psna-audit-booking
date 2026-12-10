import { useState, useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  Clock,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Search,
  Layers,
  Eye,
} from 'lucide-react'
import { useBooking } from '../context/BookingContext'
import { REQUEST_STATUS } from '../data/mockData'
import { HALLS } from '../data/halls'
import {
  getSlotTimes,
  formatDisplayDate,
  getUnifiedStatusMeta,
  bookingMatchesHall,
} from '../utils/bookingFormatters'
import ReportsPanel from './ReportsPanel'
import { LetterButton } from './ui/letter-button'
import DownloadsPanel from './DownloadsPanel'
import BackupPanel from './BackupPanel'
import DeanNavbar from './DeanNavbar'
import DeanRequestDetailsModal from './DeanRequestDetailsModal'
import { Button } from './ui/button'
import { Card } from './ui/card'
import { Badge, StatusBadge } from './ui/badge'
import { SegmentedTabs } from './ui/tabs'
import { MetricCard } from './ui/stat-card'
import { PageHeader } from './ui/app-shell'
import { PendingRequestSummaryCard } from './ui/pending-request-summary-card'
import {
  TableContainer,
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from './ui/table'
import { NotificationBanner, EmptyState } from './ui/feedback'

export default function DeanDashboard() {
  const {
    requests,
    auditoriumsList,
    approveByDean,
    rejectRequest,
    resetToDefaults,
  } = useBooking()

  const location = useLocation()
  const navigate = useNavigate()
  const hallsSource = auditoriumsList?.length ? auditoriumsList : HALLS

  const [activeSection, setActiveSection] = useState('pending') // 'pending' | 'approved' | 'rejected' | 'all' | 'venues'
  const [selectedRequest, setSelectedRequest] = useState(null)

  const searchParams = new URLSearchParams(location.search)
  const urlTab = searchParams.get('tab')
  const urlBooking = searchParams.get('booking')

  useEffect(() => {
    const validSections = ['pending', 'approved', 'rejected', 'all', 'venues', 'reports', 'downloads', 'backup']
    if (urlTab && validSections.includes(urlTab)) {
      setActiveSection(urlTab)
    }
  }, [urlTab])

  useEffect(() => {
    if (!urlBooking || !Array.isArray(requests) || requests.length === 0) return
    const normalizedTarget = urlBooking.trim().toLowerCase()
    const match = requests.find(
      (r) =>
        String(r.id || '').toLowerCase() === normalizedTarget ||
        String(r.bookingRef || '').toLowerCase() === normalizedTarget ||
        String(r.dbId || '').toLowerCase() === normalizedTarget
    )
    if (!match) return

    const isPendingDean =
      match.rawStatus === 'APPROVED_BY_PRINCIPAL' ||
      match.rawStatus === 'PENDING_DEAN' ||
      match.overallStatus === REQUEST_STATUS.PENDING_DEAN
    const isApprovedDean =
      match.deanApproval?.status === 'APPROVED' ||
      ['APPROVED_BY_DEAN', 'PENDING_ADMIN', 'ADMIN_CHECKING', 'ARRANGEMENTS_CHECKED', 'CONFIRMED'].includes(match.rawStatus)
    const isRejectedDean =
      match.deanApproval?.status === 'REJECTED' || match.rawStatus === 'REJECTED_BY_DEAN'

    if (urlTab === 'pending' && !isPendingDean) {
      setActiveSection(isApprovedDean ? 'approved' : isRejectedDean ? 'rejected' : 'all')
    }

    setSelectedRequest(match)
    navigate('/dean-dashboard', { replace: true })
  }, [urlBooking, urlTab, requests, navigate])
  const [searchQuery, setSearchQuery] = useState('')
  const [filterAuditorium, setFilterAuditorium] = useState('ALL')
  const [actionNotice, setActionNotice] = useState(null)
  const [processingId, setProcessingId] = useState(null)
  const [isRefreshing, setIsRefreshing] = useState(false)

  // Actionable queue: every request waiting for the Dean (the Dean is the only approver)
  const pendingDeanRequests = requests.filter(
    (r) =>
      r.rawStatus === 'APPROVED_BY_PRINCIPAL' ||
      r.rawStatus === 'PENDING_DEAN' ||
      r.overallStatus === REQUEST_STATUS.PENDING_DEAN
  )

  // Separated Approved & Rejected queues for Dean decisions
  const deanApprovedRequests = requests.filter(
    (r) =>
      r.deanApproval?.status === 'APPROVED' ||
      ['APPROVED_BY_DEAN', 'PENDING_ADMIN', 'ADMIN_CHECKING', 'ARRANGEMENTS_CHECKED', 'CONFIRMED'].includes(r.rawStatus)
  )

  const deanRejectedRequests = requests.filter(
    (r) => r.deanApproval?.status === 'REJECTED' || r.rawStatus === 'REJECTED_BY_DEAN'
  )

  const confirmedCount = requests.filter(
    (r) =>
      r.overallStatus === REQUEST_STATUS.CONFIRMED ||
      r.rawStatus === 'CONFIRMED' ||
      r.overallStatus === REQUEST_STATUS.APPROVED_BOOKED
  ).length

  const handleApprove = async (reqId, customRemark) => {
    if (processingId) return
    setProcessingId(reqId)
    try {
      const remark =
        customRemark ||
        'Approved.'
      await approveByDean(reqId, remark)
      setActionNotice({
        type: 'APPROVED',
        title: 'Booking confirmed',
        message: `${reqId} is confirmed. The requester and the Hall Admin have been notified.`,
      })
      setTimeout(() => setActionNotice(null), 5000)
    } catch (err) {
      setActionNotice({
        type: 'REJECTED',
        title: 'Dean Approval Failed',
        message: err.message || 'Error updating approval in database.',
      })
    } finally {
      setProcessingId(null)
    }
  }

  const handleReject = async (reqId, _customRole = 'Dean', customRemark) => {
    if (processingId) return
    const cleanRemark = (customRemark || '').trim()
    if (!cleanRemark) return

    setProcessingId(reqId)
    try {
      await rejectRequest(reqId, 'Dean', cleanRemark)
      setActionNotice({
        type: 'REJECTED',
        title: 'Request rejected',
        message: `${reqId} was rejected. The requester has been notified.`,
      })
      setTimeout(() => setActionNotice(null), 5000)
    } catch (err) {
      setActionNotice({
        type: 'REJECTED',
        title: 'Dean Rejection Failed',
        message: err.message || 'Error recording rejection in database.',
      })
    } finally {
      setProcessingId(null)
    }
  }

  const applyFilters = (list) =>
    list.filter((r) => {
      const q = searchQuery.toLowerCase().trim()
      const matchesSearch =
        !q ||
        r.eventName?.toLowerCase().includes(q) ||
        r.department?.toLowerCase().includes(q) ||
        r.hodName?.toLowerCase().includes(q) ||
        r.id?.toLowerCase().includes(q)
      const matchesAuditorium = filterAuditorium === 'ALL' || r.auditoriumName === filterAuditorium
      return matchesSearch && matchesAuditorium
    })

  const filteredPendingList = applyFilters(pendingDeanRequests)
  const filteredApprovedList = applyFilters(deanApprovedRequests)
  const filteredRejectedList = applyFilters(deanRejectedRequests)
  const filteredAllList = applyFilters(requests)

  const renderStatusPill = (req) => {
    const meta = getUnifiedStatusMeta(req.rawStatus || req.overallStatus)
    return <StatusBadge status={meta.statusKey} labelOverride={meta.label} />
  }

  const tabItems = [
    {
      value: 'pending',
      label: 'Pending Review',
      count: pendingDeanRequests.length,
      highlight: pendingDeanRequests.length > 0,
    },
    {
      value: 'approved',
      label: 'Approved',
      count: deanApprovedRequests.length,
    },
    {
      value: 'rejected',
      label: 'Rejected',
      count: deanRejectedRequests.length,
    },
    {
      value: 'all',
      label: 'All Bookings',
      count: requests.length,
    },
    {
      value: 'venues',
      label: 'Venues',
      count: hallsSource.length,
    },
    {
      value: 'reports',
      label: 'Reports',
    },
    {
      value: 'downloads',
      label: 'Downloads',
    },
    {
      value: 'backup',
      label: 'Backup',
    },
  ]

  const renderDecisionTable = (list, emptyTitle, emptyDesc, remarkSource = 'dean') => {
    if (list.length === 0) {
      return <EmptyState icon={Clock} title={emptyTitle} description={emptyDesc} />
    }

    return (
      <TableContainer>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Ref ID</TableHead>
              <TableHead>Event</TableHead>
              <TableHead>Department</TableHead>
              <TableHead>Auditorium</TableHead>
              <TableHead>Date &amp; Slot</TableHead>
              <TableHead>Remarks</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Letter</TableHead>
              <TableHead className="text-right">Details</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.map((r) => {
              const slot = getSlotTimes(r.period, r.startTime, r.endTime)
              const remarkText =
                remarkSource === 'rejected'
                  ? r.deanApproval?.remarks || r.rejectionReason || '—'
                  : r.deanApproval?.remarks || '—'

              return (
                <TableRow key={r.id}>
                  <TableCell className="font-mono font-semibold text-[#234060] tabular-nums whitespace-nowrap">
                    {r.id}
                  </TableCell>
                  <TableCell className="font-semibold text-[#0F172A] max-w-[220px] truncate">
                    {r.eventName}
                  </TableCell>
                  <TableCell className="text-[#475569] whitespace-nowrap">{r.department}</TableCell>
                  <TableCell className="font-medium text-[#0F172A] whitespace-nowrap">
                    {r.auditoriumName}
                  </TableCell>
                  <TableCell className="text-[#0F172A] tabular-nums whitespace-nowrap">
                    <div>{formatDisplayDate(r.date)}</div>
                    <div className="text-[11px] text-[#475569]">
                      {slot.name} ({slot.start} – {slot.end})
                    </div>
                  </TableCell>
                  <TableCell className="text-xs text-[#475569] max-w-[200px] truncate" title={remarkText}>
                    {remarkText}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{renderStatusPill(r)}</TableCell>
                  <TableCell className="whitespace-nowrap"><LetterButton request={r} /></TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    <Button variant="outline" size="xs" onClick={() => setSelectedRequest(r)}>
                      <Eye className="w-3 h-3" />
                      <span>Details</span>
                    </Button>
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </TableContainer>
    )
  }

  return (
    <div className="min-h-screen bg-[#F7F9FB] text-[#0F172A]">
      <DeanNavbar
        activeSection={activeSection}
        onSectionChange={setActiveSection}
        pendingCount={pendingDeanRequests.length}
      />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-24 space-y-6">
        {actionNotice && (
          <NotificationBanner
            variant={actionNotice.type === 'APPROVED' ? 'success' : 'error'}
            title={actionNotice.title}
            message={actionNotice.message}
            onDismiss={() => setActionNotice(null)}
          />
        )}

        {/* Slim Executive Workspace Header */}
        <PageHeader
          title="Booking Approvals"
          description="Approve or reject auditorium requests. Approving confirms the booking."
          actions={
            <Button
              variant="outline"
              disabled={isRefreshing}
              onClick={async () => {
                setIsRefreshing(true)
                try {
                  await resetToDefaults()
                } finally {
                  setIsRefreshing(false)
                }
              }}
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#234060] ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>{isRefreshing ? 'Syncing...' : 'Refresh'}</span>
            </Button>
          }
        />

        {/* KPI Summary Row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <MetricCard
            accent
            label="Awaiting your decision"
            value={pendingDeanRequests.length}
            helper="New requests"
            icon={Clock}
            onClick={() => setActiveSection('pending')}
          />
          <MetricCard
            label="Approved"
            value={deanApprovedRequests.length}
            helper="Confirmed bookings"
            icon={CheckCircle2}
            onClick={() => setActiveSection('approved')}
          />
          <MetricCard
            label="Rejected"
            value={deanRejectedRequests.length}
            helper="Not approved"
            icon={XCircle}
            onClick={() => setActiveSection('rejected')}
          />
          <MetricCard
            label="Confirmed bookings"
            value={confirmedCount}
            helper="All departments"
            icon={Layers}
            onClick={() => setActiveSection('all')}
          />
        </div>

        {/* Section Tabs & Search Filters */}
        <div className="flex flex-col 2xl:flex-row 2xl:items-center justify-between gap-3">
          <SegmentedTabs items={tabItems} value={activeSection} onChange={setActiveSection} />

          {!['venues', 'reports', 'downloads', 'backup'].includes(activeSection) && (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full 2xl:w-auto">
              <div className="relative flex-1 sm:w-60">
                <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  aria-label="Search event or department"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="h-9.5 w-full rounded-xl border border-[#DCE3EC] bg-white pl-9 pr-3.5 text-xs text-[#0F172A] placeholder:text-[#94A3B8] outline-none focus:border-[#234060] focus:ring-2 focus:ring-[#234060]/12 transition-all"
                />
              </div>

              <select
                value={filterAuditorium}
                onChange={(e) => setFilterAuditorium(e.target.value)}
                className="h-9.5 w-full sm:w-auto rounded-xl border border-[#DCE3EC] bg-white px-3 text-xs font-medium text-[#0F172A] outline-none focus:border-[#234060] focus:ring-2 focus:ring-[#234060]/12 transition-all"
              >
                <option value="ALL">All Auditoriums</option>
                {hallsSource.map((hall) => (
                  <option key={hall.id || hall.name} value={hall.name}>
                    {hall.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {activeSection === 'reports' && <ReportsPanel audience="dean" />}

        {activeSection === 'downloads' && <DownloadsPanel />}

        {activeSection === 'backup' && <BackupPanel />}

        {/* 1. Pending Dean Requests */}
        {activeSection === 'pending' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-[#0F172A] tracking-tight">
                  Awaiting your decision
                </h2>
                <p className="text-xs text-[#475569]">
                  Open a request to see the details and the signed letter.
                </p>
              </div>
              <Badge variant="brand" className="w-fit tabular-nums">
                {filteredPendingList.length} Actionable
              </Badge>
            </div>

            {filteredPendingList.length === 0 ? (
              <EmptyState
                icon={CheckCircle2}
                title="Nothing waiting"
                description="New booking requests will appear here."
              />
            ) : (
              <div className="grid grid-cols-1 gap-4">
                {filteredPendingList.map((req) => (
                  <PendingRequestSummaryCard
                    key={req.id}
                    request={req}
                    statusPill={renderStatusPill(req)}
                    onReview={setSelectedRequest}
                    showLetter
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* 2. Dean Approved Requests */}
        {activeSection === 'approved' && (
          <div className="space-y-4">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-[#0F172A] tracking-tight">
                Approved by Dean
              </h2>
              <p className="text-xs text-[#475569]">
                Bookings you approved. These dates are confirmed.
              </p>
            </div>
            {renderDecisionTable(
              filteredApprovedList,
              'No Approved Requests',
              'Requests you approve will appear here.',
              'dean'
            )}
          </div>
        )}

        {/* 3. Dean Rejected Requests */}
        {activeSection === 'rejected' && (
          <div className="space-y-4">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-[#0F172A] tracking-tight">
                Rejected by Dean
              </h2>
              <p className="text-xs text-[#475569]">
                Requests declined at the Dean academic review stage along with recorded reasons.
              </p>
            </div>
            {renderDecisionTable(
              filteredRejectedList,
              'No Rejected Requests',
              'Requests rejected at the Dean stage will appear here.',
              'rejected'
            )}
          </div>
        )}

        {/* 4. Master Registry */}
        {activeSection === 'all' && (
          <div className="space-y-4">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-[#0F172A] tracking-tight">
                All bookings
              </h2>
              <p className="text-xs text-[#475569]">
                Complete read-only overview of all auditorium booking records across all stages.
              </p>
            </div>
            {renderDecisionTable(
              filteredAllList,
              'No Matching Bookings',
              'No booking records match your current search or auditorium filter.',
              'dean'
            )}
          </div>
        )}

        {/* 5. Campus Auditoriums Directory */}
        {activeSection === 'venues' && (
          <div className="space-y-4">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-[#0F172A] tracking-tight">
                Campus Auditoriums Directory
              </h2>
              <p className="text-xs text-[#475569]">
                Overview of venues, seating capacities, and confirmed booking counts.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {hallsSource.map((hall) => {
                const hallConfirmedCount = requests.filter(
                  (r) =>
                    bookingMatchesHall(r, hall) &&
                    (r.overallStatus === REQUEST_STATUS.CONFIRMED ||
                      r.rawStatus === 'CONFIRMED' ||
                      r.overallStatus === REQUEST_STATUS.APPROVED_BOOKED)
                ).length

                const capacity = hall.seats || hall.capacity || 500
                const imgSrc = hall.image || hall.image_url || '/srl.jpg'
                const tags = Array.isArray(hall.tags)
                  ? hall.tags
                  : Array.isArray(hall.facilities)
                  ? hall.facilities
                  : ['Projector', 'Sound System']

                return (
                  <Card key={hall.id || hall.name} className="overflow-hidden flex flex-col">
                    <div className="relative h-44 bg-[#182D44]">
                      <img src={imgSrc} alt={hall.name} className="w-full h-full object-cover" />
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/20 to-transparent" />
                      <div className="absolute inset-x-0 bottom-0 p-4 text-white">
                        <h3 className="text-base font-bold text-white leading-snug">{hall.name}</h3>
                        <p className="text-xs text-slate-200 mt-0.5 tabular-nums">
                          {hall.location || 'Main Campus'} · {capacity} Seats
                        </p>
                      </div>
                    </div>

                    <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                      <div>
                        <p className="text-[10px] uppercase font-bold tracking-wider text-[#64748B]">
                          Venue Facilities
                        </p>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {tags.map((t) => (
                            <span
                              key={t}
                              className="px-2.5 py-0.5 rounded-md text-[11px] font-medium bg-[#F7F9FB] text-[#1E293B] border border-[#E2E8F0]"
                            >
                              {t}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="pt-3 border-t border-[#EDF2F7] flex items-center justify-between text-xs">
                        <span className="text-[#475569]">Confirmed Bookings:</span>
                        <Badge variant="brand" className="tabular-nums">
                          {hallConfirmedCount} Events
                        </Badge>
                      </div>
                    </div>
                  </Card>
                )
              })}
            </div>
          </div>
        )}

        {/* Slide-over Request Details Sheet */}
        {selectedRequest && (
          <DeanRequestDetailsModal
            request={selectedRequest}
            onClose={() => setSelectedRequest(null)}
            onApprove={handleApprove}
            onReject={handleReject}
          />
        )}
      </main>
    </div>
  )
}
