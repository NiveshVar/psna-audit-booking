import { useState, useMemo } from 'react'
import { shrinkImage } from '../utils/shrinkImage'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  Clock,
  MapPin,
  XCircle,
  Upload,
  X,
  User,
  Phone,
  Send,
  CheckCircle2,
  FileText,
  Eye,
} from 'lucide-react'
import Navbar from './Navbar'
import { CalendarCard } from './DatePicker'
import { HALLS, mergeAuditoriumsWithHalls } from '../data/halls'
import { DEPARTMENTS, getHodForDepartment } from '../data/departments'
import { useBooking } from '../context/BookingContext'
import { PageHeader } from './ui/app-shell'
import { DialogModal } from './ui/sheet'
import { Button } from './ui/button'
import { NotificationBanner } from './ui/feedback'
import { formatTime12h } from '../utils/bookingFormatters'

// Accepts "02:00 PM" (form values) and "14:00" / "14:00:00" (times stored on bookings)
function timeToMinutes(timeStr) {
  if (!timeStr) return 0
  const match = String(timeStr).trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i)
  if (!match) return 0
  let hours = parseInt(match[1], 10)
  const minutes = parseInt(match[2], 10)
  if (match[3]) {
    const ampm = match[3].toUpperCase()
    if (ampm === 'PM' && hours < 12) hours += 12
    if (ampm === 'AM' && hours === 12) hours = 0
  }
  return hours * 60 + minutes
}

function dateKey(date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

const DEFAULT_SESSIONS = [
  {
    id: 'FN',
    label: 'FN',
    name: 'Forenoon Session',
    time: '09:00 AM – 01:00 PM',
    startTime: '09:00 AM',
    endTime: '01:00 PM',
    periods: 'Periods 1 – 4',
  },
  {
    id: 'AN',
    label: 'AN',
    name: 'Afternoon Session',
    time: '02:00 PM – 05:30 PM',
    startTime: '02:00 PM',
    endTime: '05:30 PM',
    periods: 'Periods 5 – 8',
  },
  {
    id: 'FULL_DAY',
    label: 'Full Day',
    name: 'Full Day Session',
    time: '09:00 AM – 05:30 PM',
    startTime: '09:00 AM',
    endTime: '05:30 PM',
    periods: 'Periods 1 – 8 (All Day)',
  },
]

const TIME_OPTIONS_START = [
  '08:00 AM', '08:30 AM', '09:00 AM', '09:30 AM', '10:00 AM', '10:30 AM',
  '11:00 AM', '11:30 AM', '12:00 PM', '12:30 PM', '01:00 PM', '01:30 PM',
  '02:00 PM', '02:30 PM', '03:00 PM', '03:30 PM', '04:00 PM', '04:30 PM', '05:00 PM'
]

const TIME_OPTIONS_END = [
  '09:00 AM', '09:30 AM', '10:00 AM', '10:30 AM', '11:00 AM', '11:30 AM',
  '12:00 PM', '12:30 PM', '01:00 PM', '01:30 PM', '02:00 PM', '02:30 PM',
  '03:00 PM', '03:30 PM', '04:00 PM', '04:30 PM', '05:00 PM', '05:30 PM', '06:00 PM'
]

export default function BookingPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { currentUser, createRequest, requests, auditoriumsList } = useBooking()

  const venues = useMemo(() => mergeAuditoriumsWithHalls(auditoriumsList), [auditoriumsList])

  // 1. Auditorium & Date
  const [selectedHallId, setSelectedHallId] = useState(() => {
    const requestedHall = searchParams.get('hall')
    if (requestedHall && HALLS.some((h) => h.id === requestedHall)) {
      return requestedHall
    }
    return HALLS[0].id
  })
  const [selectedDate, setSelectedDate] = useState(() => {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    return today
  })

  // 2. Time Slot / Session
  const [bookingMode, setBookingMode] = useState('SESSION') // 'SESSION' | 'CUSTOM'
  const [selectedSessionId, setSelectedSessionId] = useState('FN')
  const [customStartTime, setCustomStartTime] = useState('09:00 AM')
  const [customEndTime, setCustomEndTime] = useState('01:00 PM')

  // 3. Event Information
  const [selectedDepartment, setSelectedDepartment] = useState(() => {
    if (currentUser?.department && DEPARTMENTS.some((d) => d.name === currentUser.department)) {
      return currentUser.department
    }
    return DEPARTMENTS[0].name
  })
  const [eventName, setEventName] = useState('')
  const [staffName, setStaffName] = useState('')
  const [staffPhone, setStaffPhone] = useState('')
  const [eventPurpose, setEventPurpose] = useState('')

  // 4. Poster
  const [posterData, setPosterData] = useState(null) // { url, name, size }
  const [posterRawFile, setPosterRawFile] = useState(null)
  const [posterError, setPosterError] = useState('')

  // Signed permission letter: required for department accounts, optional for Principal / Management
  const [letterRawFile, setLetterRawFile] = useState(null)
  const [letterError, setLetterError] = useState('')
  const isDepartment = String(currentUser?.role || '').toUpperCase() === 'HOD'
  const requesterLabel = isDepartment
    ? currentUser?.department || 'Department'
    : currentUser?.role === 'MANAGEMENT'
    ? 'Management'
    : 'Principal'

  const handleLetterChange = async (e) => {
    setLetterError('')
    const picked = e.target.files?.[0]
    e.target.value = ''
    if (!picked) return
    const okType = /\.(pdf|jpe?g|png)$/i.test(picked.name) && /^(application\/pdf|image\/(jpeg|png))$/i.test(picked.type)
    if (!okType) {
      setLetterError('Upload the letter as a PDF, JPG or PNG file.')
      return
    }
    // Photos of the letter are made smaller (still clearly readable); PDFs are kept as they are
    const file = await shrinkImage(picked)
    if (file.size > 5 * 1024 * 1024) {
      setLetterError('The letter must be 5 MB or smaller.')
      return
    }
    setLetterRawFile(file)
    // A missing-letter warning no longer applies once a letter is attached
    setStepError((prev) => (/letter/i.test(prev) ? '' : prev))
  }

  // Submission & Feedback State
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submissionSuccess, setSubmissionSuccess] = useState(null)
  const [stepError, setStepError] = useState('')
  const [activeBookingModal, setActiveBookingModal] = useState(null)
  const [reviewOpen, setReviewOpen] = useState(false)
  const [reviewDetails, setReviewDetails] = useState(null)

  const selectedHall =
    venues.find((h) => h.id === selectedHallId || String(h.dbId) === String(selectedHallId)) ||
    venues[0] ||
    HALLS[0]
  const dKey = dateKey(selectedDate)

  // Load custom session timings from localStorage if set by Super Head
  const activeSessions = useMemo(() => {
    try {
      const saved = localStorage.getItem('auditoria_session_timings')
      if (saved) {
        const parsed = JSON.parse(saved)
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && parsed.FN && parsed.AN) {
          const fnStart = parsed.FN.start || '09:00 AM'
          const fnEnd = parsed.FN.end || '01:00 PM'
          const anStart = parsed.AN.start || '02:00 PM'
          const anEnd = parsed.AN.end || '05:30 PM'
          return [
            {
              id: 'FN',
              label: 'FN',
              name: parsed.FN.name || 'Forenoon Session',
              time: `${fnStart} – ${fnEnd}`,
              startTime: fnStart,
              endTime: fnEnd,
              periods: 'Periods 1 – 4',
            },
            {
              id: 'AN',
              label: 'AN',
              name: parsed.AN.name || 'Afternoon Session',
              time: `${anStart} – ${anEnd}`,
              startTime: anStart,
              endTime: anEnd,
              periods: 'Periods 5 – 8',
            },
            {
              id: 'FULL_DAY',
              label: 'Full Day',
              name: parsed.FULL_DAY?.name || 'Full Day Session',
              time: `${fnStart} – ${anEnd}`,
              startTime: fnStart,
              endTime: anEnd,
              periods: 'Periods 1 – 8 (All Day)',
            },
          ]
        }
      }
    } catch {
      // Ignore
    }
    return DEFAULT_SESSIONS
  }, [])

  // Date calculations
  const todayTime = useMemo(() => {
    const t = new Date()
    t.setHours(0, 0, 0, 0)
    return t.getTime()
  }, [])

  const handleJumpToToday = () => {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    setSelectedDate(today)
  }

  // Real-time conflict checking
  // Active (not cancelled / rejected) bookings for one hall on one day
  const getActiveBookingsFor = (hallId, dateStr) => {
    const matchedAud =
      venues.find((h) => h.id === hallId || String(h.dbId) === String(hallId)) || venues[0] || HALLS[0]
    const matchedName = matchedAud.name.toLowerCase()
    return requests.filter((r) => {
      const rAudName = (r.auditoriumName || '').toLowerCase()
      const isSameHall =
        r.auditoriumId === hallId ||
        (matchedAud.dbId != null && r.dbAuditoriumId === matchedAud.dbId) ||
        (rAudName && matchedName && (rAudName === matchedName || rAudName.includes(matchedName.split(' ')[0]) || matchedName.includes(rAudName.split(' ')[0])))
      const isCancelledOrRejected = [
        'CANCELLED', 'REJECTED', 'REJECTED_BY_DEAN', 'REJECTED_BY_PRINCIPAL', 'REJECTED_BY_HALL_ADMIN'
      ].includes(r.rawStatus) || r.overallStatus === 'REJECTED'
      return r.date === dateStr && isSameHall && !isCancelledOrRejected
    })
  }

  const getSlotStatusInfo = (hallId, dateStr, sessionId = null, customStart = null, customEnd = null) => {
    const activeBookings = getActiveBookingsFor(hallId, dateStr)

    if (activeBookings.length === 0) {
      return { statusType: 'GREEN', statusLabel: 'Available', booking: null }
    }

    // When checking day-level status for calendar cells (no specific session/custom hours provided)
    if (!sessionId && !customStart) {
      const confirmed = activeBookings.find(
        (b) =>
          b.overallStatus === 'CONFIRMED' ||
          b.rawStatus === 'CONFIRMED' ||
          b.overallStatus === 'APPROVED_BOOKED'
      )
      if (confirmed) {
        return { statusType: 'RED', statusLabel: 'Fully Booked', booking: confirmed }
      }
      const pending = activeBookings.find(
        (b) => b.overallStatus !== 'REJECTED' && b.rawStatus !== 'CANCELLED'
      )
      if (pending) {
        return { statusType: 'YELLOW', statusLabel: 'Pending Approval', booking: pending }
      }
      return { statusType: 'GREEN', statusLabel: 'Available', booking: null }
    }

    let slotStart = 540 // 09:00 AM
    let slotEnd = 780   // 01:00 PM

    if (sessionId === 'FN') {
      slotStart = 540
      slotEnd = 780
    } else if (sessionId === 'AN') {
      slotStart = 840  // 02:00 PM
      slotEnd = 1050 // 05:30 PM
    } else if (sessionId === 'FULL_DAY') {
      slotStart = 540
      slotEnd = 1050
    } else if (customStart && customEnd) {
      slotStart = timeToMinutes(customStart)
      slotEnd = timeToMinutes(customEnd)
    }

    let confirmedConflict = null
    let pendingConflict = null

    for (const b of activeBookings) {
      let bStart = 540
      let bEnd = 780
      if (b.startTime && b.endTime) {
        bStart = timeToMinutes(b.startTime)
        bEnd = timeToMinutes(b.endTime)
      } else if (b.period === 'AN') {
        bStart = 840
        bEnd = 1050
      } else if (b.period === 'FULL_DAY') {
        bStart = 540
        bEnd = 1050
      }

      const isFullDayClash = b.period === 'FULL_DAY' || sessionId === 'FULL_DAY'
      const isTimeClash = (bStart < slotEnd && bEnd > slotStart) || isFullDayClash

      if (isTimeClash) {
        const isConfirmed = b.overallStatus === 'CONFIRMED' || b.rawStatus === 'CONFIRMED' || b.overallStatus === 'APPROVED_BOOKED'
        if (isConfirmed) {
          if (!confirmedConflict) confirmedConflict = b
        } else {
          if (!pendingConflict) pendingConflict = b
        }
      }
    }

    if (confirmedConflict) {
      return { statusType: 'RED', statusLabel: 'Confirmed / Booked', booking: confirmedConflict }
    }

    if (pendingConflict) {
      let label = 'Under Pending Approval'
      if (pendingConflict.rawStatus === 'PENDING_DEAN') label = 'Pending – Dean Approval'
      else if (pendingConflict.rawStatus === 'PENDING_PRINCIPAL') label = 'Pending – Dean Approval'
      else if (pendingConflict.rawStatus === 'PENDING_HALL_ADMIN' || pendingConflict.rawStatus === 'PENDING_ADMIN') label = 'Pending – Hall Admin Approval'

      return { statusType: 'YELLOW', statusLabel: label, booking: pendingConflict }
    }

    return { statusType: 'GREEN', statusLabel: 'Available', booking: null }
  }

  // Poster Upload handling (strictly JPG, JPEG, PNG matching backend uploadMiddleware)
  const handlePosterChange = async (e) => {
    setPosterError('')
    const picked = e.target.files?.[0]
    if (!picked) return

    const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png']
    const hasValidExt = /\.(jpe?g|png)$/i.test(picked.name || '')
    const mimeLower = (picked.type || '').toLowerCase()
    const hasValidMime = allowedTypes.includes(mimeLower)

    if (!hasValidExt || !hasValidMime) {
      e.target.value = ''
      setPosterError('Only JPG and PNG images are allowed for event posters.')
      return
    }

    const file = await shrinkImage(picked)
    if (file.size > 5 * 1024 * 1024) {
      e.target.value = ''
      setPosterError('Poster image size must be less than 5MB.')
      return
    }

    setPosterRawFile(file)
    const reader = new FileReader()
    reader.onload = (uploadEvent) => {
      setPosterData({
        url: uploadEvent.target.result,
        name: file.name,
        size: `${(file.size / 1024).toFixed(1)} KB`,
      })
    }
    reader.readAsDataURL(file)
  }

  const handleRemovePoster = () => {
    setPosterData(null)
    setPosterRawFile(null)
    setPosterError('')
  }

  // Active slot status for current configuration
  const currentSlotStatus = getSlotStatusInfo(
    selectedHall.id,
    dKey,
    bookingMode === 'SESSION' ? selectedSessionId : null,
    customStartTime,
    customEndTime
  )

  const cleanStaffPhone = staffPhone.replace(/\D/g, '')

  // Form Submission
  // Validates the form. Without { confirmed: true } it opens the review step; the review's
  // "Confirm booking" calls it again with confirmed: true to submit.
  const handleFinalSubmit = async (e, { confirmed = false } = {}) => {
    if (e?.preventDefault) e.preventDefault()
    setStepError('')

    // 1. Validate Auditorium & Date
    if (!selectedHallId) {
      setStepError('Please select a campus auditorium.')
      document.getElementById('section-auditorium')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      return
    }
    if (!selectedDate) {
      setStepError('Please select a reservation date.')
      document.getElementById('section-auditorium')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      return
    }
    if (selectedDate.getTime() < todayTime) {
      setStepError('Selected date cannot be in the past. Please select today or an upcoming date.')
      document.getElementById('section-auditorium')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      return
    }

    // 2. Validate Time Slot
    if (bookingMode === 'SESSION' && !selectedSessionId) {
      setStepError('Please choose a session slot (Forenoon, Afternoon, or Full Day).')
      document.getElementById('section-time')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      return
    }
    if (bookingMode === 'CUSTOM') {
      const startMin = timeToMinutes(customStartTime)
      const endMin = timeToMinutes(customEndTime)
      if (endMin <= startMin) {
        setStepError('Custom End Time must be later than Start Time.')
        document.getElementById('section-time')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
        return
      }
    }

    // 3. Validate Event Details
    if (!eventName.trim()) {
      setStepError('Please enter the Event Title / Banner Name.')
      document.getElementById('section-event')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      return
    }
    if (isDepartment && !staffName.trim()) {
      setStepError('Please enter the name of the staff member raising this booking.')
      document.getElementById('section-event')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      return
    }
    if ((isDepartment || cleanStaffPhone.length > 0) && cleanStaffPhone.length !== 10) {
      setStepError('Please enter a valid 10-digit staff phone number.')
      document.getElementById('section-event')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      return
    }

    // 4. Signed letter (departments only; the poster is optional for everyone)
    if (isDepartment && !letterRawFile) {
      setStepError('Please upload the permission letter signed by the Principal.')
      document.getElementById('section-poster')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      return
    }

    // 5. Final Conflict Check
    let chosenPeriodCode = 'FN'
    let periodSlotName = 'FN (Forenoon)'
    let startTime = '09:00 AM'
    let endTime = '01:00 PM'

    if (bookingMode === 'SESSION') {
      const sessObj = activeSessions.find((s) => s.id === selectedSessionId)
      chosenPeriodCode = selectedSessionId
      periodSlotName = sessObj?.name || (selectedSessionId === 'FULL_DAY' ? 'Full Day Session' : selectedSessionId === 'FN' ? 'Forenoon Session' : 'Afternoon Session')
      startTime = sessObj?.startTime || (selectedSessionId === 'FULL_DAY' ? '09:00 AM' : selectedSessionId === 'FN' ? '09:00 AM' : '02:00 PM')
      endTime = sessObj?.endTime || (selectedSessionId === 'FULL_DAY' ? '05:30 PM' : selectedSessionId === 'FN' ? '01:00 PM' : '05:30 PM')
    } else {
      startTime = customStartTime
      endTime = customEndTime
      const startMin = timeToMinutes(customStartTime)
      const endMin = timeToMinutes(customEndTime)
      chosenPeriodCode = startMin < 780 && endMin <= 780 ? 'FN' : startMin >= 780 ? 'AN' : 'FULL_DAY'
      periodSlotName = `Custom Timing (${customStartTime} – ${customEndTime})`
    }

    const statusCheck = getSlotStatusInfo(
      selectedHall.id,
      dKey,
      bookingMode === 'SESSION' ? chosenPeriodCode : null,
      startTime,
      endTime
    )

    if (statusCheck.statusType === 'RED') {
      setActiveBookingModal({
        ...statusCheck,
        timeString: `${startTime} – ${endTime}`,
        date: dKey,
        auditoriumName: selectedHall.name,
      })
      setStepError('This slot is already booked. Please choose another session or date.')
      setReviewOpen(false)
      return
    }

    if (!confirmed) {
      setReviewDetails({ period: periodSlotName, startTime, endTime })
      setReviewOpen(true)
      return
    }

    setIsSubmitting(true)

    try {
      const deptName = currentUser?.department || selectedDepartment
      const hodName = currentUser?.name || getHodForDepartment(deptName)
      const hodEmail = currentUser?.email || 'hod@college.edu'
      const hodPhone = currentUser?.phone || null

      const newReq = await createRequest({
        eventName: eventName.trim() || `${deptName} Department Event`,
        department: deptName,
        hodName,
        requesterEmail: hodEmail,
        hodPhone,
        booking_staff_name: staffName.trim(),
        booking_staff_phone: cleanStaffPhone,
        staffName: staffName.trim(),
        staffPhone: cleanStaffPhone,
        auditoriumId: selectedHall.id,
        dbAuditoriumId: selectedHall.dbId,
        auditoriumName: selectedHall.name,
        date: dKey,
        period: chosenPeriodCode,
        period_slot: periodSlotName,
        startTime,
        endTime,
        purpose: eventPurpose.trim() || 'Department academic seminar and presentation session.',
        posterUrl: posterData?.url || null,
        posterName: posterData?.name || null,
        posterFile: posterRawFile,
        letterFile: letterRawFile,
      })

      setSubmissionSuccess({
        reqId: newReq.id,
        hall: selectedHall.name,
        date: selectedDate.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
        session: `${periodSlotName} (${startTime} – ${endTime})`,
        eventName: eventName.trim(),
      })

      // Reset form
      setEventName('')
      setStaffName('')
      setStaffPhone('')
      setEventPurpose('')
      setPosterData(null)
      setPosterRawFile(null)
      setLetterRawFile(null)
      setReviewOpen(false)
    } catch (err) {
      console.error('Error submitting booking:', err)
      setStepError(err.message || 'Failed to submit booking request.')
      setReviewOpen(false)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#F7F9FB] text-[#0F172A]">
      <Navbar />

      <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-5 pb-14">
        <PageHeader
          title="Book an auditorium"
          description="Choose a hall, date and session, then add the event details."
          actions={
            <span className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#EEF3F8] border border-[#234060]/15 text-xs font-semibold text-[#234060]">
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              <span>
                {selectedHall.name} · <strong className="tabular-nums">{dKey}</strong>
              </span>
            </span>
          }
        />


        {stepError && (
          <NotificationBanner
            variant="error"
            title="Please check the form"
            message={stepError}
            onDismiss={() => setStepError('')}
            className="bg-[#FEF2F2]"
          />
        )}

        <div className="space-y-6">
          <div className="space-y-6">
            {/* SECTION 1: AUDITORIUM & DATE SELECTION */}
            <section id="section-auditorium" className="wm-card p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#EDF2F7] pb-3.5">
                <div className="flex items-start gap-2.5">
                  <span className="w-6.5 h-6.5 rounded-lg bg-[#234060] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                    1
                  </span>
                  <div>
                    <h2 className="text-base sm:text-lg font-bold text-[#0F172A]">
                      Hall and date
                    </h2>
                    <p className="text-xs text-[#475569] mt-0.5">
                      Green is free, yellow is awaiting the Dean, red is booked.
                    </p>
                  </div>
                </div>

              </div>

              <div className="max-w-md">
                <label htmlFor="booking-hall" className="block text-[13px] font-medium text-[#475569] mb-1.5">Auditorium *</label>
                <select
                  id="booking-hall"
                  value={selectedHallId}
                  onChange={(e) => setSelectedHallId(e.target.value)}
                  className="w-full h-10.5 rounded-xl border border-[#CBD5E1] bg-white px-3.5 text-sm text-[#0F172A] outline-none focus:border-[#234060] focus:ring-2 focus:ring-[#234060]/15 transition"
                >
                  {venues.map((hall) => (
                    <option key={hall.id} value={hall.id}>
                      {hall.name} · {hall.seats} seats
                    </option>
                  ))}
                </select>
                {selectedHall.location && (
                  <p className="text-xs text-[#64748B] mt-1.5">{selectedHall.location}</p>
                )}
              </div>

              {/* Full month calendar: every day colour-coded by availability for the selected hall */}
              <div className="grid grid-cols-1 md:grid-cols-[minmax(0,420px)_1fr] gap-4 items-start">
                <CalendarCard
                  selectedDate={selectedDate}
                  onSelectDate={(newDate) => setSelectedDate(newDate)}
                  disablePast={true}
                  getSlotStatus={(dStr) => getSlotStatusInfo(selectedHallId, dStr)}
                  showLegend={true}
                  className="max-w-[420px] md:mx-0"
                />

                {(() => {
                  const dayStatus = getSlotStatusInfo(selectedHallId, dKey)
                  // Sessions still free on this day (the day can be red while a morning or afternoon is open)
                  const freeSessions = activeSessions.filter(
                    (sess) => sess.id !== 'FULL_DAY' && getSlotStatusInfo(selectedHallId, dKey, sess.id).statusType === 'GREEN'
                  )
                  const partlyBooked = dayStatus.statusType === 'RED' && freeSessions.length > 0
                  const freeNames = freeSessions.map((sess) => sess.name.replace(/ Session$/, '')).join(' and ')
                  const statusLabel = partlyBooked ? 'Partly booked' : dayStatus.statusType === 'RED' ? 'Fully booked' : dayStatus.statusLabel
                  const tone =
                    partlyBooked
                      ? 'bg-[#FFEDD5] text-[#9A3412] border-[#FDBA74]'
                      : dayStatus.statusType === 'RED'
                      ? 'bg-[#FEE2E2] text-[#991B1B] border-[#FCA5A5]'
                      : dayStatus.statusType === 'YELLOW'
                      ? 'bg-[#FFEDD5] text-[#9A3412] border-[#FDBA74]'
                      : 'bg-[#DCFCE7] text-[#14532D] border-[#86EFAC]'
                  const hint =
                    partlyBooked
                      ? `Some of this day is booked. Still free: ${freeNames}.`
                      : dayStatus.statusType === 'RED'
                      ? 'This day is fully booked. Please pick another date.'
                      : dayStatus.statusType === 'YELLOW'
                      ? 'Another request is awaiting approval on this day. You can still check the sessions below.'
                      : 'No bookings yet on this day. Choose a session below.'
                  return (
                    <div className="rounded-2xl border border-[#E2E8F0] bg-[#F7F9FB] p-4 space-y-3">
                      <div className="text-[13px] font-medium text-[#475569]">Selected date</div>
                      <div className="text-lg font-bold text-[#0F172A] leading-tight">
                        {selectedDate.toLocaleDateString('en-IN', {
                          weekday: 'long',
                          day: 'numeric',
                          month: 'long',
                          year: 'numeric',
                        })}
                      </div>
                      <div className="text-xs font-medium text-[#475569]">{selectedHall.name}</div>
                      <span
                        className={`inline-flex items-center px-2.5 py-1 rounded-full border text-xs font-bold ${tone}`}
                      >
                        {statusLabel}
                      </span>
                      <p className="text-xs text-[#475569] leading-relaxed">{hint}</p>
                      {(() => {
                        const dayBookings = getActiveBookingsFor(selectedHallId, dKey).sort((a, b) =>
                          String(a.startTime || '').localeCompare(String(b.startTime || ''))
                        )
                        if (dayBookings.length === 0) return null
                        return (
                          <ul className="space-y-2 pt-1">
                            {dayBookings.map((b) => {
                              const confirmed = b.rawStatus === 'CONFIRMED'
                              return (
                                <li
                                  key={b.dbId ?? b.id}
                                  className={`rounded-xl border px-3 py-2 text-xs ${
                                    confirmed ? 'bg-[#FEF2F2] border-[#FECACA]' : 'bg-[#FFFBEB] border-[#FDE68A]'
                                  }`}
                                >
                                  <p className="font-semibold text-[#0F172A]">
                                    {b.department} · {b.eventName}
                                  </p>
                                  <p className="text-[#475569] mt-0.5">
                                    {b.startTime && b.endTime
                                      ? `${formatTime12h(b.startTime)} – ${formatTime12h(b.endTime)}`
                                      : b.periodName}
                                    {b.bookingStaffName ? ` · ${b.bookingStaffName}` : ''}
                                  </p>
                                  <p className={`mt-0.5 font-semibold ${confirmed ? 'text-[#991B1B]' : 'text-[#92400E]'}`}>
                                    {confirmed ? 'Booked' : 'Awaiting Dean approval'}
                                  </p>
                                </li>
                              )
                            })}
                          </ul>
                        )
                      })()}
                      <button
                        type="button"
                        onClick={handleJumpToToday}
                        className="text-xs font-semibold text-[#234060] hover:underline"
                      >
                        Jump to today
                      </button>
                    </div>
                  )
                })()}
              </div>
            </section>

            {/* SECTION 2: TIME SLOT & SESSION SCHEDULE */}
            <section id="section-time" className="wm-card p-5 sm:p-6 space-y-5">
              <div className="border-b border-[#EDF2F7] pb-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <span className="w-6.5 h-6.5 rounded-lg bg-[#234060] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                    2
                  </span>
                  <div>
                    <h2 className="text-base sm:text-lg font-bold text-[#0F172A]">
                      Session
                    </h2>
                    <p className="text-xs text-[#475569] mt-0.5">
                      Pick a standard session or enter custom hours.
                    </p>
                  </div>
                </div>

                <div className="inline-flex items-center gap-1 bg-[#F1F5F9] p-1 rounded-xl border border-[#E2E8F0] self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => setBookingMode('SESSION')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                      bookingMode === 'SESSION'
                        ? 'bg-[#234060] text-white shadow-2xs'
                        : 'text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    Standard Sessions
                  </button>
                  <button
                    type="button"
                    onClick={() => setBookingMode('CUSTOM')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                      bookingMode === 'CUSTOM'
                        ? 'bg-[#234060] text-white shadow-2xs'
                        : 'text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    Custom Hours
                  </button>
                </div>
              </div>

              {bookingMode === 'SESSION' ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {activeSessions.map((sess) => {
                    const isSelected = selectedSessionId === sess.id
                    const status = getSlotStatusInfo(selectedHall.id, dKey, sess.id)

                    return (
                      <div
                        key={sess.id}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            if (status.statusType === 'RED' || status.statusType === 'YELLOW') {
                              setActiveBookingModal({
                                ...status,
                                timeString: sess.time,
                                date: dKey,
                                auditoriumName: selectedHall.name,
                              })
                            } else {
                              setSelectedSessionId(sess.id)
                            }
                          }
                        }}
                        onClick={() => {
                          if (status.statusType === 'RED' || status.statusType === 'YELLOW') {
                            setActiveBookingModal({
                              ...status,
                              timeString: sess.time,
                              date: dKey,
                              auditoriumName: selectedHall.name,
                            })
                          } else {
                            setSelectedSessionId(sess.id)
                          }
                        }}
                        className={`p-4.5 rounded-2xl border-2 transition-all cursor-pointer bg-white ${
                          isSelected
                            ? 'border-[#234060] ring-2 ring-[#234060]/15 shadow-sm'
                            : 'border-[#E2E8F0] hover:border-[#CBD5E1] shadow-2xs'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-3">
                          <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-lg bg-[#F1F5F9] text-[#0F172A] border border-[#E2E8F0]">
                            {sess.label}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase border ${
                              status.statusType === 'RED'
                                ? 'bg-red-50 text-red-700 border-red-200'
                                : status.statusType === 'YELLOW'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            }`}
                          >
                            {status.statusLabel}
                          </span>
                        </div>

                        <h3 className="font-bold text-sm text-[#0F172A]">{sess.name}</h3>
                        <p className="text-xs text-[#475569] mt-1 flex items-center gap-1.5 font-mono tabular-nums">
                          <Clock className="w-3.5 h-3.5 text-[#234060]" />
                          <span>{sess.time}</span>
                        </p>
                        <p className="text-[11px] text-[#475569] mt-1">{sess.periods}</p>

                        <div className="mt-3.5 pt-2.5 border-t border-[#EDF2F7] flex items-center justify-between text-xs font-semibold">
                          <span className={isSelected ? 'text-[#234060]' : 'text-[#475569]'}>
                            {isSelected ? '✓ Slot Selected' : 'Click to Select'}
                          </span>
                          {status.statusType !== 'GREEN' && (
                            <span className="text-[11px] text-[#234060] underline">View Details</span>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <div className="bg-[#F7F9FB] rounded-2xl border border-[#E2E8F0] p-5 max-w-xl space-y-4">
                  <h3 className="font-bold text-sm text-[#0F172A]">Specify Custom Timing Range</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[13px] font-medium text-[#475569] mb-1.5">
                        Start time
                      </label>
                      <select
                        value={customStartTime}
                        onChange={(e) => setCustomStartTime(e.target.value)}
                        className="w-full h-10.5 rounded-xl border border-[#CBD5E1] bg-white px-3 text-xs sm:text-sm font-semibold text-[#0F172A] outline-none focus:border-[#234060] focus:ring-2 focus:ring-[#234060]/15"
                      >
                        {TIME_OPTIONS_START.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[13px] font-medium text-[#475569] mb-1.5">
                        End time
                      </label>
                      <select
                        value={customEndTime}
                        onChange={(e) => setCustomEndTime(e.target.value)}
                        className="w-full h-10.5 rounded-xl border border-[#CBD5E1] bg-white px-3 text-xs sm:text-sm font-semibold text-[#0F172A] outline-none focus:border-[#234060] focus:ring-2 focus:ring-[#234060]/15"
                      >
                        {TIME_OPTIONS_END.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-white border border-[#E2E8F0] flex items-center justify-between text-xs">
                    <span className="font-medium text-[#475569]">Conflict Status:</span>
                    <span
                      className={`font-bold ${
                        currentSlotStatus.statusType === 'RED'
                          ? 'text-red-700'
                          : currentSlotStatus.statusType === 'YELLOW'
                          ? 'text-amber-700'
                          : 'text-emerald-700'
                      }`}
                    >
                      {currentSlotStatus.statusLabel}
                    </span>
                  </div>
                </div>
              )}
            </section>

            {/* SECTION 3: EVENT & DEPARTMENT DETAILS */}
            <section id="section-event" className="wm-card p-5 sm:p-6 space-y-5">
              <div className="border-b border-[#EDF2F7] pb-3.5 flex items-start gap-2.5">
                <span className="w-6.5 h-6.5 rounded-lg bg-[#234060] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                  3
                </span>
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-[#0F172A]">
                    Event details
                  </h2>
                </div>
              </div>

              <div className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[13px] font-medium text-[#475569] mb-1.5">
                      Department
                    </label>
                    {currentUser?.department || !isDepartment ? (
                      // Department comes from the signed-in account and is submitted as-is, so it is not editable
                      <input
                        type="text"
                        value={requesterLabel}
                        readOnly
                        disabled
                        title="Taken from your login account"
                        className="w-full h-10.5 rounded-xl border border-[#E2E8F0] bg-[#F1F5F9] px-3.5 text-xs sm:text-sm font-semibold text-[#475569] cursor-not-allowed select-none outline-none"
                      />
                    ) : (
                      <select
                        value={selectedDepartment}
                        onChange={(e) => setSelectedDepartment(e.target.value)}
                        className="w-full h-10.5 rounded-xl border border-[#CBD5E1] bg-white px-3.5 text-xs sm:text-sm font-semibold text-[#0F172A] outline-none focus:border-[#234060] focus:ring-2 focus:ring-[#234060]/15 transition"
                      >
                        {DEPARTMENTS.map((dept) => (
                          <option key={dept.name} value={dept.name}>
                            {dept.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div>
                    <label className="block text-[13px] font-medium text-[#475569] mb-1.5">
                      Raised by
                    </label>
                    <input
                      type="text"
                      value={currentUser?.name || requesterLabel}
                      readOnly
                      disabled
                      className="w-full h-10.5 rounded-xl border border-[#E2E8F0] bg-[#F1F5F9] px-3.5 text-xs sm:text-sm font-semibold text-[#475569] cursor-not-allowed select-none outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[13px] font-medium text-[#475569] mb-1.5">
                    Event name *
                  </label>
                  <input
                    type="text"
                    value={eventName}
                    onChange={(e) => setEventName(e.target.value)}
                    className="w-full h-10.5 rounded-xl border border-[#CBD5E1] bg-white px-3.5 text-xs sm:text-sm text-[#0F172A] placeholder:text-[#94A3B8] outline-none focus:border-[#234060] focus:ring-2 focus:ring-[#234060]/15 transition"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[13px] font-medium text-[#475569] mb-1.5">
                      {isDepartment ? 'Staff name (raising the booking) *' : 'Contact name (optional)'}
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        value={staffName}
                        onChange={(e) => setStaffName(e.target.value)}
                        className="w-full h-10.5 rounded-xl border border-[#CBD5E1] bg-white px-3.5 pr-10 text-xs sm:text-sm text-[#0F172A] placeholder:text-[#94A3B8] outline-none focus:border-[#234060] focus:ring-2 focus:ring-[#234060]/15 transition"
                      />
                      <User className="w-4 h-4 text-[#94A3B8] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[13px] font-medium text-[#475569] mb-1.5">
                      {isDepartment ? 'Staff phone number *' : 'Contact phone (optional)'}
                    </label>
                    <div className="relative">
                      <input
                        type="tel"
                        value={staffPhone}
                        onChange={(e) => setStaffPhone(e.target.value)}
                        maxLength={10}
                        className="w-full h-10.5 rounded-xl border border-[#CBD5E1] bg-white px-3.5 pr-10 text-xs sm:text-sm text-[#0F172A] placeholder:text-[#94A3B8] font-mono outline-none focus:border-[#234060] focus:ring-2 focus:ring-[#234060]/15 transition"
                      />
                      <Phone className="w-4 h-4 text-[#94A3B8] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4">
                  <div>
                    <label className="block text-[13px] font-medium text-[#475569] mb-1.5">
                      Purpose (optional)
                    </label>
                    <input
                      type="text"
                      value={eventPurpose}
                      onChange={(e) => setEventPurpose(e.target.value)}
                      className="w-full h-10.5 rounded-xl border border-[#CBD5E1] bg-white px-3.5 text-xs sm:text-sm text-[#0F172A] placeholder:text-[#94A3B8] outline-none focus:border-[#234060] focus:ring-2 focus:ring-[#234060]/15 transition"
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* SECTION 4: POSTER UPLOAD */}
            <section id="section-poster" className="wm-card p-5 sm:p-6 space-y-5">
              <div className="border-b border-[#EDF2F7] pb-3.5 flex items-start gap-2.5">
                <span className="w-6.5 h-6.5 rounded-lg bg-[#234060] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                  4
                </span>
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-[#0F172A]">
                    Letter & Poster
                  </h2>
                  <p className="text-xs text-[#475569] mt-0.5">
                    {isDepartment
                      ? 'Attach the permission letter signed by the Principal. The poster is optional.'
                      : 'Both the letter and the poster are optional.'}
                  </p>
                </div>
              </div>

              <div className="max-w-lg space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-[13px] font-medium text-[#0F172A]">
                    {isDepartment ? 'Signed permission letter *' : 'Permission letter (optional)'}
                  </label>
                  <span className="text-[11px] text-[#475569]">PDF (up to 5 MB), JPG or PNG</span>
                </div>
                {letterError && <p className="text-xs text-red-600 font-semibold">{letterError}</p>}
                {letterRawFile ? (
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-[#F7F9FB] px-3.5 py-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <FileText className="w-5 h-5 text-[#234060] shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#0F172A] truncate">{letterRawFile.name}</p>
                        <p className="text-[11px] text-[#64748B]">{(letterRawFile.size / 1024).toFixed(0)} KB</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        // Let the requester check they attached the right file before submitting
                        const url = URL.createObjectURL(letterRawFile)
                        window.open(url, '_blank')
                        setTimeout(() => URL.revokeObjectURL(url), 60000)
                      }}
                      className="h-8 px-2.5 rounded-lg text-xs font-semibold text-[#234060] hover:bg-[#EEF3F8] shrink-0"
                    >
                      View
                    </button>
                    <button
                      type="button"
                      onClick={() => setLetterRawFile(null)}
                      aria-label="Remove letter"
                      className="w-8 h-8 rounded-lg text-red-600 hover:bg-red-50 flex items-center justify-center shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <label className="flex items-center gap-3 p-4 rounded-xl border-2 border-dashed border-[#CBD5E1] hover:border-[#234060] bg-[#F7F9FB] hover:bg-[#EEF3F8]/60 transition cursor-pointer">
                    <div className="w-10 h-10 rounded-xl bg-[#EEF3F8] border border-[#234060]/15 text-[#234060] flex items-center justify-center shrink-0">
                      <Upload className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="font-semibold text-sm text-[#0F172A]">Upload letter</p>
                      <p className="text-xs text-[#475569]">Scan or photo of the letter signed by the Principal</p>
                    </div>
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                      onChange={handleLetterChange}
                      className="hidden"
                    />
                  </label>
                )}
              </div>

              <div className="max-w-lg space-y-3 pt-2">
                <div className="flex items-center justify-between">
                  <label className="text-[13px] font-medium text-[#0F172A]">
                    Event poster (optional)
                  </label>
                  <span className="text-[11px] text-[#475569]">JPG or PNG</span>
                </div>

                {posterError && (
                  <p className="text-xs text-red-600 font-semibold">{posterError}</p>
                )}

                {!posterData ? (
                  <label className="flex flex-col items-center justify-center p-6 rounded-2xl border-2 border-dashed border-[#CBD5E1] hover:border-[#234060] bg-[#F7F9FB] hover:bg-[#EEF3F8]/60 transition cursor-pointer min-h-[160px] text-center">
                    <div className="w-12 h-12 rounded-2xl bg-[#EEF3F8] border border-[#234060]/15 text-[#234060] flex items-center justify-center mb-3">
                      <Upload className="w-5.5 h-5.5" />
                    </div>
                    <p className="font-bold text-sm text-[#0F172A]">Upload poster</p>
                    <p className="text-xs text-[#475569] mt-1 max-w-xs leading-relaxed">Optional</p>
                    <input
                      type="file"
                      accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                      onChange={handlePosterChange}
                      className="hidden"
                    />
                  </label>
                ) : (
                  <div className="rounded-2xl border border-[#E2E8F0] bg-[#F7F9FB] p-3.5 space-y-3">
                    <div className="relative rounded-xl overflow-hidden bg-white border border-[#E2E8F0] max-h-60 flex items-center justify-center">
                      <img
                        src={posterData.url}
                        alt="Event Poster Preview"
                        className="object-contain max-h-60 w-full"
                      />
                      <button
                        type="button"
                        onClick={handleRemovePoster}
                        className="absolute top-2.5 right-2.5 w-8 h-8 rounded-full bg-red-600 text-white flex items-center justify-center font-bold text-xs shadow-md hover:bg-red-700 transition"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between text-xs text-[#475569] px-1">
                      <span className="font-semibold text-[#0F172A] truncate max-w-[190px]">
                        {posterData.name}
                      </span>
                      <span className="font-mono text-[11px]">{posterData.size}</span>
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* Review and submit */}
            <div className="wm-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <p className="text-sm text-[#475569]">Check your details on the next step before the request goes to the Dean.</p>
              <Button type="button" variant="primary" size="lg" onClick={() => handleFinalSubmit()} disabled={isSubmitting} className="w-full sm:w-auto">
                <Eye className="w-4 h-4" />
                <span>Review booking</span>
              </Button>
            </div>
          </div>

        </div>
      </main>

      {/* Confirmation after the request is sent */}
      <DialogModal
        open={Boolean(submissionSuccess)}
        onClose={() => setSubmissionSuccess(null)}
        title="Request sent to the Dean"
        subtitle="You will be notified when the Dean approves or rejects it."
        icon={CheckCircle2}
        maxWidth="max-w-md"
        footer={
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
            <Button variant="outline" onClick={() => { setSubmissionSuccess(null); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>
              Book another hall
            </Button>
            <Button variant="primary" onClick={() => navigate(isDepartment ? '/profile' : '/overview?tab=mine')}>
              View my requests
            </Button>
          </div>
        }
      >
        {submissionSuccess && (
          <dl className="divide-y divide-[#EDF2F7] rounded-xl border border-[#E2E8F0] px-4 text-sm">
            {[
              ['Request', submissionSuccess.reqId],
              ['Event', submissionSuccess.eventName],
              ['Hall', submissionSuccess.hall],
              ['Date', submissionSuccess.date],
              ['Session', submissionSuccess.session],
              ['Status', 'Awaiting the Dean'],
            ]
              .filter(([, v]) => v)
              .map(([label, value]) => (
                <div key={label} className="grid grid-cols-[90px_1fr] gap-3 py-2.5">
                  <dt className="text-[#64748B]">{label}</dt>
                  <dd className="text-[#0F172A] font-medium break-words">{value}</dd>
                </div>
              ))}
          </dl>
        )}
      </DialogModal>

      {/* Review step: preview of everything before the request is sent */}
      <DialogModal
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        title="Review your booking"
        subtitle="Check the details. Edit if anything is wrong, or confirm to send it to the Dean."
        icon={Eye}
        maxWidth="max-w-lg"
        footer={
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
            <Button variant="outline" onClick={() => setReviewOpen(false)} disabled={isSubmitting}>
              Edit
            </Button>
            <Button variant="primary" onClick={() => handleFinalSubmit(null, { confirmed: true })} disabled={isSubmitting}>
              <Send className="w-4 h-4" />
              <span>{isSubmitting ? 'Sending…' : 'Confirm booking'}</span>
            </Button>
          </div>
        }
      >
        <dl className="divide-y divide-[#EDF2F7] rounded-xl border border-[#E2E8F0] px-4 text-sm">
          {[
            ['Hall', `${selectedHall.name} · ${selectedHall.seats} seats`],
            ['Date', selectedDate.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })],
            ['Session', reviewDetails ? `${reviewDetails.period} (${reviewDetails.startTime} – ${reviewDetails.endTime})` : ''],
            ['Department', requesterLabel],
            ['Event', eventName.trim()],
            ['Purpose', eventPurpose.trim()],
            ['Staff', [staffName.trim(), staffPhone.trim()].filter(Boolean).join(' · ')],
            ['Signed letter', letterRawFile ? letterRawFile.name : isDepartment ? 'Missing' : 'Not attached'],
            ['Poster', posterRawFile ? posterRawFile.name : 'Not attached'],
          ]
            .filter(([, v]) => v)
            .map(([label, value]) => (
              <div key={label} className="grid grid-cols-[110px_1fr] gap-3 py-2.5">
                <dt className="text-[#64748B]">{label}</dt>
                <dd className="text-[#0F172A] font-medium break-words">{value}</dd>
              </div>
            ))}
        </dl>
      </DialogModal>

      {/* Occupied / Pending Slot Modal */}
      <DialogModal
        open={Boolean(activeBookingModal)}
        onClose={() => setActiveBookingModal(null)}
        title={activeBookingModal?.booking?.eventName || 'Slot Information'}
        subtitle={`Status: ${activeBookingModal?.statusLabel || ''}`}
        icon={activeBookingModal?.statusType === 'RED' ? XCircle : Clock}
        maxWidth="max-w-md"
        footer={
          <Button type="button" onClick={() => setActiveBookingModal(null)}>
            Close Details
          </Button>
        }
      >
        {activeBookingModal && (
          <div className="space-y-4">
            <div>
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold tracking-wide uppercase border ${
                  activeBookingModal.statusType === 'RED'
                    ? 'bg-red-50 text-red-700 border-red-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {activeBookingModal.statusType === 'RED' ? (
                  <>
                    <XCircle className="w-3.5 h-3.5 shrink-0" />
                    CONFIRMED BOOKING
                  </>
                ) : (
                  <>
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    UNDER PENDING APPROVAL
                  </>
                )}
              </span>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-2 border-b border-[#EDF2F7]">
                <span className="text-[#475569] font-medium">Department</span>
                <span className="font-bold text-[#0F172A]">
                  {activeBookingModal.booking?.department || 'N/A'}
                </span>
              </div>
              <div className="flex justify-between py-2 border-b border-[#EDF2F7]">
                <span className="text-[#475569] font-medium">Staff Coordinator</span>
                <span className="font-bold text-[#0F172A]">
                  {activeBookingModal.booking?.bookingStaffName ||
                    activeBookingModal.booking?.staffName ||
                    'N/A'}
                </span>
              </div>
              {(activeBookingModal.booking?.bookingStaffPhone ||
                activeBookingModal.booking?.staffPhone) && (
                <div className="flex justify-between py-2 border-b border-[#EDF2F7]">
                  <span className="text-[#475569] font-medium">Contact Phone</span>
                  <span className="font-mono font-bold text-[#0F172A]">
                    {activeBookingModal.booking?.bookingStaffPhone ||
                      activeBookingModal.booking?.staffPhone}
                  </span>
                </div>
              )}
              <div className="flex justify-between py-2 border-b border-[#EDF2F7]">
                <span className="text-[#475569] font-medium">Auditorium</span>
                <span className="font-bold text-[#0F172A]">
                  {activeBookingModal.auditoriumName || selectedHall.name}
                </span>
              </div>
              <div className="flex justify-between py-2">
                <span className="text-[#475569] font-medium">Slot Time</span>
                <span className="font-bold font-mono text-[#0F172A]">
                  {activeBookingModal.timeString}
                </span>
              </div>
            </div>
          </div>
        )}
      </DialogModal>
    </div>
  )
}
