import { useState } from 'react'
import { DEPARTMENTS } from '../data/departments'
import { downloadEventHistoryPDF, downloadSingleEventPDF } from '../utils/pdfExport'
import {
  getSlotTimes,
  formatDisplayDate,
  getUnifiedStatusMeta,
} from '../utils/bookingFormatters'
import DatePicker from './DatePicker'
import {
  History,
  Download,
  X,
  Building2,
  Search,
} from 'lucide-react'
import { Button } from './ui/button'
import { Card } from './ui/card'
import { StatusBadge } from './ui/badge'
import {
  TableContainer,
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from './ui/table'
import { PhoneLink } from './ui/phone-link'

export default function EventHistorySection({ requests = [] }) {
  const [searchQuery, setSearchQuery] = useState('')
  const [deptFilter, setDeptFilter] = useState('ALL')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')

  const getTechStaffDisplay = (req) => {
    if (Array.isArray(req.allocatedTechnicians) && req.allocatedTechnicians.length > 0) {
      return req.allocatedTechnicians
        .map((t) => {
          if (typeof t === 'string') return t
          const nameStr = t.name || t.fullName || 'Technician'
          return t.role ? `${nameStr} (${t.role})` : nameStr
        })
        .join(', ')
    }
    if (req.allocatedWorkerName) {
      return `${req.allocatedWorkerName}${req.allocatedWorkerPhone ? ` (${req.allocatedWorkerPhone})` : ''}`
    }
    if (req.controller?.name) {
      return `${req.controller.name} (Hall Admin / Tech Team)`
    }
    return 'Technical Duty Team'
  }

  const filteredHistory = requests.filter((req) => {
    if (
      deptFilter !== 'ALL' &&
      String(req.department).toLowerCase().trim() !== String(deptFilter).toLowerCase().trim()
    ) {
      return false
    }

    if (statusFilter !== 'ALL') {
      const s = String(req.rawStatus || req.overallStatus || '').toUpperCase()
      const targetStatus = String(statusFilter).toUpperCase()
      if (targetStatus === 'CONFIRMED' && !s.includes('CONFIRM') && s !== 'APPROVED_BOOKED') return false
      if (targetStatus === 'APPROVED' && (!s.includes('APPROV') || s.includes('CONFIRM'))) return false
      if (targetStatus === 'PENDING' && !s.includes('PENDING')) return false
      if (targetStatus === 'REJECTED' && !s.includes('REJECT')) return false
      if (targetStatus === 'CANCELLED' && !s.includes('CANCEL')) return false
    }

    const reqDateKey = req.date ? String(req.date).slice(0, 10) : ''
    if (startDate && (!reqDateKey || reqDateKey < startDate)) return false
    if (endDate && (!reqDateKey || reqDateKey > endDate)) return false

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim()
      const matchName = (req.eventName || '').toLowerCase().includes(q)
      const matchDept = (req.department || '').toLowerCase().includes(q)
      const matchHod = (req.hodName || '').toLowerCase().includes(q)
      const matchStaff = (req.bookingStaffName || '').toLowerCase().includes(q)
      const matchAud = (req.auditoriumName || '').toLowerCase().includes(q)
      const matchId = (req.id || '').toLowerCase().includes(q)
      if (!matchName && !matchDept && !matchHod && !matchStaff && !matchAud && !matchId) {
        return false
      }
    }

    return true
  })

  const renderStatusPill = (req) => {
    const meta = getUnifiedStatusMeta(req.rawStatus || req.overallStatus)
    return <StatusBadge status={meta.statusKey} labelOverride={meta.label} />
  }

  const isFiltered = Boolean(
    searchQuery || deptFilter !== 'ALL' || statusFilter !== 'ALL' || startDate || endDate
  )

  return (
    <div className="space-y-5 wm-enter">
      {/* Header & Download Report Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E2E8F0] pb-4">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-[#0F172A] tracking-tight flex items-center gap-2">
            <span className="w-8 h-8 rounded-xl bg-[#EEF3F8] border border-[#234060]/15 text-[#234060] flex items-center justify-center shrink-0">
              <History className="w-4 h-4" />
            </span>
            <span>Event History &amp; Archive</span>
          </h2>
          <p className="text-xs text-[#475569] mt-1">
            Complete history of auditorium bookings with PDF report export.
          </p>
        </div>

        <Button
          variant="primary"
          onClick={() => downloadEventHistoryPDF(filteredHistory, getTechStaffDisplay)}
          className="shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Download Report PDF</span>
        </Button>
      </div>

      {/* Filter Bar (Search, Dept, Status, Start Date, End Date) */}
      <Card className="p-4 sm:p-5 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
          <div className="sm:col-span-2">
            <label className="text-[10px] uppercase font-bold tracking-wider text-[#475569] block mb-1.5">
              Search Events
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Event, department, staff, hall, ID..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-9.5 rounded-xl border border-[#DCE3EC] bg-white pl-9 pr-3 text-xs text-[#0F172A] placeholder:text-[#94A3B8] outline-none focus:border-[#234060] focus:ring-2 focus:ring-[#234060]/12 transition-all"
              />
            </div>
          </div>

          <div>
            <label className="text-[10px] uppercase font-bold tracking-wider text-[#475569] block mb-1.5">
              Department
            </label>
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="w-full h-9.5 rounded-xl border border-[#DCE3EC] bg-white px-3 text-xs font-medium text-[#0F172A] outline-none focus:border-[#234060] focus:ring-2 focus:ring-[#234060]/12 cursor-pointer transition-all"
            >
              <option value="ALL">All Departments</option>
              {DEPARTMENTS.map((d) => (
                <option key={d.code} value={d.name}>
                  {d.code} — {d.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-[10px] uppercase font-bold tracking-wider text-[#475569] block mb-1.5">
              Status
            </label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full h-9.5 rounded-xl border border-[#DCE3EC] bg-white px-3 text-xs font-medium text-[#0F172A] outline-none focus:border-[#234060] focus:ring-2 focus:ring-[#234060]/12 cursor-pointer transition-all"
            >
              <option value="ALL">All Statuses</option>
              <option value="CONFIRMED">Confirmed</option>
              <option value="APPROVED">Approved</option>
              <option value="PENDING">Pending</option>
              <option value="REJECTED">Rejected</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
          </div>

          <div>
            <DatePicker
              label="From Date"
              value={startDate}
              maxDate={endDate || undefined}
              onChange={(dateStr) => setStartDate(dateStr)}
              placeholder="Start date..."
              showPresets={true}
              showFooter={true}
              align="auto"
            />
          </div>

          <div>
            <DatePicker
              label="To Date"
              value={endDate}
              minDate={startDate || undefined}
              onChange={(dateStr) => setEndDate(dateStr)}
              placeholder="End date..."
              showPresets={true}
              showFooter={true}
              align="right"
            />
          </div>
        </div>

        {isFiltered && (
          <div className="flex items-center justify-between pt-2.5 border-t border-[#EDF2F7] text-xs">
            <span className="text-[#475569] tabular-nums">
              Showing <strong className="text-[#0F172A]">{filteredHistory.length}</strong> of{' '}
              <strong className="text-[#0F172A]">{requests.length}</strong> event records
            </span>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('')
                setDeptFilter('ALL')
                setStatusFilter('ALL')
                setStartDate('')
                setEndDate('')
              }}
              className="text-[#234060] font-semibold hover:underline cursor-pointer inline-flex items-center gap-1"
            >
              <span>Clear Filters</span>
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </Card>

      {/* Event History Table */}
      <TableContainer>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead># ID</TableHead>
              <TableHead>Date &amp; Slot</TableHead>
              <TableHead>Event Name</TableHead>
              <TableHead>Department</TableHead>
              <TableHead>Auditorium</TableHead>
              <TableHead>Booking Raised By</TableHead>
              <TableHead>Booking Staff</TableHead>
              <TableHead>Staff Contact</TableHead>
              <TableHead>Technical Staff</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Report</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredHistory.length === 0 ? (
              <TableRow>
                <TableCell colSpan={11} className="px-4 py-10 text-center text-[#64748B] italic">
                  No event history records match the selected filters.
                </TableCell>
              </TableRow>
            ) : (
              filteredHistory.map((req) => {
                const slot = getSlotTimes(req.period, req.startTime, req.endTime)
                return (
                  <TableRow key={req.id}>
                    <TableCell className="font-mono font-semibold text-[#234060] tabular-nums whitespace-nowrap">
                      {req.id}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <div className="font-semibold text-[#0F172A] tabular-nums">
                        {formatDisplayDate(req.date)}
                      </div>
                      <div className="text-[11px] text-[#234060] font-semibold tabular-nums">
                        {slot.name} ({slot.start} – {slot.end})
                      </div>
                    </TableCell>
                    <TableCell
                      className="font-semibold text-[#0F172A] max-w-[190px] truncate"
                      title={req.eventName}
                    >
                      {req.eventName}
                    </TableCell>
                    <TableCell className="text-[#475569] whitespace-nowrap">
                      {req.department}
                    </TableCell>
                    <TableCell className="font-medium text-[#0F172A] whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                        <span>{req.auditoriumName}</span>
                      </span>
                    </TableCell>
                    <TableCell className="text-[#1E293B] whitespace-nowrap">{req.hodName}</TableCell>
                    <TableCell className="text-[#1E293B] whitespace-nowrap">
                      {req.bookingStaffName || 'N/A'}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {req.bookingStaffPhone || req.hodPhone ? (
                        <PhoneLink
                          phone={req.bookingStaffPhone || req.hodPhone}
                          variant="pill"
                          className="text-xs"
                        />
                      ) : (
                        <span className="text-[#94A3B8]">N/A</span>
                      )}
                    </TableCell>
                    <TableCell
                      className="text-xs text-[#475569] max-w-[170px] truncate"
                      title={getTechStaffDisplay(req)}
                    >
                      {getTechStaffDisplay(req)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{renderStatusPill(req)}</TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      <Button
                        variant="outline"
                        size="xs"
                        onClick={() => downloadSingleEventPDF(req, getTechStaffDisplay)}
                        title="Download individual event report"
                      >
                        <Download className="w-3 h-3" />
                        <span>PDF</span>
                      </Button>
                    </TableCell>
                  </TableRow>
                )
              })
            )}
          </TableBody>
        </Table>
      </TableContainer>
    </div>
  )
}
