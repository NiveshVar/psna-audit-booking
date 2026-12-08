import { useState, useEffect, useRef } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import Navbar from './Navbar'
import EventHistorySection from './EventHistorySection'
import ReportsPanel from './ReportsPanel'
import NoShowReporter from './NoShowReporter'
import DownloadsPanel from './DownloadsPanel'
import { useBooking } from '../context/BookingContext'
import api from '../services/api'
import { REQUEST_STATUS } from '../data/mockData'
import { DEPARTMENTS, formatDepartmentLabel } from '../data/departments'
import { HALLS, getControllerForAuditorium } from '../data/halls'
import {
  getSlotTimes,
  formatDisplayDate,
  formatTimelineDate,
  getUnifiedStatusMeta,
  bookingMatchesHall,
} from '../utils/bookingFormatters'
import {
  Clock,
  FileWarning,
  Download,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Info,
  X,
  Check,
  ArrowRight,
  Phone,
  RefreshCw,
  Calendar,
  Users,
  Building2,
  Ban,
  Headphones,
  Trash2,
  Plus,
  User,
  Wrench,
  FileText,
  ExternalLink,
  Eye,
  Settings,
  Mail,
  Lock,
} from 'lucide-react'
import { Button, buttonVariantClass } from './ui/button'
import { Card, CardContent } from './ui/card'
import { PhoneLink } from './ui/phone-link'
import { PendingRequestSummaryCard } from './ui/pending-request-summary-card'
import { Badge, StatusBadge } from './ui/badge'
import { SegmentedTabs } from './ui/tabs'
import { MetricCard } from './ui/stat-card'
import { DialogModal } from './ui/sheet'
import { PageHeader } from './ui/app-shell'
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

export default function ProfilePage() {
  const location = useLocation()
  const navigate = useNavigate()
  const {
    currentUser,
    requests,
    auditoriumsList,
    latestConfirmationAlert,
    clearConfirmationAlert,
    approveByDean,
    approveByAuditoriumHead,
    rejectRequest,
    cancelHodBooking,
    refreshLiveData,
    updateAccountProfile,
    changeAccountPassword,
  } = useBooking()

  const role = currentUser?.role
  const isHallAdmin = role === 'AUDITORIUM HEAD' || role === 'ADMIN'
  const isPrincipal = role === 'PRINCIPAL'
  const isDean = role === 'DEAN'
  const isHod = role === 'HOD'
  const hallsSource = auditoriumsList?.length ? auditoriumsList : HALLS

  const [activeTab, setActiveTab] = useState('pending') // 'pending' | 'all' | 'venues' | 'history' | 'reports' | 'settings'
  const [reportsRefreshKey, setReportsRefreshKey] = useState(0)
  const [remarksInput, setRemarksInput] = useState({})
  const [techniciansInput, setTechniciansInput] = useState({})
  const [filterDept, setFilterDept] = useState('ALL')
  const [filterStatus, setFilterStatus] = useState('ALL')
  const [selectedRequestDetails, setSelectedRequestDetails] = useState(null)
  const [modalRemarks, setModalRemarks] = useState('')
  const [modalRejectError, setModalRejectError] = useState('')
  const modalRemarksRef = useRef(null)
  const [cancellingRequest, setCancellingRequest] = useState(null)
  const [confirmationToast, setConfirmationToast] = useState(null)
  const [processingId, setProcessingId] = useState(null)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [dbTechniciansList, setDbTechniciansList] = useState([])
  const [accountModalOpen, setAccountModalOpen] = useState(false)
  const [profileEmailInput, setProfileEmailInput] = useState('')
  const [profilePhoneInput, setProfilePhoneInput] = useState('')
  const [profileStatusMsg, setProfileStatusMsg] = useState({ type: '', text: '' })
  const [isSavingProfile, setIsSavingProfile] = useState(false)
  const [currentPasswordInput, setCurrentPasswordInput] = useState('')
  const [newPasswordInput, setNewPasswordInput] = useState('')
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('')
  const [passwordStatusMsg, setPasswordStatusMsg] = useState({ type: '', text: '' })
  const [isChangingPassword, setIsChangingPassword] = useState(false)

  const openRequestDetails = (req) => {
    setSelectedRequestDetails(req)
    setModalRemarks('')
    setModalRejectError('')
  }

  const closeRequestDetails = () => {
    setSelectedRequestDetails(null)
    setModalRemarks('')
    setModalRejectError('')
  }

  const syncAccountSettingsFields = () => {
    setProfileEmailInput(currentUser?.email || '')
    setProfilePhoneInput(currentUser?.phone || '')
    setProfileStatusMsg({ type: '', text: '' })
    setCurrentPasswordInput('')
    setNewPasswordInput('')
    setConfirmPasswordInput('')
    setPasswordStatusMsg({ type: '', text: '' })
  }

  const openAccountSettingsModal = () => {
    syncAccountSettingsFields()
    setAccountModalOpen(true)
  }

  const handleSaveHodAccountProfile = async (e) => {
    e.preventDefault()
    setProfileStatusMsg({ type: '', text: '' })
    const cleanEmail = profileEmailInput.trim().toLowerCase()
    const cleanPhone = profilePhoneInput.trim()

    if (!cleanEmail || !cleanEmail.includes('@')) {
      setProfileStatusMsg({ type: 'error', text: 'Please enter a valid institutional email address.' })
      return
    }

    setIsSavingProfile(true)
    try {
      await updateAccountProfile({ email: cleanEmail, phone: cleanPhone })
      setProfileStatusMsg({ type: 'success', text: 'Email and phone number updated successfully.' })
      setConfirmationToast('Department account contact details updated.')
      setTimeout(() => setConfirmationToast(null), 3500)
    } catch (err) {
      setProfileStatusMsg({ type: 'error', text: err.message || 'Failed to update email and phone.' })
    } finally {
      setIsSavingProfile(false)
    }
  }

  const handleResetHodPassword = async (e) => {
    e.preventDefault()
    setPasswordStatusMsg({ type: '', text: '' })

    if (!currentPasswordInput) {
      setPasswordStatusMsg({ type: 'error', text: 'Please enter your current password.' })
      return
    }
    if (newPasswordInput.trim().length < 8) {
      setPasswordStatusMsg({ type: 'error', text: 'New password must be at least 8 characters long.' })
      return
    }
    if (newPasswordInput !== confirmPasswordInput) {
      setPasswordStatusMsg({ type: 'error', text: 'New password and confirm password do not match.' })
      return
    }

    setIsChangingPassword(true)
    try {
      await changeAccountPassword({
        currentPassword: currentPasswordInput,
        newPassword: newPasswordInput.trim(),
      })
      setCurrentPasswordInput('')
      setNewPasswordInput('')
      setConfirmPasswordInput('')
      setPasswordStatusMsg({ type: 'success', text: 'Password updated successfully.' })
    } catch (err) {
      setPasswordStatusMsg({ type: 'error', text: err.message || 'Unable to verify current password.' })
    } finally {
      setIsChangingPassword(false)
    }
  }

  const searchParams = new URLSearchParams(location.search)
  const urlTab = searchParams.get('tab')
  const urlBooking = searchParams.get('booking')

  useEffect(() => {
    const validTabs = ['pending', 'all', 'venues', 'history', 'settings', 'reports', 'downloads']
    if (urlTab && validTabs.includes(urlTab)) {
      if (urlTab === 'settings' && isHod) {
        setActiveTab('settings')
        setProfileEmailInput(currentUser?.email || '')
        setProfilePhoneInput(currentUser?.phone || '')
      } else if (urlTab !== 'settings') {
        setActiveTab(urlTab)
      }
    } else if (location.state?.tab === 'history') {
      setActiveTab('history')
    } else {
      setActiveTab((prev) => (prev === 'history' || prev === 'settings' ? 'pending' : prev))
    }
  }, [urlTab, location.state, isHod, currentUser?.email, currentUser?.phone])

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

    const actionablePrincipal =
      match.rawStatus === 'PENDING_PRINCIPAL' || match.overallStatus === REQUEST_STATUS.PENDING_PRINCIPAL
    const actionableAdmin = isActionableForHallAdmin(match)

    if (isPrincipal && (urlTab === 'pending' || !urlTab) && !actionablePrincipal) {
      setActiveTab('all')
    } else if (isHallAdmin && (urlTab === 'pending' || !urlTab) && !actionableAdmin) {
      setActiveTab('all')
    }

    setSelectedRequestDetails(match)
    setModalRemarks('')
    setModalRejectError('')
    navigate(urlTab === 'history' ? '/profile?tab=history' : '/profile', { replace: true })
  }, [urlBooking, urlTab, requests, isPrincipal, isHallAdmin, navigate])

  useEffect(() => {
    if (isHallAdmin) {
      api.staff
        .getTechnicians()
        .then((res) => {
          if (res && res.technicians) {
            setDbTechniciansList(res.technicians)
          }
        })
        .catch(() => {})
    }
  }, [isHallAdmin])

  if (!currentUser) {
    return (
      <div className="min-h-screen bg-[#F7F9FB] flex items-center justify-center p-4">
        <Card className="p-8 text-center max-w-sm w-full">
          <p className="text-[#0F172A] font-semibold text-sm">
            User session not found or expired.
          </p>
          <Link
            to="/login"
            className="mt-4 inline-flex items-center gap-1.5 text-xs text-[#234060] font-semibold hover:underline"
          >
            <span>Go to Login Page</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </Card>
      </div>
    )
  }

  const handleTabChange = (newTab) => {
    setActiveTab(newTab)
    if (newTab === 'settings') {
      syncAccountSettingsFields()
      if (urlTab !== 'settings') {
        navigate('/profile?tab=settings', { replace: true })
      }
    } else if (newTab === 'history') {
      if (urlTab !== 'history') {
        navigate('/profile?tab=history', { replace: true })
      }
    } else if (urlTab === 'history' || urlTab === 'settings') {
      navigate('/profile', { replace: true })
    }
  }

  const getTechsForRequest = (req) => {
    if (techniciansInput[req.id]) return techniciansInput[req.id]
    return [{ name: '', phone: '', email: '', role: 'Sound & Audio / Stage Technician' }]
  }

  const addTechRow = (reqId) => {
    setTechniciansInput((prev) => {
      const current = prev[reqId] || [
        { name: '', phone: '', email: '', role: 'Sound & Audio / Stage Technician' },
      ]
      return {
        ...prev,
        [reqId]: [
          ...current,
          { name: '', phone: '', email: '', role: 'Stage & Electrical Technician' },
        ],
      }
    })
  }

  const updateTechRow = (reqId, index, field, value) => {
    setTechniciansInput((prev) => {
      const current = prev[reqId] || [
        { name: '', phone: '', email: '', role: 'Sound & Audio / Stage Technician' },
      ]
      const updated = [...current]
      updated[index] = { ...updated[index], [field]: value }
      return { ...prev, [reqId]: updated }
    })
  }

  const removeTechRow = (reqId, index) => {
    setTechniciansInput((prev) => {
      const current = prev[reqId] || [
        { name: '', phone: '', role: 'Sound & Audio / Stage Technician' },
      ]
      if (current.length <= 1) return prev
      return {
        ...prev,
        [reqId]: current.filter((_, i) => i !== index),
      }
    })
  }

  const handleRemarkChange = (id, text) => {
    setRemarksInput((prev) => ({ ...prev, [id]: text }))
  }

  // Strictly role-scoped actionable queues
  const renderAssignedTechSupport = (req) => {
    const isConfirmedReq =
      req.overallStatus === REQUEST_STATUS.CONFIRMED ||
      req.rawStatus === 'CONFIRMED' ||
      req.auditoriumHeadApproval?.status === 'APPROVED'
    if (!isConfirmedReq) return null

    const hasList = Array.isArray(req.allocatedTechnicians) && req.allocatedTechnicians.length > 0
    const fallbackController = getControllerForAuditorium(req.auditoriumId || req.auditoriumName)

    return (
      <div className="p-3.5 rounded-xl bg-[#F7F9FB] border border-[#E2E8F0] space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#0F172A] flex items-center gap-1.5">
            <Headphones className="w-3.5 h-3.5 text-[#234060] shrink-0" />
            <span>Assigned Technical Support</span>
          </span>
          <Badge variant="brand">
            {hasList ? `${req.allocatedTechnicians.length} Assigned` : 'Venue Controller'}
          </Badge>
        </div>

        {hasList ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {req.allocatedTechnicians.map((tech, tIdx) => (
              <div
                key={tIdx}
                className="bg-white p-2.5 rounded-lg border border-[#E2E8F0] flex items-center justify-between gap-2 text-xs"
              >
                <span className="font-semibold text-[#0F172A] flex items-center gap-1.5 truncate">
                  <User className="w-3.5 h-3.5 text-[#234060] shrink-0" />
                  {tech.name || 'Technician'}
                </span>
                {tech.phone ? (
                  <PhoneLink phone={tech.phone} variant="pill" className="text-[11px] shrink-0" />
                ) : (
                  <span className="font-mono text-[11px] text-[#475569] shrink-0">
                    Control Room
                  </span>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="bg-white p-2.5 rounded-lg border border-[#E2E8F0] flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[#0F172A]">
              {req.allocatedWorkerName || fallbackController.name}
            </span>
            <PhoneLink
              phone={req.allocatedWorkerPhone || fallbackController.phone}
              variant="pill"
              className="text-[11px] shrink-0"
            />
          </div>
        )}
      </div>
    )
  }

  const isActionableForPrincipal = (r) =>
    r.rawStatus === 'PENDING_PRINCIPAL' || r.overallStatus === REQUEST_STATUS.PENDING_PRINCIPAL

  const isActionableForDean = (r) =>
    r.rawStatus === 'APPROVED_BY_PRINCIPAL' ||
    r.rawStatus === 'PENDING_DEAN' ||
    r.overallStatus === REQUEST_STATUS.PENDING_DEAN

  // Hall Admin works on confirmed, upcoming bookings that have no technicians yet
  const todayKeyStr = (() => {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  })()
  const isActionableForHallAdmin = (r) =>
    ['APPROVED_BY_DEAN', 'PENDING_ADMIN', 'ADMIN_CHECKING', 'ARRANGEMENTS_CHECKED'].includes(r.rawStatus) ||
    (r.rawStatus === 'CONFIRMED' &&
      String(r.date || '') >= todayKeyStr &&
      !(Array.isArray(r.allocatedTechnicians) && r.allocatedTechnicians.length > 0))

  const isModalActionablePrincipal = Boolean(
    selectedRequestDetails && isPrincipal && isActionableForPrincipal(selectedRequestDetails)
  )
  const isModalActionableDean = Boolean(
    selectedRequestDetails && isDean && isActionableForDean(selectedRequestDetails)
  )
  const isModalActionableHallAdmin = Boolean(
    selectedRequestDetails && isHallAdmin && isActionableForHallAdmin(selectedRequestDetails)
  )
  const canApproveInModal = isModalActionablePrincipal || isModalActionableDean
  const canRejectInModal =
    isModalActionablePrincipal || isModalActionableDean || isModalActionableHallAdmin

  const handleModalApprove = async () => {
    if (!selectedRequestDetails || processingId) return
    const req = selectedRequestDetails
    setProcessingId(req.id)
    try {
      if (isModalActionableDean) {
        await approveByDean(req.id, modalRemarks.trim() || 'Approved.')
        setConfirmationToast(`Request ${req.id} approved and confirmed.`)
      }
      setTimeout(() => setConfirmationToast(null), 4000)
      closeRequestDetails()
    } catch (err) {
      alert(err.message || 'Failed to approve request.')
    } finally {
      setProcessingId(null)
    }
  }

  const handleModalReject = async () => {
    if (!selectedRequestDetails || processingId) return
    const req = selectedRequestDetails
    const reason = modalRemarks.trim()
    if (!reason) {
      setModalRejectError('Rejection reason is required.')
      if (modalRemarksRef.current) {
        modalRemarksRef.current.focus()
      }
      return
    }
    const roleLabel = isModalActionablePrincipal
      ? 'Principal'
      : isModalActionableDean
      ? 'Dean'
      : 'Hall Admin'
    setModalRejectError('')
    setProcessingId(req.id)
    try {
      await rejectRequest(req.id, roleLabel, reason)
      setConfirmationToast(`Request ${req.id} rejected.`)
      setTimeout(() => setConfirmationToast(null), 4000)
      closeRequestDetails()
    } catch (err) {
      alert(err.message || 'Failed to reject request.')
    } finally {
      setProcessingId(null)
    }
  }

  const isOwnHodBooking = (r) => {
    const emailMatch =
      r.requesterEmail &&
      currentUser.email &&
      r.requesterEmail.toLowerCase().trim() === currentUser.email.toLowerCase().trim()
    const deptMatch =
      r.department &&
      currentUser.department &&
      r.department.toLowerCase().trim() === currentUser.department.toLowerCase().trim()
    return Boolean(emailMatch || deptMatch)
  }

  const pendingRequestsForUser = requests.filter((r) => {
    if (isPrincipal) return isActionableForPrincipal(r)
    if (isDean) return isActionableForDean(r)
    if (isHallAdmin) return isActionableForHallAdmin(r)
    return isOwnHodBooking(r)
  })

  const filteredAllRequests = requests.filter((r) => {
    const matchDept = filterDept === 'ALL' || r.department === filterDept
    let matchStatus = true
    if (filterStatus === 'ALL') {
      matchStatus = true
    } else if (filterStatus === 'PENDING') {
      matchStatus =
        r.overallStatus === REQUEST_STATUS.PENDING_DEAN ||
        r.overallStatus === REQUEST_STATUS.PENDING_PRINCIPAL
    } else if (filterStatus === 'APPROVED') {
      matchStatus = r.overallStatus === REQUEST_STATUS.APPROVED
    } else if (filterStatus === 'CONFIRMED') {
      matchStatus =
        r.overallStatus === REQUEST_STATUS.CONFIRMED ||
        r.overallStatus === 'APPROVED_BOOKED' ||
        r.rawStatus === 'CONFIRMED'
    } else if (filterStatus === 'REJECTED') {
      matchStatus =
        r.overallStatus === REQUEST_STATUS.REJECTED ||
        r.overallStatus === 'REJECTED' ||
        String(r.rawStatus).startsWith('REJECT')
    } else {
      matchStatus = r.overallStatus === filterStatus
    }
    return matchDept && matchStatus
  })

  // Role-accurate KPI metrics
  const totalCount = requests.length
  const hallAdminPendingCount = requests.filter(isActionableForHallAdmin).length
  const confirmedCount = requests.filter(
    (r) =>
      r.overallStatus === REQUEST_STATUS.CONFIRMED ||
      r.rawStatus === 'CONFIRMED' ||
      r.overallStatus === REQUEST_STATUS.APPROVED_BOOKED
  ).length
  const rejectedCount = requests.filter(
    (r) =>
      r.overallStatus === REQUEST_STATUS.REJECTED ||
      r.rawStatus === 'CANCELLED' ||
      String(r.rawStatus).startsWith('REJECT')
  ).length

  const hodDeptRequests = isHod ? requests.filter(isOwnHodBooking) : requests
  const hodPendingCount = hodDeptRequests.filter(
    (r) =>
      r.overallStatus === REQUEST_STATUS.PENDING_PRINCIPAL ||
      r.overallStatus === REQUEST_STATUS.PENDING_DEAN ||
      r.overallStatus === REQUEST_STATUS.APPROVED
  ).length
  const hodConfirmedCount = hodDeptRequests.filter(
    (r) => r.overallStatus === REQUEST_STATUS.CONFIRMED || r.rawStatus === 'CONFIRMED'
  ).length
  const hodRejectedCount = hodDeptRequests.filter(
    (r) =>
      r.overallStatus === REQUEST_STATUS.REJECTED ||
      r.rawStatus === 'CANCELLED' ||
      String(r.rawStatus).startsWith('REJECT')
  ).length

  const renderStatusPill = (req) => {
    const meta = getUnifiedStatusMeta(req?.rawStatus || req?.overallStatus || req)
    return <StatusBadge status={meta.statusKey} labelOverride={meta.label} />
  }

  const getInfoBannerText = (r) => {
    const isConfirmed = r.rawStatus === 'CONFIRMED' || r.overallStatus === REQUEST_STATUS.CONFIRMED
    const hasTechs = Array.isArray(r.allocatedTechnicians) && r.allocatedTechnicians.length > 0
    if (r.rawStatus === 'CANCELLED' || r.overallStatus === 'CANCELLED') return 'This request was withdrawn or cancelled.'
    if (r.deanApproval?.status === 'REJECTED' || String(r.rawStatus).includes('REJECT')) {
      return `The Dean rejected this request: "${r.deanApproval?.remarks || r.rejectionReason || 'No reason given.'}"`
    }
    if (isConfirmed && hasTechs) return 'Confirmed. Technicians have been assigned for your event.'
    if (isConfirmed) return 'Confirmed by the Dean. The Hall Admin will assign technicians.'
    return 'Sent to the Dean for approval.'
  }

  const renderPipeline = (r) => {
    const isCancelled = r.rawStatus === 'CANCELLED' || r.overallStatus === 'CANCELLED'
    const isRejected = r.deanApproval?.status === 'REJECTED' || String(r.rawStatus).includes('REJECT')
    const isConfirmed = r.rawStatus === 'CONFIRMED' || r.overallStatus === REQUEST_STATUS.CONFIRMED
    const hasTechs = Array.isArray(r.allocatedTechnicians) && r.allocatedTechnicians.length > 0

    const done = 'bg-[#EEF3F8] border-[#234060]/20 text-[#234060]'
    const current = 'bg-amber-50 border-amber-300 text-amber-900'
    const idle = 'bg-[#F7F9FB] border-[#E2E8F0] text-[#64748B]'
    const failed = 'bg-red-50 border-red-200 text-red-800'
    const success = 'bg-emerald-50 border-emerald-200 text-emerald-800'

    const steps = [
      { title: '1. Submitted', state: done, label: r.department, date: r.createdAt },
      {
        title: '2. Dean',
        state: isRejected ? failed : isConfirmed ? done : isCancelled ? idle : current,
        label: isRejected ? 'Rejected' : isConfirmed ? 'Approved' : isCancelled ? 'Withdrawn' : 'Awaiting',
        date: isConfirmed || isRejected ? r.deanApproval?.updatedAt : null,
      },
      {
        title: '3. Technicians',
        state: hasTechs ? success : isConfirmed ? current : idle,
        label: hasTechs ? 'Assigned' : isConfirmed ? 'Hall Admin assigning' : '—',
        date: hasTechs ? r.auditoriumHeadApproval?.updatedAt : null,
      },
    ]

    return (
      <div className="mt-4 pt-4 border-t border-[#EDF2F7] space-y-2.5">
        <p className="text-[11px] font-bold uppercase tracking-wider text-[#475569]">Progress</p>
        <div className="grid grid-cols-3 gap-2 text-center text-xs">
          {steps.map((step) => (
            <div key={step.title} className={`p-2.5 rounded-xl border flex flex-col justify-between ${step.state}`}>
              <div>
                <p className="font-bold text-[#0F172A]">{step.title}</p>
                <p className="text-[11px] font-semibold truncate">{step.label}</p>
              </div>
              {formatTimelineDate(step.date) && (
                <p className="text-[10px] opacity-80 mt-1 font-mono tabular-nums">{formatTimelineDate(step.date)}</p>
              )}
            </div>
          ))}
        </div>
        <div
          className={`p-3 rounded-xl border flex items-center gap-2 text-xs font-medium ${
            isRejected
              ? 'bg-red-50 border-red-200 text-red-900'
              : isCancelled
              ? 'bg-[#F1F5F9] border-[#E2E8F0] text-[#475569]'
              : isConfirmed
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-[#EEF3F8] border-[#234060]/18 text-[#234060]'
          }`}
        >
          {isRejected ? (
            <XCircle className="w-4 h-4 text-red-600 shrink-0" />
          ) : isCancelled ? (
            <Ban className="w-4 h-4 text-[#64748B] shrink-0" />
          ) : isConfirmed ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <Info className="w-4 h-4 text-[#234060] shrink-0" />
          )}
          <span>{getInfoBannerText(r)}</span>
        </div>
      </div>
    )
  }

  const tabItems = [
    {
      value: 'pending',
      label: isHod ? 'My Requests' : isHallAdmin ? 'Assign Technicians' : 'Pending',
      count: pendingRequestsForUser.length,
      highlight: pendingRequestsForUser.length > 0 && !isHod,
    },
    {
      value: 'all',
      label: 'All Requests',
      count: requests.length,
    },
    {
      value: 'venues',
      label: 'Auditoriums',
      count: hallsSource.length,
    },
    ...(isHallAdmin
      ? [
          {
            value: 'history',
            label: 'Event History',
            icon: Clock,
          },
          {
            value: 'reports',
            label: 'Reports',
            icon: FileWarning,
          },
        ]
      : []),
    {
      value: 'downloads',
      label: 'Downloads',
      icon: Download,
    },
    ...(isHod
      ? [
          {
            value: 'settings',
            label: 'Settings',
            icon: Settings,
          },
        ]
      : []),
  ]

  const headerConfig = isHallAdmin
    ? {
        eyebrow: 'Hall Admin',
        title: 'Hall Operations',
        description: 'Assign technicians to confirmed bookings and report no-shows.',
      }
    : {
        eyebrow: 'Department',
        title: formatDepartmentLabel(currentUser.department),
        description: 'Your booking requests and their progress.',
      }

  const renderAccountSettingsForms = (gridLayout = false) => (
    <div className={gridLayout ? 'grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs' : 'space-y-5 text-xs'}>
      {/* Section 1: Email & Phone */}
      <form
        onSubmit={handleSaveHodAccountProfile}
        className="p-4 sm:p-5 rounded-2xl bg-[#F7F9FB] border border-[#E2E8F0] space-y-3"
      >
        <div className="flex items-center gap-2 border-b border-[#E2E8F0] pb-2">
          <Mail className="w-3.5 h-3.5 text-[#234060]" />
          <h4 className="font-bold text-[#0F172A] uppercase tracking-wider text-[11px]">
            Department Contact Details
          </h4>
        </div>

        {profileStatusMsg.text && (
          <div
            className={`p-2.5 rounded-lg border text-xs font-medium ${
              profileStatusMsg.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            {profileStatusMsg.text}
          </div>
        )}

        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-[#475569] mb-1">
            Department Email *
          </label>
          <input
            type="email"
            value={profileEmailInput}
            onChange={(e) => setProfileEmailInput(e.target.value)}
            placeholder="e.g. hod.it@college.edu"
            className="w-full h-9.5 rounded-xl border border-[#DCE3EC] bg-white px-3 text-xs font-mono text-[#0F172A] outline-none focus:border-[#234060] focus:ring-2 focus:ring-[#234060]/12"
            required
          />
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-[#475569] mb-1">
            Mobile / Phone Number
          </label>
          <input
            type="tel"
            value={profilePhoneInput}
            onChange={(e) => setProfilePhoneInput(e.target.value)}
            placeholder="Enter 10-digit mobile number"
            className="w-full h-9.5 rounded-xl border border-[#DCE3EC] bg-white px-3 text-xs font-mono text-[#0F172A] outline-none focus:border-[#234060] focus:ring-2 focus:ring-[#234060]/12"
          />
        </div>

        <div className="flex justify-end pt-1">
          <Button type="submit" variant="primary" size="sm" disabled={isSavingProfile}>
            {isSavingProfile ? 'Saving...' : 'Save Contact Details'}
          </Button>
        </div>
      </form>

      {/* Section 2: Reset Password with Current Password Verification */}
      <form
        onSubmit={handleResetHodPassword}
        className="p-4 sm:p-5 rounded-2xl bg-[#F7F9FB] border border-[#E2E8F0] space-y-3"
      >
        <div className="flex items-center gap-2 border-b border-[#E2E8F0] pb-2">
          <Lock className="w-3.5 h-3.5 text-[#234060]" />
          <h4 className="font-bold text-[#0F172A] uppercase tracking-wider text-[11px]">
            Reset Login Password
          </h4>
        </div>

        {passwordStatusMsg.text && (
          <div
            className={`p-2.5 rounded-lg border text-xs font-medium ${
              passwordStatusMsg.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            {passwordStatusMsg.text}
          </div>
        )}

        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-[#475569] mb-1">
            Current Password *
          </label>
          <input
            type="password"
            value={currentPasswordInput}
            onChange={(e) => setCurrentPasswordInput(e.target.value)}
            placeholder="Enter current password"
            className="w-full h-9.5 rounded-xl border border-[#DCE3EC] bg-white px-3 text-xs font-mono text-[#0F172A] outline-none focus:border-[#234060] focus:ring-2 focus:ring-[#234060]/12"
            required
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-[#475569] mb-1">
              New Password *
            </label>
            <input
              type="password"
              value={newPasswordInput}
              onChange={(e) => setNewPasswordInput(e.target.value)}
              placeholder="Minimum 8 characters"
              className="w-full h-9.5 rounded-xl border border-[#DCE3EC] bg-white px-3 text-xs font-mono text-[#0F172A] outline-none focus:border-[#234060] focus:ring-2 focus:ring-[#234060]/12"
              required
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-[#475569] mb-1">
              Confirm New Password *
            </label>
            <input
              type="password"
              value={confirmPasswordInput}
              onChange={(e) => setConfirmPasswordInput(e.target.value)}
              placeholder="Re-enter new password"
              className="w-full h-9.5 rounded-xl border border-[#DCE3EC] bg-white px-3 text-xs font-mono text-[#0F172A] outline-none focus:border-[#234060] focus:ring-2 focus:ring-[#234060]/12"
              required
            />
          </div>
        </div>

        <div className="flex justify-end pt-1">
          <Button type="submit" variant="primary" size="sm" disabled={isChangingPassword}>
            {isChangingPassword ? 'Updating...' : 'Reset Password'}
          </Button>
        </div>
      </form>
    </div>
  )

  return (
    <div className="min-h-screen bg-[#F7F9FB] text-[#0F172A]">
      <Navbar />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-24 space-y-6">
        {/* Slim Role-Focused Workspace Header */}
        <PageHeader
          eyebrow={headerConfig.eyebrow}
          title={headerConfig.title}
          description={headerConfig.description}
          actions={
            <div className="flex flex-wrap items-center gap-2.5">
              {isHod && (
                <Link to="/booking" className={buttonVariantClass('primary', 'md')}>
                  + New Booking Request
                </Link>
              )}
              {isHod && (
                <Button variant="outline" onClick={openAccountSettingsModal}>
                  <Settings className="w-3.5 h-3.5 text-[#234060]" />
                  <span>Account Settings</span>
                </Button>
              )}
              <Button
                variant="outline"
                disabled={isRefreshing}
                onClick={async () => {
                  setIsRefreshing(true)
                  try {
                    await refreshLiveData()
                    setConfirmationToast('Data synchronized with database.')
                    setTimeout(() => setConfirmationToast(null), 3000)
                  } finally {
                    setIsRefreshing(false)
                  }
                }}
              >
                <RefreshCw className={`w-3.5 h-3.5 text-[#234060] ${isRefreshing ? 'animate-spin' : ''}`} />
                <span>{isRefreshing ? 'Syncing...' : 'Refresh'}</span>
              </Button>
            </div>
          }
        />

        {/* Role-Specific KPI Strip */}
        {isPrincipal ? (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <MetricCard
              accent
              label="Pending Sanction"
              value={pendingRequestsForUser.length}
              helper="Awaiting your decision"
              icon={Clock}
              onClick={() => handleTabChange('pending')}
            />
            <MetricCard
              label="Sanctioned"
              value={principalApprovedList.length}
              helper="Forwarded to Dean"
              icon={CheckCircle2}
              onClick={() => handleTabChange('reviewed')}
            />
            <MetricCard
              label="Rejected"
              value={principalRejectedList.length}
              helper="Declined at Principal stage"
              icon={XCircle}
              onClick={() => handleTabChange('reviewed')}
            />
            <MetricCard
              label="Total Requests"
              value={totalCount}
              helper="All campus submissions"
              icon={FileText}
              onClick={() => handleTabChange('all')}
            />
          </div>
        ) : isHallAdmin ? (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <MetricCard
              accent
              label="Needs technicians"
              value={hallAdminPendingCount}
              helper="Confirmed, none assigned"
              icon={Clock}
              onClick={() => handleTabChange('pending')}
            />
            <MetricCard
              label="Confirmed"
              value={confirmedCount}
              helper="Approved by the Dean"
              icon={CheckCircle2}
              onClick={() => handleTabChange('all')}
            />
            <MetricCard
              label="Rejected / Cancelled"
              value={rejectedCount}
              helper="Declined or withdrawn"
              icon={XCircle}
              onClick={() => handleTabChange('all')}
            />
            <MetricCard
              label="Total Requests"
              value={totalCount}
              helper="Across all departments"
              icon={FileText}
              onClick={() => handleTabChange('all')}
            />
          </div>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <MetricCard
              accent
              label="My Dept Requests"
              value={hodDeptRequests.length}
              helper={currentUser.department}
              icon={FileText}
              onClick={() => handleTabChange('pending')}
            />
            <MetricCard
              label="In Approval"
              value={hodPendingCount}
              helper="Awaiting clearance"
              icon={Clock}
              onClick={() => handleTabChange('pending')}
            />
            <MetricCard
              label="Confirmed"
              value={hodConfirmedCount}
              helper="Ready for event"
              icon={CheckCircle2}
              onClick={() => handleTabChange('all')}
            />
            <MetricCard
              label="Rejected / Cancelled"
              value={hodRejectedCount}
              helper="Declined or withdrawn"
              icon={XCircle}
              onClick={() => handleTabChange('all')}
            />
          </div>
        )}

        {/* Status Confirmation Alert Banner */}
        {latestConfirmationAlert && (
          <NotificationBanner
            variant="success"
            title={`Confirmed Booking: ${latestConfirmationAlert.eventName} (ID: ${latestConfirmationAlert.bookingId})`}
            message={
              <div className="space-y-1 mt-0.5">
                <p className="flex items-center gap-2 flex-wrap text-xs">
                  <span className="inline-flex items-center gap-1">
                    <Building2 className="w-3.5 h-3.5 shrink-0" />
                    {latestConfirmationAlert.auditoriumName}
                  </span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Calendar className="w-3.5 h-3.5 shrink-0" />
                    {formatDisplayDate(latestConfirmationAlert.date)}
                  </span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    {latestConfirmationAlert.period}
                  </span>
                </p>
                {latestConfirmationAlert.controllerName && (
                  <p className="text-xs font-medium flex items-center gap-1.5 flex-wrap">
                    <Headphones className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Assigned Controller:{' '}
                      <strong>{latestConfirmationAlert.controllerName}</strong>
                    </span>
                    {latestConfirmationAlert.controllerPhone && (
                      <PhoneLink
                        phone={latestConfirmationAlert.controllerPhone}
                        variant="pill"
                        className="text-[11px]"
                      />
                    )}
                  </p>
                )}
              </div>
            }
            action={
              <Button variant="outline" size="xs" onClick={clearConfirmationAlert}>
                Dismiss
              </Button>
            }
          />
        )}

        {confirmationToast && (
          <NotificationBanner
            variant="info"
            title="Status Updated"
            message={confirmationToast}
            onDismiss={() => setConfirmationToast(null)}
          />
        )}

        {/* Tab Navigation Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SegmentedTabs items={tabItems} value={activeTab} onChange={handleTabChange} />

          <Link
            to="/booking"
            className="text-xs text-[#234060] hover:text-[#182D44] font-semibold hidden sm:inline-flex items-center gap-1"
          >
            <span>Open Availability Calendar</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {/* TAB 1: Role-Focused Queue */}
        {activeTab === 'pending' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-[#0F172A] tracking-tight">
                  {isHod
                    ? `${currentUser.department} — Booking Requests`
                    : isHallAdmin
                    ? 'Confirmed bookings that need technicians'
                    : 'Pending Review'}
                </h2>
                <p className="text-xs text-[#475569]">
                  {isHod
                    ? 'Track progress, see assigned technicians, or withdraw a request that is still awaiting the Dean.'
                    : 'Pick enrolled technicians for each event. They will see it when they sign in.'}
                </p>
              </div>
              <Badge variant="brand" className="w-fit tabular-nums">
                {pendingRequestsForUser.length} {pendingRequestsForUser.length === 1 ? 'Item' : 'Items'}
              </Badge>
            </div>

            {pendingRequestsForUser.length === 0 ? (
              <EmptyState
                icon={CheckCircle2}
                title="Queue is clear"
                description={
                  isHallAdmin
                    ? 'No Dean-approved bookings are currently awaiting confirmation.'
                    : isPrincipal
                    ? 'No booking requests are currently awaiting Principal sanction.'
                    : 'No booking requests found for your department.'
                }
                action={
                  isHod ? (
                    <Link to="/booking" className={buttonVariantClass('primary', 'md')}>
                      Submit a Request
                    </Link>
                  ) : null
                }
              />
            ) : (
              <div className="grid grid-cols-1 gap-4">
                {pendingRequestsForUser.map((req) => {
                  const slot = getSlotTimes(req.period, req.startTime, req.endTime)
                  if (isPrincipal || isDean) {
                    return (
                      <PendingRequestSummaryCard
                        key={req.id}
                        request={req}
                        statusPill={renderStatusPill(req)}
                        onReview={openRequestDetails}
                      />
                    )
                  }
                  return (
                    <Card key={req.id}>
                      <CardContent className="p-4 sm:p-5 space-y-4">
                        {/* Card Top Header */}
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3.5 border-b border-[#EDF2F7]">
                          <div className="min-w-0 space-y-2">
                            <div className="flex flex-wrap items-center justify-between sm:justify-start gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-[11px] font-semibold text-[#234060] bg-[#EEF3F8] px-2.5 py-0.5 rounded-md border border-[#234060]/15 tabular-nums">
                                  {req.id}
                                </span>
                                <span className="text-[11px] text-[#64748B] tabular-nums">
                                  Submitted {formatDisplayDate(req.createdAt)}
                                </span>
                              </div>
                              <div className="sm:hidden">{renderStatusPill(req)}</div>
                            </div>

                            <h3 className="text-base sm:text-lg font-bold text-[#0F172A] leading-snug">
                              {req.eventName}
                            </h3>

                            <div className="grid grid-cols-1 sm:flex sm:flex-wrap sm:items-center gap-x-4 gap-y-1 text-xs text-[#475569]">
                              <span>
                                Raised by:{' '}
                                <strong className="text-[#0F172A]">
                                  {req.hodName || formatDepartmentLabel(req.department)}
                                </strong>
                                <span className="text-[#64748B] ml-1">({req.department})</span>
                              </span>
                              {(req.bookingStaffName || req.staffName) && (
                                <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1">
                                  <span>
                                    Staff:{' '}
                                    <strong className="text-[#0F172A]">
                                      {req.bookingStaffName || req.staffName}
                                    </strong>
                                  </span>
                                  {(req.bookingStaffPhone || req.staffPhone) && (
                                    <PhoneLink
                                      phone={req.bookingStaffPhone || req.staffPhone}
                                      variant="pill"
                                      className="text-[11px]"
                                    />
                                  )}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0 pt-1 sm:pt-0">
                            <div className="hidden sm:block">{renderStatusPill(req)}</div>

                            {req.posterUrl && (
                              <a
                                href={req.posterUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#234060] bg-[#F7F9FB] hover:bg-[#EEF3F8] px-3 py-1.5 rounded-lg border border-[#E2E8F0] transition-colors"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>Poster</span>
                              </a>
                            )}

                            <Button
                              variant="outline"
                              size="xs"
                              onClick={() => setSelectedRequestDetails(req)}
                            >
                              <Eye className="w-3.5 h-3.5 text-[#234060]" />
                              <span>Details</span>
                            </Button>

                            {isHod &&
                              isOwnHodBooking(req) &&
                              req.overallStatus !== REQUEST_STATUS.CONFIRMED &&
                              req.rawStatus !== 'CONFIRMED' &&
                              req.overallStatus !== REQUEST_STATUS.REJECTED &&
                              req.rawStatus !== 'CANCELLED' &&
                              !String(req.rawStatus).startsWith('REJECT') && (
                                <Button
                                  variant="destructive-outline"
                                  size="xs"
                                  disabled={processingId === req.id}
                                  onClick={() => setCancellingRequest(req)}
                                >
                                  Cancel
                                </Button>
                              )}
                          </div>
                        </div>

                        {/* Venue & Timing Grid (2x2 on mobile, 4 cols on desktop) */}
                        <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] grid grid-cols-2 md:grid-cols-4 gap-x-3 gap-y-3 text-xs">
                          <div className="min-w-0">
                            <p className="text-[#64748B] text-[10px] uppercase font-bold tracking-wider">
                              Auditorium
                            </p>
                            <p className="font-bold text-[#0F172A] mt-0.5 flex items-start gap-1.5 leading-snug">
                              <Building2 className="w-3.5 h-3.5 text-[#234060] shrink-0 mt-0.5" />
                              <span className="truncate">{req.auditoriumName}</span>
                            </p>
                          </div>
                          <div className="min-w-0">
                            <p className="text-[#64748B] text-[10px] uppercase font-bold tracking-wider">
                              Event Date
                            </p>
                            <p className="font-bold text-[#0F172A] mt-0.5 flex items-center gap-1.5 tabular-nums">
                              <Calendar className="w-3.5 h-3.5 text-[#234060] shrink-0" />
                              <span>{formatDisplayDate(req.date)}</span>
                            </p>
                          </div>
                          <div className="min-w-0">
                            <p className="text-[#64748B] text-[10px] uppercase font-bold tracking-wider">
                              Session &amp; Timing
                            </p>
                            <p className="font-bold text-[#234060] mt-0.5 flex items-start gap-1.5 tabular-nums leading-snug">
                              <Clock className="w-3.5 h-3.5 text-[#234060] shrink-0 mt-0.5" />
                              <span>
                                {slot.name}
                                <span className="block text-[11px] font-semibold text-[#475569]">
                                  {slot.start} – {slot.end}
                                </span>
                              </span>
                            </p>
                          </div>
                          <div className="min-w-0">
                            <p className="text-[#64748B] text-[10px] uppercase font-bold tracking-wider">
                              Attendees
                            </p>
                            <p className="font-bold text-[#0F172A] mt-0.5 flex items-center gap-1.5 tabular-nums">
                              <Users className="w-3.5 h-3.5 text-[#234060] shrink-0" />
                              <span>{req.expectedParticipants} expected</span>
                            </p>
                          </div>
                        </div>

                        {/* Purpose */}
                        <div className="text-xs text-[#334155] leading-relaxed bg-[#F8FAFC] border-l-2 border-[#234060]/40 px-3.5 py-2.5 rounded-r-xl">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] block mb-0.5">
                            Purpose
                          </span>
                          {req.purpose}
                        </div>

                        {/* HOD Tracking Timeline & Technician Summary (only shown to HOD requester) */}
                        {isHod && renderPipeline(req)}

                        {isHod && renderAssignedTechSupport(req)}

                        {/* Action Controls for PRINCIPAL (clean decision bar, no pipeline bloat) */}
                        {isHallAdmin && isActionableForHallAdmin(req) && (
                          <div className="pt-3 border-t border-[#EDF2F7] space-y-3">
                            {req.deanApproval?.remarks && (
                              <div className="grid grid-cols-1 gap-2 text-xs">
                                {req.deanApproval?.remarks && (
                                  <div className="p-2.5 rounded-lg bg-[#F7F9FB] border border-[#E2E8F0] text-[#475569]">
                                    <strong className="text-[#0F172A]">Dean: </strong>
                                    {req.deanApproval.remarks}
                                  </div>
                                )}
                              </div>
                            )}

                            <div className="bg-[#F7F9FB] p-4 rounded-xl border border-[#E2E8F0] space-y-3">
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                <div>
                                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#0F172A] flex items-center gap-1.5">
                                    <Wrench className="w-3.5 h-3.5 text-[#234060] shrink-0" />
                                    <span>Assign Technicians</span>
                                  </h4>
                                  <p className="text-[11px] text-[#475569]">
                                    Choose from your enrolled technicians. They will see this event when they sign in.
                                  </p>
                                </div>
                                <Button
                                  variant="outline"
                                  size="xs"
                                  onClick={() => addTechRow(req.id)}
                                  className="w-fit"
                                >
                                  <Plus className="w-3 h-3" />
                                  <span>Add Technician</span>
                                </Button>
                              </div>

                              <div className="space-y-2">
                                {getTechsForRequest(req).map((tech, idx) => (
                                  <div
                                    key={idx}
                                    className="p-3 bg-white rounded-xl border border-[#E2E8F0] flex flex-col md:flex-row items-center gap-2.5"
                                  >
                                    <div className="w-full md:flex-1 space-y-1">
                                      {dbTechniciansList.length > 0 && (
                                        <select
                                          onChange={(e) => {
                                            const selectedId = e.target.value
                                            if (!selectedId) return
                                            const found = dbTechniciansList.find(
                                              (t) => String(t.id) === String(selectedId)
                                            )
                                            if (found) {
                                              updateTechRow(req.id, idx, 'id', found.id)
                                              updateTechRow(
                                                req.id,
                                                idx,
                                                'name',
                                                found.technician_name || found.name || ''
                                              )
                                              updateTechRow(
                                                req.id,
                                                idx,
                                                'phone',
                                                found.technician_phone || found.phone || ''
                                              )
                                              updateTechRow(
                                                req.id,
                                                idx,
                                                'email',
                                                found.technician_email || found.email || ''
                                              )
                                            }
                                          }}
                                          className="w-full h-8.5 rounded-lg border border-[#DCE3EC] bg-[#F7F9FB] px-2.5 text-xs text-[#0F172A] outline-none cursor-pointer"
                                        >
                                          <option value="">Choose a technician</option>
                                          {dbTechniciansList.map((t) => (
                                            <option key={t.id} value={t.id}>
                                              {t.technician_name || t.name} (
                                              {t.technician_email || t.email})
                                            </option>
                                          ))}
                                        </select>
                                      )}
                                      <input
                                        type="text"
                                        placeholder="Technician Name"
                                        value={tech.name}
                                        onChange={(e) => {
                                          const val = e.target.value
                                          updateTechRow(req.id, idx, 'name', val)
                                          const matched = dbTechniciansList.find(
                                            (t) =>
                                              (t.technician_name || t.name || '')
                                                .toLowerCase() === val.toLowerCase().trim()
                                          )
                                          if (matched) {
                                            updateTechRow(
                                              req.id,
                                              idx,
                                              'email',
                                              matched.technician_email || matched.email || ''
                                            )
                                            if (matched.technician_phone || matched.phone) {
                                              updateTechRow(
                                                req.id,
                                                idx,
                                                'phone',
                                                matched.technician_phone || matched.phone
                                              )
                                            }
                                          }
                                        }}
                                        className="w-full h-9 rounded-lg border border-[#DCE3EC] bg-white px-2.5 text-xs text-[#0F172A] outline-none focus:border-[#234060]"
                                      />
                                    </div>
                                    <div className="w-full md:w-40">
                                      <input
                                        type="text"
                                        placeholder="Phone number"
                                        value={tech.phone}
                                        onChange={(e) =>
                                          updateTechRow(req.id, idx, 'phone', e.target.value)
                                        }
                                        className="w-full h-9 rounded-lg border border-[#DCE3EC] bg-white px-2.5 text-xs text-[#0F172A] font-mono outline-none focus:border-[#234060]"
                                      />
                                    </div>
                                    <div className="w-full md:w-52">
                                      <select
                                        value={tech.role}
                                        onChange={(e) =>
                                          updateTechRow(req.id, idx, 'role', e.target.value)
                                        }
                                        className="w-full h-9 rounded-lg border border-[#DCE3EC] bg-white px-2 text-xs text-[#0F172A] outline-none focus:border-[#234060]"
                                      >
                                        <option value="Sound & Audio / Stage Technician">
                                          Sound &amp; Audio / Stage
                                        </option>
                                        <option value="Stage Lighting & Projection">
                                          Stage Lighting &amp; Projection
                                        </option>
                                        <option value="Electrical & Power Systems">
                                          Electrical &amp; Power Systems
                                        </option>
                                        <option value="Air Conditioning / HVAC Control">
                                          A/C &amp; HVAC Systems
                                        </option>
                                        <option value="General Hall Floor In-Charge">
                                          General Floor In-Charge
                                        </option>
                                      </select>
                                    </div>
                                    {getTechsForRequest(req).length > 1 && (
                                      <button
                                        type="button"
                                        onClick={() => removeTechRow(req.id, idx)}
                                        className="p-2 text-red-600 hover:text-red-800 hover:bg-red-50 rounded-lg text-xs transition-colors cursor-pointer"
                                        title="Remove technician"
                                      >
                                        <Trash2 className="w-4 h-4" />
                                      </button>
                                    )}
                                  </div>
                                ))}
                              </div>

                              <div className="pt-2 border-t border-[#E2E8F0] space-y-2.5">
                                {req.rawStatus === 'ARRANGEMENTS_CHECKED' && (
                                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-800">
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                    <span>Operational Readiness Verified</span>
                                  </div>
                                )}
                                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                                  <input
                                    type="text"
                                    placeholder="Note for the technicians (optional)"
                                    value={remarksInput[req.id] || ''}
                                    onChange={(e) => handleRemarkChange(req.id, e.target.value)}
                                    className="w-full sm:flex-1 h-10.5 sm:h-10 rounded-xl border border-[#DCE3EC] bg-white px-3.5 text-xs text-[#0F172A] outline-none focus:border-[#234060]"
                                  />
                                  <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 shrink-0 sm:justify-end">
                                    <Button
                                      variant="primary"
                                      disabled={processingId === req.id}
                                      onClick={async () => {
                                        setProcessingId(req.id)
                                        try {
                                          const currentTechs = getTechsForRequest(req).filter(
                                            (t) => t.id || (t.email && t.email.trim())
                                          )
                                          if (currentTechs.length === 0) {
                                            alert('Choose at least one technician from the list.')
                                            return
                                          }
                                          const workerName = currentTechs
                                            .map((t) => t.name)
                                            .filter(Boolean)
                                            .join(', ')
                                          const workerPhone = currentTechs
                                            .map((t) => t.phone)
                                            .filter(Boolean)
                                            .join(', ')

                                          await approveByAuditoriumHead(
                                            req.id,
                                            remarksInput[req.id] || '',
                                            {
                                              technicians: currentTechs,
                                              allocated_technicians: currentTechs,
                                              allocated_worker_name: workerName || null,
                                              allocated_worker_phone: workerPhone || null,
                                            }
                                          )
                                          setConfirmationToast(
                                            `Technicians assigned for ${req.eventName}.`
                                          )
                                          setTimeout(() => setConfirmationToast(null), 5000)
                                        } catch (err) {
                                          alert(err.message || 'Failed to assign technicians.')
                                        } finally {
                                          setProcessingId(null)
                                        }
                                      }}
                                    >
                                      <CheckCircle2 className="w-4 h-4" />
                                      <span>
                                        {processingId === req.id ? 'Saving...' : 'Assign Technicians'}
                                      </span>
                                    </Button>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === 'all' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-[#0F172A] tracking-tight">
                  Master Campus Request Registry
                </h2>
                <p className="text-xs text-[#475569]">
                  Complete log of submitted booking requests across all academic departments.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
                <select
                  value={filterDept}
                  onChange={(e) => setFilterDept(e.target.value)}
                  className="h-9.5 w-full sm:w-auto rounded-xl border border-[#DCE3EC] bg-white px-3 text-xs font-medium text-[#0F172A] outline-none focus:border-[#234060]"
                >
                  <option value="ALL">All Departments</option>
                  {DEPARTMENTS.map((dept) => (
                    <option key={dept.name} value={dept.name}>
                      {dept.code} - {dept.name}
                    </option>
                  ))}
                </select>

                <select
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                  className="h-9.5 w-full sm:w-auto rounded-xl border border-[#DCE3EC] bg-white px-3 text-xs font-medium text-[#0F172A] outline-none focus:border-[#234060]"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="PENDING">Pending</option>
                  <option value="APPROVED">Dean Approved (Awaiting Hall Admin)</option>
                  <option value="CONFIRMED">Confirmed</option>
                  <option value="REJECTED">Rejected</option>
                </select>
              </div>
            </div>

            <TableContainer>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Request ID</TableHead>
                    <TableHead>Event Name</TableHead>
                    <TableHead>Department</TableHead>
                    <TableHead>Auditorium</TableHead>
                    <TableHead>Date &amp; Slot</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Details</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredAllRequests.map((r) => {
                    const slot = getSlotTimes(r.period, r.startTime, r.endTime)
                    return (
                      <TableRow key={r.id}>
                        <TableCell className="font-mono font-semibold text-[#234060] tabular-nums whitespace-nowrap">
                          {r.id}
                        </TableCell>
                        <TableCell className="font-semibold text-[#0F172A] max-w-[220px] truncate">
                          {r.eventName}
                        </TableCell>
                        <TableCell className="text-[#475569] whitespace-nowrap">
                          {r.department}
                        </TableCell>
                        <TableCell className="font-medium text-[#0F172A] whitespace-nowrap">
                          {r.auditoriumName}
                        </TableCell>
                        <TableCell className="text-[#0F172A] tabular-nums whitespace-nowrap">
                          <div>{formatDisplayDate(r.date)}</div>
                          <div className="text-[11px] text-[#475569]">
                            {slot.name} ({slot.start} – {slot.end})
                          </div>
                        </TableCell>
                        <TableCell className="whitespace-nowrap">{renderStatusPill(r)}</TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          <Button
                            variant="outline"
                            size="xs"
                            onClick={() => setSelectedRequestDetails(r)}
                          >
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
          </div>
        )}

        {/* TAB 3: Auditoriums Overview */}
        {activeTab === 'venues' && (
          <div className="space-y-4">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-[#0F172A] tracking-tight">
                Campus Auditoriums &amp; Venue Readiness
              </h2>
              <p className="text-xs text-[#475569]">
                Overview of halls, stage facilities, and active confirmed bookings.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {hallsSource.map((hall) => {
                const hallBookings = requests.filter(
                  (r) =>
                    bookingMatchesHall(r, hall) &&
                    (r.overallStatus === REQUEST_STATUS.CONFIRMED ||
                      r.rawStatus === 'CONFIRMED' ||
                      r.overallStatus === 'APPROVED_BOOKED')
                )
                const controllerInfo =
                  hall.controller || getControllerForAuditorium(hall.id || hall.name)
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
                          Facilities
                        </p>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {tags.map((tag) => (
                            <span
                              key={tag}
                              className="px-2.5 py-0.5 rounded-md text-[11px] font-medium bg-[#F7F9FB] text-[#1E293B] border border-[#E2E8F0]"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>

                        <div className="mt-3.5 p-3 rounded-xl bg-[#F7F9FB] border border-[#E2E8F0] flex items-center justify-between text-xs gap-2">
                          <div className="min-w-0">
                            <span className="text-[10px] uppercase font-bold text-[#64748B] block">
                              Controller
                            </span>
                            <span className="font-semibold text-[#0F172A] truncate block">
                              {controllerInfo?.name || hall.admin_name || 'Duty Technician'}
                            </span>
                          </div>
                          {controllerInfo?.phone && (
                            <span className="font-mono text-xs text-[#0F172A] inline-flex items-center gap-1 tabular-nums shrink-0">
                              <Phone className="w-3 h-3 text-[#234060] shrink-0" />
                              {controllerInfo.phone}
                            </span>
                          )}
                        </div>

                        <div className="mt-3.5 pt-3 border-t border-[#EDF2F7]">
                          <p className="text-[10px] uppercase font-bold tracking-wider text-[#64748B]">
                            Confirmed Bookings ({hallBookings.length})
                          </p>
                          {hallBookings.length === 0 ? (
                            <p className="text-xs text-[#64748B] mt-1.5 italic">
                              No active confirmed bookings.
                            </p>
                          ) : (
                            <ul className="mt-2 space-y-1.5">
                              {hallBookings.map((b) => (
                                <li
                                  key={b.id}
                                  className="text-xs p-2.5 rounded-xl bg-[#F7F9FB] border border-[#E2E8F0] flex items-center justify-between gap-2"
                                >
                                  <div className="min-w-0">
                                    <p className="font-semibold text-[#0F172A] truncate">
                                      {b.eventName}
                                    </p>
                                    <p className="text-[11px] text-[#64748B] tabular-nums">
                                      {formatDisplayDate(b.date)} · {getSlotTimes(b.period).name}
                                    </p>
                                  </div>
                                  <StatusBadge
                                    status={REQUEST_STATUS.CONFIRMED}
                                    labelOverride="Confirmed"
                                  />
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>

                      <Link
                        to="/booking"
                        className={buttonVariantClass('outline', 'md', 'w-full')}
                      >
                        Check Calendar
                      </Link>
                    </div>
                  </Card>
                )
              })}
            </div>
          </div>
        )}

        {/* TAB 4: Hall Admin Event History */}
        {activeTab === 'history' && <EventHistorySection requests={requests} />}

        {activeTab === 'reports' && isHallAdmin && (
          <div className="space-y-5">
            <NoShowReporter requests={requests} onReported={() => setReportsRefreshKey((k) => k + 1)} />
            <ReportsPanel audience="admin" refreshKey={reportsRefreshKey} />
          </div>
        )}

        {activeTab === 'downloads' && <DownloadsPanel />}

        {/* TAB 5: HOD Account & Password Settings */}
        {activeTab === 'settings' && isHod && (
          <Card className="p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#EDF2F7]">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-[#0F172A] tracking-tight">
                  {formatDepartmentLabel(currentUser?.department)} — Account &amp; Password Settings
                </h2>
                <p className="text-xs text-[#475569] mt-0.5">
                  Update your department email ID, contact phone number, or change your login password.
                </p>
              </div>
              <Badge variant="brand" className="w-fit">
                {currentUser?.email}
              </Badge>
            </div>
            {renderAccountSettingsForms(true)}
          </Card>
        )}

        {/* Comprehensive Details Modal (Includes Timeline, Contacts, Poster & Remarks) */}
        <DialogModal
          open={Boolean(selectedRequestDetails)}
          onClose={closeRequestDetails}
          title={selectedRequestDetails?.eventName}
          subtitle={
            selectedRequestDetails
              ? `${selectedRequestDetails.id} · ${selectedRequestDetails.auditoriumName}`
              : ''
          }
          icon={FileText}
          maxWidth="max-w-2xl"
          footer={
            <>
              <Button
                variant="outline"
                onClick={closeRequestDetails}
                className={canRejectInModal ? 'w-full sm:w-auto' : undefined}
              >
                Close
              </Button>
              {canRejectInModal && (
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <Button
                    variant="destructive-outline"
                    disabled={processingId === selectedRequestDetails?.id}
                    onClick={handleModalReject}
                    className="flex-1 sm:flex-none justify-center whitespace-nowrap"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>
                      {processingId === selectedRequestDetails?.id ? 'Processing...' : 'Reject'}
                    </span>
                  </Button>
                  {canApproveInModal && (
                    <Button
                      variant="primary"
                      disabled={processingId === selectedRequestDetails?.id}
                      onClick={handleModalApprove}
                      className="flex-1 sm:flex-none justify-center whitespace-nowrap"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>
                        {processingId === selectedRequestDetails?.id
                          ? 'Approving...'
                          : 'Approve & Forward'}
                      </span>
                    </Button>
                  )}
                </div>
              )}
            </>
          }
        >
          {selectedRequestDetails && (() => {
            const slot = getSlotTimes(
              selectedRequestDetails.period,
              selectedRequestDetails.startTime,
              selectedRequestDetails.endTime
            )
            return (
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-[#F7F9FB] border border-[#E2E8F0]">
                  <div>
                    <span className="text-[#64748B] block text-[10px] uppercase font-bold tracking-wider">
                      Auditorium
                    </span>
                    <strong className="text-[#0F172A]">
                      {selectedRequestDetails.auditoriumName}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[#64748B] block text-[10px] uppercase font-bold tracking-wider">
                      Department
                    </span>
                    <strong className="text-[#0F172A]">
                      {selectedRequestDetails.department}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[#64748B] block text-[10px] uppercase font-bold tracking-wider">
                      Date &amp; Timing
                    </span>
                    <strong className="text-[#0F172A] tabular-nums">
                      {formatDisplayDate(selectedRequestDetails.date)} · {slot.name} ({slot.start} –{' '}
                      {slot.end})
                    </strong>
                  </div>
                  <div>
                    <span className="text-[#64748B] block text-[10px] uppercase font-bold tracking-wider">
                      Expected Participants
                    </span>
                    <strong className="text-[#0F172A] tabular-nums">
                      {selectedRequestDetails.expectedParticipants} attendees
                    </strong>
                  </div>
                  <div>
                    <span className="text-[#64748B] block text-[10px] uppercase font-bold tracking-wider">
                      Booking Raised By
                    </span>
                    <strong className="text-[#0F172A] block">
                      {selectedRequestDetails.hodName || formatDepartmentLabel(selectedRequestDetails.department)}
                    </strong>
                    <span className="text-[#475569]">{selectedRequestDetails.requesterEmail}</span>
                  </div>
                  <div>
                    <span className="text-[#64748B] block text-[10px] uppercase font-bold tracking-wider">
                      Booking Staff Coordinator
                    </span>
                    <strong className="text-[#0F172A] block">
                      {selectedRequestDetails.bookingStaffName || 'Not specified'}
                    </strong>
                    {selectedRequestDetails.bookingStaffPhone && (
                      <div className="mt-1">
                        <PhoneLink
                          phone={selectedRequestDetails.bookingStaffPhone}
                          variant="pill"
                          className="text-xs"
                          iconClassName="w-3.5 h-3.5 shrink-0"
                        />
                      </div>
                    )}
                  </div>
                  <div className="sm:col-span-2 pt-2 border-t border-[#E2E8F0] flex items-center justify-between">
                    <span className="text-[#64748B] text-[10px] uppercase font-bold tracking-wider">
                      Current Status
                    </span>
                    <div>{renderStatusPill(selectedRequestDetails)}</div>
                  </div>
                </div>

                <div>
                  <span className="text-[#475569] block text-[10px] uppercase font-bold tracking-wider mb-1">
                    Purpose
                  </span>
                  <p className="text-[#1E293B] p-3 rounded-xl bg-[#F7F9FB] border border-[#E2E8F0] leading-relaxed">
                    {selectedRequestDetails.purpose}
                  </p>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[#475569] text-[10px] uppercase font-bold tracking-wider">
                      Event Poster
                    </span>
                    {selectedRequestDetails.posterUrl && (
                      <a
                        href={selectedRequestDetails.posterUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-[#234060] font-semibold hover:underline"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>Open full size</span>
                      </a>
                    )}
                  </div>
                  {selectedRequestDetails.posterUrl ? (
                    <div className="p-3 rounded-xl bg-[#F7F9FB] border border-[#E2E8F0] flex items-center justify-center max-h-56 overflow-hidden">
                      <img
                        src={selectedRequestDetails.posterUrl}
                        alt="Event Poster"
                        className="max-h-52 w-auto object-contain rounded-lg"
                      />
                    </div>
                  ) : (
                    <div className="p-3 rounded-xl bg-[#F7F9FB] border border-[#E2E8F0] text-xs text-[#64748B] italic">
                      No poster uploaded.
                    </div>
                  )}
                </div>

                {(isHod || isHallAdmin) && renderAssignedTechSupport(selectedRequestDetails)}

                <div>
                  <span className="text-[#475569] block text-[10px] uppercase font-bold tracking-wider mb-1.5">
                    Approval Remarks Log
                  </span>
                  <div className="space-y-1.5">
                    <div className="p-2.5 rounded-xl bg-[#F7F9FB] text-[11px] flex justify-between gap-2 border border-[#E2E8F0]">
                      <span className="font-semibold text-[#0F172A] shrink-0">
                        Principal ({selectedRequestDetails.principalApproval?.status})
                      </span>
                      <span className="text-[#475569] text-right">
                        {selectedRequestDetails.principalApproval?.remarks || '—'}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#F7F9FB] text-[11px] flex justify-between gap-2 border border-[#E2E8F0]">
                      <span className="font-semibold text-[#0F172A] shrink-0">
                        Dean ({selectedRequestDetails.deanApproval?.status})
                      </span>
                      <span className="text-[#475569] text-right">
                        {selectedRequestDetails.deanApproval?.remarks || '—'}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#F7F9FB] text-[11px] flex justify-between gap-2 border border-[#E2E8F0]">
                      <span className="font-semibold text-[#0F172A] shrink-0">
                        Hall Admin ({selectedRequestDetails.auditoriumHeadApproval?.status})
                      </span>
                      <span className="text-[#475569] text-right">
                        {selectedRequestDetails.auditoriumHeadApproval?.remarks || '—'}
                      </span>
                    </div>
                  </div>
                </div>

                {canRejectInModal && (
                  <div className="pt-2 border-t border-[#E2E8F0] space-y-2">
                    <label
                      htmlFor="modal-decision-remarks"
                      className="text-[#475569] block text-[10px] uppercase font-bold tracking-wider"
                    >
                      {isModalActionablePrincipal
                        ? 'Principal Decision Remarks'
                        : isModalActionableDean
                        ? 'Dean Review Remarks'
                        : 'Hall Admin Rejection Remarks'}
                    </label>
                    <textarea
                      id="modal-decision-remarks"
                      ref={modalRemarksRef}
                      rows={3}
                      value={modalRemarks}
                      onChange={(e) => {
                        setModalRemarks(e.target.value)
                        if (modalRejectError && e.target.value.trim()) {
                          setModalRejectError('')
                        }
                      }}
                      placeholder={
                        canApproveInModal
                          ? 'Enter remarks (optional for approval, required to reject)...'
                          : 'Enter rejection reason (required to reject)...'
                      }
                      className={`w-full p-3 rounded-xl border ${
                        modalRejectError
                          ? 'border-red-500 focus:border-red-500 ring-2 ring-red-500/15'
                          : 'border-[#DCE3EC] focus:border-[#234060] focus:ring-2 focus:ring-[#234060]/15'
                      } bg-white text-xs text-[#0F172A] placeholder:text-[#94A3B8] outline-none transition-all`}
                    />
                    {modalRejectError && (
                      <p className="text-xs text-red-600 font-semibold flex items-center gap-1.5">
                        <AlertCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                        <span>{modalRejectError}</span>
                      </p>
                    )}
                  </div>
                )}
              </div>
            )
          })()}
        </DialogModal>

        {/* HOD Cancellation Confirmation Modal */}
        <DialogModal
          open={Boolean(cancellingRequest)}
          onClose={() => setCancellingRequest(null)}
          title="Cancel this booking?"
          subtitle={
            cancellingRequest
              ? `${cancellingRequest.eventName} (${cancellingRequest.id})`
              : ''
          }
          icon={AlertCircle}
          maxWidth="max-w-md"
          footer={
            <>
              <Button variant="outline" onClick={() => setCancellingRequest(null)}>
                Keep Booking
              </Button>
              <Button
                variant="destructive"
                disabled={processingId === cancellingRequest?.id}
                onClick={async () => {
                  if (!cancellingRequest) return
                  setProcessingId(cancellingRequest.id)
                  try {
                    await cancelHodBooking(cancellingRequest.id, 'Withdrawn by department.')
                    setCancellingRequest(null)
                    setConfirmationToast('Booking request has been cancelled.')
                    setTimeout(() => setConfirmationToast(null), 4000)
                  } catch (err) {
                    alert(err.message || 'Failed to cancel booking.')
                  } finally {
                    setProcessingId(null)
                  }
                }}
              >
                {processingId === cancellingRequest?.id
                  ? 'Cancelling...'
                  : 'Confirm Cancellation'}
              </Button>
            </>
          }
        >
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900 space-y-1">
            <p className="font-semibold">Are you sure you want to cancel this booking?</p>
            <p className="text-red-800/90 leading-relaxed">
              This action will stop the booking from continuing through the approval process.
            </p>
          </div>
        </DialogModal>

        {/* HOD Account Settings Modal (Edit Email, Phone & Reset Password) */}
        <DialogModal
          open={Boolean(isHod && accountModalOpen)}
          onClose={() => setAccountModalOpen(false)}
          title={`${formatDepartmentLabel(currentUser?.department)} — Account Settings`}
          subtitle="Update department email, mobile number, or reset login password"
          icon={Settings}
          maxWidth="max-w-lg"
          footer={
            <Button variant="outline" onClick={() => setAccountModalOpen(false)}>
              Close
            </Button>
          }
        >
          {renderAccountSettingsForms(false)}
        </DialogModal>
      </main>
    </div>
  )
}
