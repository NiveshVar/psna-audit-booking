import { useState, useEffect, useRef } from 'react'
import {
  User,
  Mail,
  Phone,
  Building2,
  Calendar,
  Clock,
  Users,
  FileText,
  Image as ImageIcon,
  ExternalLink,
  MessageSquare,
  AlertCircle,
  Check,
  X,
} from 'lucide-react'
import { REQUEST_STATUS } from '../data/mockData'
import { HALLS } from '../data/halls'
import { getSlotTimes, formatDisplayDate, getUnifiedStatusMeta } from '../utils/bookingFormatters'
import { Sheet } from './ui/sheet'
import { Button } from './ui/button'
import { Badge, StatusBadge } from './ui/badge'
import { PhoneLink } from './ui/phone-link'
import api from '../services/api'

export default function DeanRequestDetailsModal({
  request,
  onClose,
  onApprove,
  onReject,
}) {
  const [remarks, setRemarks] = useState(request?.deanApproval?.remarks || '')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [validationError, setValidationError] = useState('')
  const [letterError, setLetterError] = useState('')
  const remarksRef = useRef(null)

  useEffect(() => {
    setRemarks(request?.deanApproval?.remarks || '')
    setValidationError('')
    setIsSubmitting(false)
  }, [request?.id, request?.deanApproval?.remarks])

  if (!request) return null

  const hallDetails = HALLS.find(
    (h) => h.id === request.auditoriumId || h.dbId === request.dbAuditoriumId
  ) || {
    name: request.auditoriumName,
    location: 'Main Campus',
    seats: 300,
  }

  const slotInfo = getSlotTimes(request.period, request.startTime, request.endTime)
  const statusMeta = getUnifiedStatusMeta(request.rawStatus || request.overallStatus)

  const isPendingDean =
    request.overallStatus === REQUEST_STATUS.PENDING_DEAN ||
    request.rawStatus === 'APPROVED_BY_PRINCIPAL' ||
    request.rawStatus === 'PENDING_DEAN'

  const handleApprove = async () => {
    setIsSubmitting(true)
    try {
      const finalRemark = remarks.trim() || 'Approved.'
      await onApprove(request.id, finalRemark)
      setIsSubmitting(false)
      onClose()
    } catch (err) {
      console.error('Failed to approve in modal:', err)
      alert(err.message || 'Failed to approve request. Please check your connection and login status.')
      setIsSubmitting(false)
    }
  }

  const handleReject = async () => {
    const finalRemark = remarks.trim()
    if (!finalRemark) {
      setValidationError('Rejection reason is required.')
      if (remarksRef.current) {
        remarksRef.current.focus()
      }
      return
    }

    setValidationError('')
    setIsSubmitting(true)
    try {
      await onReject(request.id, 'Dean', finalRemark)
      setIsSubmitting(false)
      onClose()
    } catch (err) {
      console.error('Failed to reject in modal:', err)
      alert(err.message || 'Failed to reject request. Please check your connection and login status.')
      setIsSubmitting(false)
    }
  }

  const withinCapacity =
    !hallDetails.seats || !request.expectedParticipants || request.expectedParticipants <= hallDetails.seats

  return (
    <Sheet
      open={Boolean(request)}
      onClose={onClose}
      maxWidth="max-w-2xl"
      title={request.eventName}
      subtitle={`${request.department} · Submitted ${formatDisplayDate(request.createdAt)}`}
      badge={
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="brand" className="font-mono">
            {request.id}
          </Badge>
          <StatusBadge status={statusMeta.statusKey} labelOverride={statusMeta.label} />
        </div>
      }
      footer={
        <>
          <Button variant="outline" onClick={onClose} className="w-full sm:w-auto">
            Close
          </Button>

          {isPendingDean ? (
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <Button
                variant="destructive-outline"
                disabled={isSubmitting}
                onClick={handleReject}
                className="flex-1 sm:flex-none"
              >
                <X className="w-3.5 h-3.5" />
                <span>Reject</span>
              </Button>

              <Button
                variant="primary"
                disabled={isSubmitting}
                onClick={handleApprove}
                className="flex-1 sm:flex-none"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Approve &amp; Confirm</span>
              </Button>
            </div>
          ) : (
            <span className="text-xs text-[#475569] font-medium">
              Status: <strong className="text-[#0F172A]">{statusMeta.label}</strong>
            </span>
          )}
        </>
      }
    >
      {/* 1. Venue, Schedule & Attendance */}
      <section className="p-4 rounded-xl bg-[#F7F9FB] border border-[#E2E8F0] space-y-3">
        <h4 className="text-[11px] uppercase font-bold tracking-wider text-[#475569] border-b border-[#E2E8F0] pb-2">
          Venue &amp; Schedule
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div>
            <span className="text-[10px] uppercase font-bold tracking-wider text-[#64748B] block">
              Auditorium
            </span>
            <p className="font-bold text-[#0F172A] mt-0.5 flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-[#234060] shrink-0" />
              <span>{request.auditoriumName}</span>
            </p>
            <p className="text-[11px] text-[#64748B] mt-0.5">
              {hallDetails.location} · {hallDetails.seats} seats
            </p>
          </div>

          <div>
            <span className="text-[10px] uppercase font-bold tracking-wider text-[#64748B] block">
              Date &amp; Session
            </span>
            <p className="font-bold text-[#0F172A] mt-0.5 flex items-center gap-1.5 tabular-nums">
              <Calendar className="w-3.5 h-3.5 text-[#234060] shrink-0" />
              <span>{formatDisplayDate(request.date)}</span>
            </p>
            <p className="text-[11px] text-[#234060] font-semibold mt-0.5 flex items-center gap-1 tabular-nums">
              <Clock className="w-3 h-3 shrink-0" />
              <span>
                {slotInfo.name} ({slotInfo.start} – {slotInfo.end})
              </span>
            </p>
          </div>

          <div>
            <span className="text-[10px] uppercase font-bold tracking-wider text-[#64748B] block">
              Expected Participants
            </span>
            <p className="font-bold text-[#0F172A] mt-0.5 flex items-center gap-1.5 tabular-nums">
              <Users className="w-3.5 h-3.5 text-[#234060] shrink-0" />
              <span>{request.expectedParticipants} attendees</span>
            </p>
            <div className="mt-1">
              <Badge variant={withinCapacity ? 'emerald' : 'red'} className="text-[10px]">
                {withinCapacity ? 'Within Seating Limit' : 'Exceeds Capacity'}
              </Badge>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Requester & Staff Coordinator */}
      <section className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
        <div className="p-4 rounded-xl bg-[#F7F9FB] border border-[#E2E8F0] space-y-1.5">
          <h4 className="text-[11px] uppercase font-bold tracking-wider text-[#475569] border-b border-[#E2E8F0] pb-1.5 flex items-center gap-1.5">
            <User className="w-3.5 h-3.5 text-[#234060]" />
            <span>Requested By</span>
          </h4>
          <p className="text-sm font-bold text-[#0F172A]">{request.department}</p>
          {request.requesterEmail && (
            <p className="text-[#475569] flex items-center gap-1.5 break-all">
              <Mail className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
              <span>{request.requesterEmail}</span>
            </p>
          )}
          {(request.hodPhone || request.requesterPhone || request.phone) && (
            <p className="text-[#475569] flex items-center gap-1.5 font-mono tabular-nums">
              <Phone className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
              <span>{request.hodPhone || request.requesterPhone || request.phone}</span>
            </p>
          )}
        </div>

        <div className="p-4 rounded-xl bg-[#F7F9FB] border border-[#E2E8F0] space-y-1.5">
          <h4 className="text-[11px] uppercase font-bold tracking-wider text-[#475569] border-b border-[#E2E8F0] pb-1.5 flex items-center gap-1.5">
            <User className="w-3.5 h-3.5 text-[#234060]" />
            <span>Staff Raising the Booking</span>
          </h4>
          <p className="text-sm font-bold text-[#0F172A]">
            {request.bookingStaffName || request.staffName || 'Not specified'}
          </p>
          {(request.bookingStaffPhone || request.staffPhone) && (
            <div className="pt-0.5">
              <PhoneLink
                phone={request.bookingStaffPhone || request.staffPhone}
                variant="pill"
                className="text-xs"
                iconClassName="w-3.5 h-3.5 shrink-0"
              />
            </div>
          )}
        </div>
      </section>

      {/* 3. Purpose, Letter & Poster */}
      <section className="p-4 rounded-xl bg-[#F7F9FB] border border-[#E2E8F0] space-y-3 text-xs">
        <div className="space-y-1.5">
          <h4 className="text-[11px] uppercase font-bold tracking-wider text-[#475569] flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5 text-[#234060]" />
            <span>Event Purpose</span>
          </h4>
          <p className="text-[#1E293B] leading-relaxed bg-white p-3 rounded-lg border border-[#E2E8F0]">
            {request.purpose}
          </p>
        </div>

        <div className="space-y-1.5">
          <h4 className="text-[11px] uppercase font-bold tracking-wider text-[#475569] flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5 text-[#234060]" />
            <span>Signed Letter</span>
          </h4>
          {request.hasLetter ? (
            <div className="flex items-center justify-between gap-3 bg-white p-3 rounded-lg border border-[#E2E8F0]">
              <span className="text-[#1E293B] truncate">{request.letterFilename || 'Signed letter'}</span>
              <button
                type="button"
                onClick={() => {
                  setLetterError('')
                  api.bookings.openLetter(request.dbId).catch((err) => setLetterError(err.message))
                }}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#234060] hover:underline shrink-0"
              >
                <ExternalLink className="w-3 h-3" />
                <span>Open</span>
              </button>
            </div>
          ) : (
            <div className="py-3 text-center text-[#64748B] bg-white rounded-lg border border-[#E2E8F0]">
              No letter attached.
            </div>
          )}
          {letterError && <p className="text-[11px] text-red-700">{letterError}</p>}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <h4 className="text-[11px] uppercase font-bold tracking-wider text-[#475569] flex items-center gap-1.5">
              <ImageIcon className="w-3.5 h-3.5 text-[#234060]" />
              <span>Event Poster</span>
            </h4>
            {request.posterUrl && (
              <a
                href={request.posterUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#234060] hover:underline"
              >
                <ExternalLink className="w-3 h-3" />
                <span>Open Full Size</span>
              </a>
            )}
          </div>
          {request.posterUrl ? (
            <div className="bg-white p-2.5 rounded-lg border border-[#E2E8F0] flex items-center justify-center max-h-56 overflow-hidden">
              <img
                src={request.posterUrl}
                alt={`${request.eventName} Poster`}
                className="max-h-52 w-auto object-contain rounded"
              />
            </div>
          ) : (
            <div className="py-3 text-center text-[#64748B] bg-white rounded-lg border border-[#E2E8F0]">
              No poster uploaded.
            </div>
          )}
        </div>
      </section>

      {/* 4. Dean Review Remarks */}
      <section className="p-4 rounded-xl bg-[#F7F9FB] border border-[#E2E8F0] space-y-2">
        <h5 className="text-[11px] uppercase font-bold tracking-wider text-[#475569] flex items-center gap-1.5">
          <MessageSquare className="w-3.5 h-3.5 text-[#234060]" />
          <span>Dean Review Remarks</span>
        </h5>

        {isPendingDean ? (
            <div className="space-y-1.5">
              <textarea
                ref={remarksRef}
                rows={3}
                value={remarks}
                onChange={(e) => {
                  setRemarks(e.target.value)
                  if (validationError && e.target.value.trim()) {
                    setValidationError('')
                  }
                }}
                placeholder="Enter academic feedback or rejection reason (required if rejecting)..."
                className={`w-full p-3 rounded-xl border ${
                  validationError
                    ? 'border-red-500 focus:border-red-500 ring-2 ring-red-500/15'
                    : 'border-[#DCE3EC] focus:border-[#234060] focus:ring-2 focus:ring-[#234060]/15'
                } bg-white text-xs text-[#0F172A] placeholder:text-[#94A3B8] outline-none transition-all`}
              />
              {validationError && (
                <p className="text-xs text-red-600 font-semibold flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                  <span>{validationError}</span>
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {request.deanApproval?.remarks && (
                <div className="p-3 rounded-lg bg-white border border-[#E2E8F0] text-xs">
                  <p className="font-semibold text-[#0F172A]">
                    Dean ({request.deanApproval?.updatedBy || 'Dean'}):
                  </p>
                  <p className="text-[#475569] mt-0.5">{request.deanApproval.remarks}</p>
                </div>
              )}
            </div>
          )}
      </section>
    </Sheet>
  )
}
