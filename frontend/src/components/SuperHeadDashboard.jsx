import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { syncDepartmentsFromDb } from '../data/departments'
import { syncStaffFromDb } from '../data/mockData'
import api from '../services/api'
import { useBooking, STORAGE_KEYS } from '../context/BookingContext'
import NotificationBell from './NotificationBell'
import {
  ShieldCheck,
  LayoutDashboard,
  Building2,
  Wrench,
  Pencil,
  Camera,
  Save,
  Search,
  X,
  AlertCircle,
  MapPin,
  Users,
  Lock,
  Clock,
  GraduationCap,
  Landmark,
  Building,
  RefreshCw,
  Plus,
  RotateCcw,
} from 'lucide-react'
import { Button } from './ui/button'
import { Card } from './ui/card'
import { Badge } from './ui/badge'
import { SegmentedTabs } from './ui/tabs'
import { MetricCard } from './ui/stat-card'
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
import { PortalHeader, PageHeader } from './ui/app-shell'
import { NotificationBanner, EmptyState } from './ui/feedback'

const DEFAULT_SESSIONS = {
  FN: {
    name: 'Forenoon Session',
    start: '09:00 AM',
    end: '01:00 PM',
    description: 'Morning academic sessions and events',
  },
  AN: {
    name: 'Afternoon Session',
    start: '02:00 PM',
    end: '05:30 PM',
    description: 'Afternoon workshops and presentations',
  },
}

const STANDARD_AUDITORIUMS = [
  {
    auditorium_id: 1,
    auditorium_name: 'SRL Auditorium',
    location: 'Academic Block B',
    capacity: 500,
    technician: 'Ganesh (Technician - SRL)',
  },
  {
    auditorium_id: 2,
    auditorium_name: 'Civil Mech Auditorium',
    location: 'Main Block',
    capacity: 1200,
    technician: 'Kumar (Technician - Civil Mech)',
  },
  {
    auditorium_id: 3,
    auditorium_name: 'Shanon Hall',
    location: 'North Campus',
    capacity: 800,
    technician: 'Praveen (Technician - Shanon Hall)',
  },
]

const SUPER_HEAD_STORAGE_KEY = STORAGE_KEYS.SUPER_HEAD_SESSION

export default function SuperHeadDashboard() {
  const navigate = useNavigate()
  const { refreshStaffData, refreshAuditoriums, currentUser, logout } = useBooking()

  // 1. Session verification
  const [session, setSession] = useState(() => {
    try {
      const saved = localStorage.getItem(SUPER_HEAD_STORAGE_KEY)
      if (saved) return JSON.parse(saved)
    } catch {
      // Ignore
    }
    return ['ADMIN', 'SUPER_HEAD'].includes(currentUser?.role) ? currentUser : null
  })

  useEffect(() => {
    if (!currentUser && !localStorage.getItem(SUPER_HEAD_STORAGE_KEY)) {
      navigate('/login', { replace: true })
    }
  }, [currentUser, navigate])

  // 2. Staff Data States (Loaded directly from PostgreSQL)
  const [departmentsList, setDepartmentsList] = useState([])
  const [deanData, setDeanData] = useState(null)
  const [principalData, setPrincipalData] = useState(null)
  const [hallAdminData, setHallAdminData] = useState(null)
  const [techniciansList, setTechniciansList] = useState([])
  const [managementList, setManagementList] = useState([])
  const [auditoriumsData, setAuditoriumsData] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [apiError, setApiError] = useState(null)

  // Tab & Search States
  const [activeTab, setActiveTab] = useState('AUTHORITIES') // 'AUTHORITIES' | 'HOD' | 'TECHNICIANS' | 'AUDITORIUM' | 'TIMINGS'
  const [searchDept, setSearchDept] = useState('')

  // Auditorium Image & Details Management State
  const [selectedAudImages, setSelectedAudImages] = useState({})
  const [savingAudId, setSavingAudId] = useState(null)

  // Session Timings Configuration State
  const [sessionTimings, setSessionTimings] = useState(() => {
    try {
      const saved = localStorage.getItem('auditoria_session_timings')
      if (saved) {
        const parsed = JSON.parse(saved)
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && parsed.FN && parsed.AN) {
          return parsed
        }
      }
    } catch {
      // Ignore
    }
    return DEFAULT_SESSIONS
  })

  // Inline / Modal Editing State
  const [editingItem, setEditingItem] = useState(null)
  const [selectedDeptCode, setSelectedDeptCode] = useState('')
  const [formName, setFormName] = useState('')
  const [formEmail, setFormEmail] = useState('')
  const [formPhone, setFormPhone] = useState('')
  const [formLocation, setFormLocation] = useState('')
  const [formCapacity, setFormCapacity] = useState('')
  const [formImageUrl, setFormImageUrl] = useState('')
  const [formPassword, setFormPassword] = useState('')
  const [formError, setFormError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [successToast, setSuccessToast] = useState(null)

  // Direct Inline Setup Inputs for empty roles (Dean, Principal, Hall Admin)
  const [inlineInputs, setInlineInputs] = useState({})

  const triggerToast = (msg) => {
    setSuccessToast(msg)
    setTimeout(() => {
      setSuccessToast((curr) => (curr === msg ? null : curr))
    }, 4500)
  }

  // Session Timings Handlers
  const handleResetSessions = () => {
    if (window.confirm('Reset session windows to standard institutional schedule?')) {
      setSessionTimings(DEFAULT_SESSIONS)
      try {
        localStorage.setItem('auditoria_session_timings', JSON.stringify(DEFAULT_SESSIONS))
      } catch {
        // Ignore
      }
      triggerToast('Session timings reset to standard schedule.')
    }
  }

  const handleSaveAllTimings = () => {
    try {
      localStorage.setItem('auditoria_session_timings', JSON.stringify(sessionTimings))
    } catch {
      // Ignore
    }
    triggerToast('Session timings saved successfully.')
  }

  // Fetch all staff and auditoriums data from PostgreSQL backend
  const fetchStaffFromDb = useCallback(async () => {
    setIsLoading(true)
    setApiError(null)
    try {
      const res = await api.staff.getAll()
      if (res && res.success) {
        setDepartmentsList(res.departments || [])
        setDeanData(res.dean || null)
        setPrincipalData(res.principal || null)
        const singleAdmin =
          res.hall_admin ||
          (Array.isArray(res.hall_admins) && res.hall_admins.length > 0 ? res.hall_admins[0] : null)
        setHallAdminData(singleAdmin || null)
        setTechniciansList(res.technicians || [])
        setManagementList(res.management || [])

        if (res.departments) syncDepartmentsFromDb(res.departments)
        syncStaffFromDb({
          dean: res.dean,
          principal: res.principal,
          hall_admin: singleAdmin,
          hall_admins: singleAdmin ? [singleAdmin] : [],
        })
        if (refreshStaffData) refreshStaffData()
      }

      const audRes = await api.auditoriums.getAll().catch(() => null)
      if (audRes && audRes.auditoriums) {
        setAuditoriumsData(audRes.auditoriums)
        if (refreshAuditoriums) refreshAuditoriums()
      }
    } catch (err) {
      console.error('Error fetching staff from PostgreSQL:', err)
      setApiError('Unable to connect to PostgreSQL backend. Ensure the backend server is running.')
    } finally {
      setIsLoading(false)
    }
  }, [refreshStaffData, refreshAuditoriums])

  useEffect(() => {
    fetchStaffFromDb()
  }, [fetchStaffFromDb])

  // Save Auditorium Details (Capacity, Location, Name, Image)
  const handleSaveAuditoriumDetails = async (audId, { name, location, capacity, image_url }) => {
    setIsSubmitting(true)
    setFormError('')
    try {
      const res = await api.auditoriums.update(audId, {
        name,
        location,
        capacity: Number(capacity) || 500,
        image_url: image_url || null,
      })

      if (res && res.success) {
        triggerToast(`Auditorium "${name}" updated successfully.`)
        setEditingItem(null)
        if (refreshAuditoriums) await refreshAuditoriums()
        await fetchStaffFromDb()
      }
    } catch (err) {
      setFormError(err.message || 'Error updating auditorium.')
    } finally {
      setIsSubmitting(false)
    }
  }

  // Create New Auditorium Venue
  const handleCreateAuditorium = async ({ name, location, capacity, image_url }) => {
    if (!name || !name.trim()) {
      setFormError('Please enter the auditorium name.')
      return
    }
    if (!capacity || Number(capacity) <= 0) {
      setFormError('Please enter a valid seating capacity (e.g. 500).')
      return
    }

    setIsSubmitting(true)
    setFormError('')
    try {
      const res = await api.auditoriums.create({
        name: name.trim(),
        location: location ? location.trim() : 'College Campus',
        capacity: Number(capacity) || 500,
        facilities: ['Air conditioned', 'Sound system', 'Stage & Spotlight', 'Podium'],
        image_url: image_url || '/srl.jpg',
      })

      if (res && (res.success || res.auditorium)) {
        triggerToast(`Auditorium "${name.trim()}" added successfully.`)
        setEditingItem(null)
        if (refreshAuditoriums) await refreshAuditoriums()
        await fetchStaffFromDb()
      } else {
        setFormError(res?.message || 'Failed to create auditorium.')
      }
    } catch (err) {
      setFormError(err.message || 'Error creating auditorium in database.')
    } finally {
      setIsSubmitting(false)
    }
  }

  // Remove / Revert Auditorium Image to Default
  const handleRemoveAudImage = async (audId, audName) => {
    if (
      !window.confirm(
        `Are you sure you want to remove the custom image for ${audName}? It will revert to the default campus visual.`
      )
    ) {
      return
    }
    setSavingAudId(audId)
    try {
      const fallbackImg = audName.toLowerCase().includes('srl')
        ? '/srl.jpg'
        : audName.toLowerCase().includes('civil')
        ? '/civil.jpg'
        : '/shanon.jpg'
      const res = await api.auditoriums.update(audId, { image_url: fallbackImg })
      if (res && res.success) {
        triggerToast(`Image for ${audName} reverted to default.`)
        setSelectedAudImages((prev) => {
          const next = { ...prev }
          delete next[audId]
          return next
        })
        if (refreshAuditoriums) await refreshAuditoriums()
        await fetchStaffFromDb()
      }
    } catch (err) {
      alert(err.message || 'Error resetting auditorium image.')
    } finally {
      setSavingAudId(null)
    }
  }

  const handleAudImageSelect = (audId, file) => {
    if (!file) return
    const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif']
    if (!allowedTypes.includes(file.type.toLowerCase())) {
      setSelectedAudImages((prev) => ({
        ...prev,
        [audId]: {
          ...(prev[audId] || {}),
          error: 'Please select a valid image file (JPG, PNG, WEBP, GIF).',
        },
      }))
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setSelectedAudImages((prev) => ({
        ...prev,
        [audId]: { ...(prev[audId] || {}), error: 'Image size must be less than 5MB.' },
      }))
      return
    }

    const previewUrl = URL.createObjectURL(file)
    setSelectedAudImages((prev) => ({
      ...prev,
      [audId]: { file, previewUrl, error: null },
    }))
  }

  const handleCancelAudImage = (audId) => {
    setSelectedAudImages((prev) => {
      const next = { ...prev }
      delete next[audId]
      return next
    })
  }

  const handleSaveAudImage = async (audId, audName) => {
    const selected = selectedAudImages[audId]
    if (!selected || !selected.file) {
      alert('Please choose an image file to upload first.')
      return
    }

    setSavingAudId(audId)
    try {
      const res = await api.auditoriums.updateImage(audId, selected.file)
      if (res && res.success) {
        triggerToast(`Image for ${audName || 'Auditorium'} saved permanently in PostgreSQL.`)
        setSelectedAudImages((prev) => {
          const next = { ...prev }
          delete next[audId]
          return next
        })
        if (refreshAuditoriums) await refreshAuditoriums()
        await fetchStaffFromDb()
      }
    } catch (err) {
      alert(err.message || 'Error saving auditorium image to database.')
    } finally {
      setSavingAudId(null)
    }
  }

  const handleSignOut = () => {
    logout()
    setSession(null)
    navigate('/login', { replace: true })
  }

  const handleInlineChange = (key, field, value) => {
    setInlineInputs((prev) => ({
      ...prev,
      [key]: {
        ...(prev[key] || {}),
        [field]: value,
      },
    }))
  }

  // 1. SAVE HOD TO POSTGRESQL (Department + Email + Mobile + Password only; no personal HOD name)
  const handleSaveHod = async (dept, customEmail, customPassword, customPhone) => {
    setFormError('')
    const inputState = inlineInputs[`hod_${dept.code}`] || {}
    const emailToSave = (customEmail !== undefined ? customEmail : inputState.email || '')
      .trim()
      .toLowerCase()
    const passwordToSave = (
      customPassword !== undefined ? customPassword : inputState.password || ''
    ).trim()
    const phoneToSave = (customPhone !== undefined ? customPhone : inputState.phone || '').trim()

    if (!emailToSave || !emailToSave.includes('@')) {
      setFormError('Please enter a valid department email.')
      return
    }
    if (passwordToSave && passwordToSave.length < 8) {
      setFormError('Password must be at least 8 characters long.')
      return
    }

    setIsSubmitting(true)
    try {
      const res = await api.staff.saveHod({
        dept_id: dept.id,
        code: dept.code,
        name: dept.name,
        hod_email: emailToSave,
        phone: phoneToSave || null,
        password: passwordToSave || undefined,
      })

      if (res && res.success) {
        triggerToast(`Department of ${dept.code} account saved.`)
        setEditingItem(null)
        setInlineInputs((prev) => {
          const next = { ...prev }
          delete next[`hod_${dept.code}`]
          return next
        })
        await fetchStaffFromDb()
      }
    } catch (err) {
      setFormError(err.message || 'Could not save the department account.')
    } finally {
      setIsSubmitting(false)
    }
  }

  // 2. CREATE NEW DEAN IN POSTGRESQL
  const handleAddDean = async (customName, customEmail, customPassword, customPhone) => {
    setFormError('')
    const nameToSave = (customName || '').trim()
    const emailToSave = (customEmail || '').trim().toLowerCase()
    const passwordToSave = (customPassword || '').trim()
    const phoneToSave = (customPhone || '').trim()

    if (!nameToSave) {
      setFormError('Please enter the Dean Name.')
      return
    }
    if (!emailToSave || !emailToSave.includes('@')) {
      setFormError('Please enter a valid Dean Email.')
      return
    }
    if (!passwordToSave) {
      setFormError('Please enter a Password for the Dean account.')
      return
    }
    if (passwordToSave.length < 8) {
      setFormError('Password must be at least 8 characters long.')
      return
    }

    setIsSubmitting(true)
    try {
      const res = await api.staff.addDean({
        name: nameToSave,
        email: emailToSave,
        password: passwordToSave,
        phone: phoneToSave || null,
      })

      if (res && res.success) {
        triggerToast(`New Dean "${nameToSave}" created successfully in PostgreSQL.`)
        setEditingItem(null)
        await fetchStaffFromDb()
      }
    } catch (err) {
      setFormError(err.message || 'Error creating Dean in PostgreSQL database.')
    } finally {
      setIsSubmitting(false)
    }
  }

  // 2B. EDIT / SAVE EXISTING DEAN TO POSTGRESQL
  const handleSaveDean = async (customName, customEmail, customPassword, customPhone) => {
    setFormError('')
    const inputState = inlineInputs['dean'] || {}
    const nameToSave = (customName !== undefined ? customName : inputState.name || '').trim()
    const emailToSave = (customEmail !== undefined ? customEmail : inputState.email || '')
      .trim()
      .toLowerCase()
    const passwordToSave = (
      customPassword !== undefined ? customPassword : inputState.password || ''
    ).trim()
    const phoneToSave = (customPhone !== undefined ? customPhone : inputState.phone || '').trim()

    if (!nameToSave) {
      setFormError('Please enter the Dean Name.')
      return
    }
    if (!emailToSave || !emailToSave.includes('@')) {
      setFormError('Please enter a valid Dean Email.')
      return
    }
    if (passwordToSave && passwordToSave.length < 8) {
      setFormError('Password must be at least 8 characters long.')
      return
    }

    setIsSubmitting(true)
    try {
      const res = await api.staff.saveDean({
        id: editingItem?.data?.id || deanData?.id,
        name: nameToSave,
        email: emailToSave,
        password: passwordToSave || undefined,
        phone: phoneToSave || null,
      })

      if (res && res.success) {
        triggerToast('Dean information saved permanently in PostgreSQL.')
        setEditingItem(null)
        setInlineInputs((prev) => {
          const next = { ...prev }
          delete next['dean']
          return next
        })
        await fetchStaffFromDb()
      }
    } catch (err) {
      setFormError(err.message || 'Error saving Dean to PostgreSQL database.')
    } finally {
      setIsSubmitting(false)
    }
  }

  // 3. CREATE NEW PRINCIPAL IN POSTGRESQL
  const handleAddPrincipal = async (customName, customEmail, customPassword, customPhone) => {
    setFormError('')
    const nameToSave = (customName || '').trim()
    const emailToSave = (customEmail || '').trim().toLowerCase()
    const passwordToSave = (customPassword || '').trim()
    const phoneToSave = (customPhone || '').trim()

    if (!nameToSave) {
      setFormError('Please enter the Principal Name.')
      return
    }
    if (!emailToSave || !emailToSave.includes('@')) {
      setFormError('Please enter a valid Principal Email.')
      return
    }
    if (!passwordToSave) {
      setFormError('Please enter a Password for the Principal account.')
      return
    }
    if (passwordToSave.length < 8) {
      setFormError('Password must be at least 8 characters long.')
      return
    }

    setIsSubmitting(true)
    try {
      const res = await api.staff.addPrincipal({
        name: nameToSave,
        email: emailToSave,
        password: passwordToSave,
        phone: phoneToSave || null,
      })

      if (res && res.success) {
        triggerToast(`New Principal "${nameToSave}" created successfully in PostgreSQL.`)
        setEditingItem(null)
        await fetchStaffFromDb()
      }
    } catch (err) {
      setFormError(err.message || 'Error creating Principal in PostgreSQL database.')
    } finally {
      setIsSubmitting(false)
    }
  }

  // 3B. EDIT / SAVE EXISTING PRINCIPAL TO POSTGRESQL
  const handleSavePrincipal = async (customName, customEmail, customPassword, customPhone) => {
    setFormError('')
    const inputState = inlineInputs['principal'] || {}
    const nameToSave = (customName !== undefined ? customName : inputState.name || '').trim()
    const emailToSave = (customEmail !== undefined ? customEmail : inputState.email || '')
      .trim()
      .toLowerCase()
    const passwordToSave = (
      customPassword !== undefined ? customPassword : inputState.password || ''
    ).trim()
    const phoneToSave = (customPhone !== undefined ? customPhone : inputState.phone || '').trim()

    if (!nameToSave) {
      setFormError('Please enter the Principal Name.')
      return
    }
    if (!emailToSave || !emailToSave.includes('@')) {
      setFormError('Please enter a valid Principal Email.')
      return
    }
    if (passwordToSave && passwordToSave.length < 8) {
      setFormError('Password must be at least 8 characters long.')
      return
    }

    setIsSubmitting(true)
    try {
      const res = await api.staff.savePrincipal({
        id: editingItem?.data?.id || principalData?.id,
        name: nameToSave,
        email: emailToSave,
        password: passwordToSave || undefined,
        phone: phoneToSave || null,
      })

      if (res && res.success) {
        triggerToast('Principal information saved permanently in PostgreSQL.')
        setEditingItem(null)
        setInlineInputs((prev) => {
          const next = { ...prev }
          delete next['principal']
          return next
        })
        await fetchStaffFromDb()
      }
    } catch (err) {
      setFormError(err.message || 'Error saving Principal to PostgreSQL database.')
    } finally {
      setIsSubmitting(false)
    }
  }

  // 4. CREATE NEW HALL ADMIN IN POSTGRESQL (SINGLE ACCOUNT SYSTEM-WIDE)
  const handleAddHallAdmin = async (customName, customEmail, customPassword, customPhone) => {
    setFormError('')
    const nameToSave = (customName || '').trim()
    const emailToSave = (customEmail || '').trim().toLowerCase()
    const passwordToSave = (customPassword || '').trim()
    const phoneToSave = (customPhone || '').trim()

    if (hallAdminData?.name && hallAdminData?.email) {
      setFormError('Only one Hall Admin is allowed. Please edit the existing Hall Admin instead.')
      return
    }
    if (!nameToSave) {
      setFormError('Please enter the Hall Admin Name.')
      return
    }
    if (!emailToSave || !emailToSave.includes('@')) {
      setFormError('Please enter a valid Hall Admin Email.')
      return
    }
    if (!passwordToSave) {
      setFormError('Please enter a Password for the Hall Admin account.')
      return
    }
    if (passwordToSave.length < 8) {
      setFormError('Password must be at least 8 characters long.')
      return
    }

    setIsSubmitting(true)
    try {
      const res = await api.staff.addHallAdmin({
        admin_name: nameToSave,
        admin_email: emailToSave,
        password: passwordToSave,
        phone: phoneToSave || null,
      })

      if (res && res.success) {
        triggerToast('Hall Admin account created successfully in PostgreSQL.')
        setEditingItem(null)
        await fetchStaffFromDb()
      }
    } catch (err) {
      setFormError(err.message || 'Error creating Hall Admin in PostgreSQL database.')
    } finally {
      setIsSubmitting(false)
    }
  }

  // 4B. EDIT / SAVE EXISTING HALL ADMIN TO POSTGRESQL
  const handleSaveHallAdmin = async (customName, customEmail, customPassword, customPhone) => {
    setFormError('')
    const inputState = inlineInputs['hall_admin'] || {}
    const nameToSave = (customName !== undefined ? customName : inputState.name || '').trim()
    const emailToSave = (customEmail !== undefined ? customEmail : inputState.email || '')
      .trim()
      .toLowerCase()
    const passwordToSave = (customPassword || '').trim()
    const phoneToSave = (customPhone !== undefined ? customPhone : inputState.phone || '').trim()

    if (!nameToSave) {
      setFormError('Please enter the Hall Admin Name.')
      return
    }
    if (!emailToSave || !emailToSave.includes('@')) {
      setFormError('Please enter a valid Hall Admin Email.')
      return
    }
    if (passwordToSave && passwordToSave.length < 8) {
      setFormError('Password must be at least 8 characters long.')
      return
    }

    setIsSubmitting(true)
    try {
      const res = await api.staff.saveHallAdmin({
        id: editingItem?.data?.id || hallAdminData?.id,
        admin_name: nameToSave,
        admin_email: emailToSave,
        password: passwordToSave || undefined,
        phone: phoneToSave || null,
      })

      if (res && res.success) {
        triggerToast('Hall Admin information saved permanently in PostgreSQL.')
        setEditingItem(null)
        setInlineInputs((prev) => {
          const next = { ...prev }
          delete next['hall_admin']
          return next
        })
        await fetchStaffFromDb()
      }
    } catch (err) {
      setFormError(err.message || 'Error saving Hall Admin to PostgreSQL database.')
    } finally {
      setIsSubmitting(false)
    }
  }

  // 5. CREATE NEW TECHNICIAN IN POSTGRESQL
  const handleAddTechnician = async (customName, customEmail, customPhone, customPassword = '') => {
    setFormError('')
    const techPassword = (customPassword || '').trim()
    if (techPassword.length < 8) {
      setFormError('Set a password of at least 8 characters so the technician can sign in.')
      return
    }
    const nameToSave = (customName || '').trim()
    const emailToSave = (customEmail || '').trim().toLowerCase()
    const phoneToSave = (customPhone || '').trim()

    if (!nameToSave) {
      setFormError('Please enter the Technician Name.')
      return
    }
    if (!emailToSave || !emailToSave.includes('@')) {
      setFormError('Please enter a valid Technician Email address.')
      return
    }
    if (!phoneToSave) {
      setFormError('Please enter the Technician Phone Number.')
      return
    }
    const digitsOnly = phoneToSave.replace(/\D/g, '')
    if (digitsOnly.length !== 10) {
      setFormError('Technician Phone Number must be a valid 10-digit phone number.')
      return
    }

    setIsSubmitting(true)
    try {
      const res = await api.staff.addTechnician({
        name: nameToSave,
        technician_name: nameToSave,
        email: emailToSave,
        technician_email: emailToSave,
        phone: phoneToSave,
        technician_phone: phoneToSave,
        designation: 'Auditorium Controller / Technician',
        password: techPassword,
      })

      if (res && res.success) {
        triggerToast(`Technician "${nameToSave}" added.`)
        setEditingItem(null)
        await fetchStaffFromDb()
      }
    } catch (err) {
      setFormError(err.message || 'Error creating Technician in PostgreSQL database.')
    } finally {
      setIsSubmitting(false)
    }
  }

  // 5B. EDIT / SAVE EXISTING TECHNICIAN TO POSTGRESQL
  const handleSaveTechnician = async (techId, customName, customEmail, customPhone, customPassword = '') => {
    setFormError('')
    const techPassword = (customPassword || '').trim()
    if (techPassword && techPassword.length < 8) {
      setFormError('Password must be at least 8 characters long.')
      return
    }
    const nameToSave = (customName || '').trim()
    const emailToSave = (customEmail || '').trim().toLowerCase()
    const phoneToSave = (customPhone || '').trim()

    if (!nameToSave) {
      setFormError('Please enter the Technician Name.')
      return
    }
    if (!emailToSave || !emailToSave.includes('@')) {
      setFormError('Please enter a valid Technician Email address.')
      return
    }
    if (!phoneToSave) {
      setFormError('Please enter the Technician Phone Number.')
      return
    }
    const digitsOnly = phoneToSave.replace(/\D/g, '')
    if (digitsOnly.length !== 10) {
      setFormError('Technician Phone Number must be a valid 10-digit phone number.')
      return
    }

    setIsSubmitting(true)
    try {
      const res = await api.staff.updateTechnician(techId, {
        id: techId,
        name: nameToSave,
        technician_name: nameToSave,
        email: emailToSave,
        technician_email: emailToSave,
        phone: phoneToSave,
        technician_phone: phoneToSave,
        designation: 'Auditorium Controller / Technician',
        ...(techPassword ? { password: techPassword } : {}),
      })

      if (res && res.success) {
        triggerToast(`Technician "${nameToSave}" updated.`)
        setEditingItem(null)
        await fetchStaffFromDb()
      }
    } catch (err) {
      setFormError(err.message || 'Error updating Technician in PostgreSQL database.')
    } finally {
      setIsSubmitting(false)
    }
  }

  // Open Modals
  const openAddHodModal = () => {
    setFormError('')
    setFormName('')
    setFormEmail('')
    setFormPhone('')
    setFormPassword('')
    const firstEmptyDept = departmentsList.find((d) => !d.hod_email)
    setSelectedDeptCode(firstEmptyDept ? firstEmptyDept.code : departmentsList[0]?.code || '')
    setEditingItem({
      type: 'ADD_HOD',
      title: 'Add Department Account',
      subtitle: 'Assign Department Email, Mobile & Password in PostgreSQL',
    })
  }

  const openAddDeanModal = () => {
    setFormError('')
    setFormName('')
    setFormEmail('')
    setFormPhone('')
    setFormPassword('')
    setEditingItem({
      type: 'ADD_DEAN',
      title: 'Add Dean',
      subtitle: 'Create a new Dean clearance authority in PostgreSQL database',
    })
  }

  const openAddPrincipalModal = () => {
    setFormError('')
    setFormName('')
    setFormEmail('')
    setFormPhone('')
    setFormPassword('')
    setEditingItem({
      type: 'ADD_PRINCIPAL',
      title: 'Add Principal',
      subtitle: 'Create a new Principal executive sanction head in PostgreSQL database',
    })
  }

  const openAddHallAdminModal = () => {
    setFormError('')
    if (hallAdminData?.name && hallAdminData?.email) {
      alert(
        'Only one Hall Admin is allowed in the entire system. Please use Edit to update the existing Hall Admin.'
      )
      return
    }
    setFormName('')
    setFormEmail('')
    setFormPhone('')
    setFormPassword('')
    setEditingItem({
      type: 'ADD_HALL_ADMIN',
      title: 'Add Hall Admin',
      subtitle: 'Create the single Hall Admin / Auditorium Head in PostgreSQL database',
    })
  }

  const openAddTechnicianModal = () => {
    setFormError('')
    setFormName('')
    setFormEmail('')
    setFormPhone('')
    setFormPassword('')
    setEditingItem({
      type: 'ADD_TECHNICIAN',
      title: 'Add Technician',
      subtitle: 'Create a new technical staff account stored in PostgreSQL database',
    })
  }

  // Management accounts (book halls and view all bookings)
  const handleSaveManagement = async (existingId, name, email, phone, password) => {
    setFormError('')
    const cleanPassword = (password || '').trim()
    if (!existingId && cleanPassword.length < 8) {
      setFormError('Set a password of at least 8 characters.')
      return
    }
    setIsSubmitting(true)
    try {
      const payload = { name: (name || '').trim(), email: (email || '').trim().toLowerCase(), phone: (phone || '').trim() }
      if (cleanPassword) payload.password = cleanPassword
      const res = existingId
        ? await api.staff.saveManagement({ id: existingId, ...payload })
        : await api.staff.addManagement(payload)
      if (res && res.success) {
        triggerToast(existingId ? `Management account "${payload.name}" updated.` : `Management account "${payload.name}" added.`)
        setEditingItem(null)
        await fetchStaffFromDb()
      }
    } catch (err) {
      setFormError(err.message || 'Could not save the Management account.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const openAddManagementModal = () => {
    setFormError('')
    setFormName('')
    setFormEmail('')
    setFormPhone('')
    setFormPassword('')
    setEditingItem({ type: 'ADD_MANAGEMENT', title: 'Add Management Account', subtitle: 'Can book halls and view all bookings' })
  }

  const openEditManagementModal = (account) => {
    setFormError('')
    setFormName(account?.name || '')
    setFormEmail(account?.email || '')
    setFormPhone(account?.phone || '')
    setFormPassword('')
    setEditingItem({ type: 'MANAGEMENT', data: account, title: `Edit ${account?.name || 'Management Account'}`, subtitle: 'Leave the password blank to keep it unchanged' })
  }

  const openAddAuditoriumModal = () => {
    setFormError('')
    setFormName('')
    setFormLocation('')
    setFormCapacity(500)
    setFormImageUrl('/srl.jpg')
    setEditingItem({
      type: 'ADD_AUDITORIUM',
      title: 'Add New Auditorium',
      subtitle: 'Create and register a new institutional auditorium venue stored in PostgreSQL',
    })
  }

  const openEditModal = (type, data) => {
    setFormError('')
    setFormPassword('')
    if (type === 'HOD') {
      setEditingItem({
        type: 'HOD',
        data,
        title: `Edit Department of ${data.code}`,
        subtitle: `${data.name} · Update email, mobile & password`,
      })
      setFormName('')
      setFormEmail(data.hod_email || data.email || '')
      setFormPhone(data.phone || data.phone_number || '')
    } else if (type === 'DEAN') {
      setEditingItem({
        type: 'DEAN',
        data,
        title: 'Edit Dean Details',
        subtitle: 'Institutional Academic Affairs Clearance Authority',
      })
      setFormName(data?.name || '')
      setFormEmail(data?.email || '')
      setFormPhone(data?.phone || data?.phone_number || '')
    } else if (type === 'PRINCIPAL') {
      setEditingItem({
        type: 'PRINCIPAL',
        data,
        title: 'Edit Principal Details',
        subtitle: 'Executive Sanction & Institutional Head',
      })
      setFormName(data?.name || '')
      setFormEmail(data?.email || '')
      setFormPhone(data?.phone || data?.phone_number || '')
    } else if (type === 'HALL_ADMIN') {
      setEditingItem({
        type: 'HALL_ADMIN',
        data: hallAdminData || data,
        title: 'Edit Hall Admin Details',
        subtitle: 'Central Venue & Auditorium Logistics Head',
      })
      setFormName(hallAdminData?.name || data?.name || data?.admin_name || '')
      setFormEmail(hallAdminData?.email || data?.email || data?.admin_email || '')
      setFormPhone(hallAdminData?.phone || data?.phone || data?.phone_number || '')
    } else if (type === 'TECHNICIAN') {
      setEditingItem({
        type: 'TECHNICIAN',
        data,
        title: `Edit Technician — ${data.technician_name || data.name}`,
        subtitle: 'Auditorium Operations & Duty Technical Support Staff',
      })
      setFormName(data?.technician_name || data?.name || '')
      setFormEmail(data?.technician_email || data?.email || '')
      setFormPhone(data?.technician_phone || data?.phone || data?.phone_number || '')
    } else if (type === 'AUDITORIUM') {
      const audName = data.name || data.auditorium_name || ''
      const fallbackImg = audName.toLowerCase().includes('srl')
        ? '/srl.jpg'
        : audName.toLowerCase().includes('civil')
        ? '/civil.jpg'
        : '/shanon.jpg'
      setEditingItem({
        type: 'AUDITORIUM',
        data,
        title: `Edit ${audName}`,
        subtitle: `Venue ID: ${data.id || data.auditorium_id} · Update seating capacity, campus location, and details`,
      })
      setFormName(audName)
      setFormLocation(data.location || '')
      setFormCapacity(
        data.capacity ||
          (audName.toLowerCase().includes('civil')
            ? 1200
            : audName.toLowerCase().includes('shanon')
            ? 800
            : 500)
      )
      setFormImageUrl(data.image_url || data.image || fallbackImg)
    }
  }

  const handleModalSubmit = async (e) => {
    e.preventDefault()
    if (!editingItem) return

    if (editingItem.type === 'ADD_HOD') {
      const chosenDept = departmentsList.find((d) => d.code === selectedDeptCode)
      if (!chosenDept) {
        setFormError('Please select a department.')
        return
      }
      if (chosenDept.hod_email) {
        setFormError('This department already has an account. Use Edit to update it.')
        return
      }
      if (!formPassword.trim()) {
        setFormError('Please enter a password for the department account.')
        return
      }
      await handleSaveHod(chosenDept, formEmail, formPassword, formPhone)
    } else if (editingItem.type === 'ADD_DEAN') {
      await handleAddDean(formName, formEmail, formPassword, formPhone)
    } else if (editingItem.type === 'ADD_PRINCIPAL') {
      await handleAddPrincipal(formName, formEmail, formPassword, formPhone)
    } else if (editingItem.type === 'ADD_HALL_ADMIN') {
      await handleAddHallAdmin(formName, formEmail, formPassword, formPhone)
    } else if (editingItem.type === 'ADD_TECHNICIAN') {
      await handleAddTechnician(formName, formEmail, formPhone, formPassword)
    } else if (editingItem.type === 'ADD_MANAGEMENT') {
      await handleSaveManagement(null, formName, formEmail, formPhone, formPassword)
    } else if (editingItem.type === 'MANAGEMENT') {
      await handleSaveManagement(editingItem.data.id, formName, formEmail, formPhone, formPassword)
    } else if (editingItem.type === 'HOD') {
      await handleSaveHod(editingItem.data, formEmail, formPassword, formPhone)
    } else if (editingItem.type === 'DEAN') {
      await handleSaveDean(formName, formEmail, formPassword, formPhone)
    } else if (editingItem.type === 'PRINCIPAL') {
      await handleSavePrincipal(formName, formEmail, formPassword, formPhone)
    } else if (editingItem.type === 'HALL_ADMIN') {
      await handleSaveHallAdmin(formName, formEmail, formPassword, formPhone)
    } else if (editingItem.type === 'TECHNICIAN') {
      await handleSaveTechnician(editingItem.data.id, formName, formEmail, formPhone, formPassword)
    } else if (editingItem.type === 'AUDITORIUM') {
      const audId = editingItem.data.id || editingItem.data.auditorium_id
      await handleSaveAuditoriumDetails(audId, {
        name: formName,
        location: formLocation,
        capacity: formCapacity,
        image_url: formImageUrl,
      })
    } else if (editingItem.type === 'ADD_AUDITORIUM') {
      await handleCreateAuditorium({
        name: formName,
        location: formLocation,
        capacity: formCapacity,
        image_url: formImageUrl,
      })
    }
  }

  // Filtered departments for HOD tab
  const filteredDepartments = departmentsList.filter((d) => {
    if (!searchDept.trim()) return true
    const q = searchDept.toLowerCase().trim()
    return (
      d.name?.toLowerCase().includes(q) ||
      d.code?.toLowerCase().includes(q) ||
      `department of ${d.code}`.toLowerCase().includes(q) ||
      d.hod_email?.toLowerCase().includes(q) ||
      d.phone?.toLowerCase().includes(q)
    )
  })

  if (!session) {
    return null
  }

  const venuesList = auditoriumsData.length > 0 ? auditoriumsData : STANDARD_AUDITORIUMS
  const assignedHodsCount = departmentsList.filter((d) => Boolean(d.hod_email)).length
  const authoritiesCount =
    (deanData?.name ? 1 : 0) + (principalData?.name ? 1 : 0) + (hallAdminData?.name ? 1 : 0)

  const tabItems = [
    { value: 'AUTHORITIES', label: 'Authorities', icon: Landmark, count: authoritiesCount },
    { value: 'HOD', label: 'Departments', count: departmentsList.length || 12 },
    { value: 'MANAGEMENT', label: 'Management', icon: Users, count: managementList.length },
    { value: 'TECHNICIANS', label: 'Technicians', icon: Wrench, count: techniciansList.length },
    { value: 'AUDITORIUM', label: 'Auditoriums', icon: Building2, count: venuesList.length },
    { value: 'TIMINGS', label: 'Session Timings', icon: Clock },
  ]

  const inputFieldClass =
    'w-full h-10 rounded-xl border border-[#DCE3EC] bg-white px-3 text-xs sm:text-[13px] text-[#0F172A] placeholder:text-[#94A3B8] outline-none focus:border-[#234060] focus:ring-2 focus:ring-[#234060]/12 transition-all'

  const labelFieldClass =
    'block text-[10px] font-bold uppercase tracking-wider text-[#475569] mb-1.5'

  return (
    <div className="min-h-screen bg-[#F7F9FB] text-[#0F172A] pb-16">
      {/* Top Portal Header */}
      <PortalHeader
        brandTitle="PSNA Auditorium"
        portalBadge="Hall Admin"
        onBrandClick={() => navigate('/profile')}
        navItems={[
          { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, onClick: () => navigate('/profile') },
          { key: 'admin', label: 'Administration', icon: ShieldCheck, active: true, onClick: () => setActiveTab('AUTHORITIES') },
        ]}
        userName={session.name || 'Hall Admin'}
        userRole="Hall Admin"
        userAvatarLetter={(session.name || 'H')[0]}
        onSignOut={handleSignOut}
        rightActions={
          <div className="flex items-center gap-2">
            <NotificationBell />
            <Button
              variant="outline"
              size="sm"
              onClick={fetchStaffFromDb}
              disabled={isLoading}
              title="Refresh staff and auditorium data"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#234060] ${isLoading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{isLoading ? 'Syncing...' : 'Refresh'}</span>
            </Button>
          </div>
        }
      />

      {/* Main Container */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 space-y-6">
        {/* Notifications */}
        {successToast && (
          <NotificationBanner
            variant="success"
            title="Changes Saved"
            message={successToast}
            onDismiss={() => setSuccessToast(null)}
          />
        )}

        {apiError && (
          <NotificationBanner
            variant="error"
            title="PostgreSQL Sync Warning"
            message={apiError}
            action={
              <Button variant="destructive" size="xs" onClick={fetchStaffFromDb}>
                Retry
              </Button>
            }
          />
        )}

        {/* Institutional Overview Header + KPI Strip */}
        <PageHeader
          eyebrow="Administration"
          eyebrowIcon={ShieldCheck}
          title="Accounts, Halls & Sessions"
          description="Manage sign-in accounts, technicians, auditoriums and session timings."
          actions={
            <Button variant="primary" onClick={openAddAuditoriumModal}>
              <Plus className="w-4 h-4" />
              <span>Add Auditorium</span>
            </Button>
          }
        />

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <MetricCard
            accent
            label="Department accounts"
            value={`${assignedHodsCount}/${departmentsList.length || 12}`}
            helper="Active department accounts"
            icon={Users}
            onClick={() => setActiveTab('HOD')}
          />
          <MetricCard
            label="Authorities"
            value={`${authoritiesCount}/3`}
            helper="Principal · Dean · Hall Admin"
            icon={Landmark}
            onClick={() => setActiveTab('AUTHORITIES')}
          />
          <MetricCard
            label="Duty Technicians"
            value={techniciansList.length}
            helper="Registered technical crew"
            icon={Wrench}
            onClick={() => setActiveTab('TECHNICIANS')}
          />
          <MetricCard
            label="Campus Auditoriums"
            value={venuesList.length}
            helper="Active bookable venues"
            icon={Building2}
            onClick={() => setActiveTab('AUDITORIUM')}
          />
        </div>

        {/* Clean Section Switcher (5 Logical Tabs) */}
        <div className="flex items-center">
          <SegmentedTabs items={tabItems} value={activeTab} onChange={setActiveTab} />
        </div>

        {/* 1. APPROVAL AUTHORITIES (Principal, Dean & Hall Admin in clean 3-column grid) */}
        {activeTab === 'AUTHORITIES' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* PRINCIPAL CARD */}
            <Card className="p-5 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#EDF2F7]">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[#EEF3F8] border border-[#234060]/15 flex items-center justify-center text-[#234060] shrink-0">
                      <Landmark className="w-4.5 h-4.5" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-base font-bold text-[#0F172A] truncate">Principal</h2>
                      <p className="text-[11px] text-[#64748B]">Tier 1 · Executive Sanction</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {principalData?.name && principalData?.email && (
                      <Button
                        variant="outline"
                        size="xs"
                        onClick={() => openEditModal('PRINCIPAL', principalData)}
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Edit</span>
                      </Button>
                    )}
                    <Button variant="primary" size="xs" onClick={openAddPrincipalModal}>
                      <Plus className="w-3 h-3" />
                      <span>Add</span>
                    </Button>
                  </div>
                </div>

                {principalData?.name && principalData?.email ? (
                  <div className="space-y-2.5 text-xs">
                    <div className="p-3 rounded-xl bg-[#F7F9FB] border border-[#E2E8F0]">
                      <span className="text-[10px] uppercase font-bold tracking-wider text-[#64748B] block">
                        Name
                      </span>
                      <span className="text-sm font-bold text-[#0F172A] mt-0.5 block truncate">
                        {principalData.name}
                      </span>
                    </div>
                    <div className="p-3 rounded-xl bg-[#F7F9FB] border border-[#E2E8F0]">
                      <span className="text-[10px] uppercase font-bold tracking-wider text-[#64748B] block">
                        Email
                      </span>
                      <span className="font-mono text-[#0F172A] mt-0.5 block truncate">
                        {principalData.email}
                      </span>
                    </div>
                    <div className="p-3 rounded-xl bg-[#F7F9FB] border border-[#E2E8F0]">
                      <span className="text-[10px] uppercase font-bold tracking-wider text-[#64748B] block">
                        Phone
                      </span>
                      <span className="font-mono text-[#0F172A] mt-0.5 block tabular-nums">
                        {principalData.phone || 'Not set'}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 rounded-xl bg-[#EEF3F8] border border-[#234060]/15 space-y-3">
                    <p className="text-xs font-semibold text-[#234060]">Initial Principal Setup</p>
                    <input
                      type="text"
                      value={inlineInputs['principal']?.name || ''}
                      onChange={(e) => handleInlineChange('principal', 'name', e.target.value)}
                      placeholder="Principal Name"
                      className={inputFieldClass}
                    />
                    <input
                      type="email"
                      value={inlineInputs['principal']?.email || ''}
                      onChange={(e) => handleInlineChange('principal', 'email', e.target.value)}
                      placeholder="Principal Email"
                      className={`${inputFieldClass} font-mono`}
                    />
                    <input
                      type="tel"
                      value={inlineInputs['principal']?.phone || ''}
                      onChange={(e) => handleInlineChange('principal', 'phone', e.target.value)}
                      placeholder="Phone (Optional)"
                      className={inputFieldClass}
                    />
                    <Button
                      variant="primary"
                      onClick={() => handleSavePrincipal()}
                      disabled={isSubmitting}
                      className="w-full"
                    >
                      {isSubmitting ? 'Saving...' : 'Save Principal'}
                    </Button>
                  </div>
                )}
              </div>
            </Card>

            {/* DEAN CARD */}
            <Card className="p-5 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#EDF2F7]">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[#EEF3F8] border border-[#234060]/15 flex items-center justify-center text-[#234060] shrink-0">
                      <GraduationCap className="w-4.5 h-4.5" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-base font-bold text-[#0F172A] truncate">Dean</h2>
                      <p className="text-[11px] text-[#64748B]">Tier 2 · Academic Clearance</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {deanData?.name && deanData?.email && (
                      <Button
                        variant="outline"
                        size="xs"
                        onClick={() => openEditModal('DEAN', deanData)}
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Edit</span>
                      </Button>
                    )}
                    <Button variant="primary" size="xs" onClick={openAddDeanModal}>
                      <Plus className="w-3 h-3" />
                      <span>Add</span>
                    </Button>
                  </div>
                </div>

                {deanData?.name && deanData?.email ? (
                  <div className="space-y-2.5 text-xs">
                    <div className="p-3 rounded-xl bg-[#F7F9FB] border border-[#E2E8F0]">
                      <span className="text-[10px] uppercase font-bold tracking-wider text-[#64748B] block">
                        Name
                      </span>
                      <span className="text-sm font-bold text-[#0F172A] mt-0.5 block truncate">
                        {deanData.name}
                      </span>
                    </div>
                    <div className="p-3 rounded-xl bg-[#F7F9FB] border border-[#E2E8F0]">
                      <span className="text-[10px] uppercase font-bold tracking-wider text-[#64748B] block">
                        Email
                      </span>
                      <span className="font-mono text-[#0F172A] mt-0.5 block truncate">
                        {deanData.email}
                      </span>
                    </div>
                    <div className="p-3 rounded-xl bg-[#F7F9FB] border border-[#E2E8F0]">
                      <span className="text-[10px] uppercase font-bold tracking-wider text-[#64748B] block">
                        Phone
                      </span>
                      <span className="font-mono text-[#0F172A] mt-0.5 block tabular-nums">
                        {deanData.phone || 'Not set'}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 rounded-xl bg-[#EEF3F8] border border-[#234060]/15 space-y-3">
                    <p className="text-xs font-semibold text-[#234060]">Initial Dean Setup</p>
                    <input
                      type="text"
                      value={inlineInputs['dean']?.name || ''}
                      onChange={(e) => handleInlineChange('dean', 'name', e.target.value)}
                      placeholder="Dean Name"
                      className={inputFieldClass}
                    />
                    <input
                      type="email"
                      value={inlineInputs['dean']?.email || ''}
                      onChange={(e) => handleInlineChange('dean', 'email', e.target.value)}
                      placeholder="Dean Email"
                      className={`${inputFieldClass} font-mono`}
                    />
                    <input
                      type="tel"
                      value={inlineInputs['dean']?.phone || ''}
                      onChange={(e) => handleInlineChange('dean', 'phone', e.target.value)}
                      placeholder="Phone (Optional)"
                      className={inputFieldClass}
                    />
                    <Button
                      variant="primary"
                      onClick={() => handleSaveDean()}
                      disabled={isSubmitting}
                      className="w-full"
                    >
                      {isSubmitting ? 'Saving...' : 'Save Dean'}
                    </Button>
                  </div>
                )}
              </div>
            </Card>

            {/* HALL ADMIN CARD */}
            <Card className="p-5 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#EDF2F7]">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[#EEF3F8] border border-[#234060]/15 flex items-center justify-center text-[#234060] shrink-0">
                      <Building className="w-4.5 h-4.5" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-base font-bold text-[#0F172A] truncate">Hall Admin</h2>
                      <p className="text-[11px] text-[#64748B]">
                        Tier 3 · Single Central Controller
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {hallAdminData?.name && hallAdminData?.email && (
                      <Button
                        variant="outline"
                        size="xs"
                        onClick={() => openEditModal('HALL_ADMIN', hallAdminData)}
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Edit</span>
                      </Button>
                    )}
                    <Button
                      variant="primary"
                      size="xs"
                      disabled={Boolean(hallAdminData?.name && hallAdminData?.email)}
                      onClick={openAddHallAdminModal}
                      title={
                        hallAdminData?.name && hallAdminData?.email
                          ? 'Only one Hall Admin is allowed.'
                          : 'Create single Hall Admin account'
                      }
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add</span>
                    </Button>
                  </div>
                </div>

                {hallAdminData?.name && hallAdminData?.email ? (
                  <div className="space-y-2.5 text-xs">
                    <div className="p-3 rounded-xl bg-[#F7F9FB] border border-[#E2E8F0]">
                      <span className="text-[10px] uppercase font-bold tracking-wider text-[#64748B] block">
                        Name
                      </span>
                      <span className="text-sm font-bold text-[#0F172A] mt-0.5 block truncate">
                        {hallAdminData.name}
                      </span>
                    </div>
                    <div className="p-3 rounded-xl bg-[#F7F9FB] border border-[#E2E8F0]">
                      <span className="text-[10px] uppercase font-bold tracking-wider text-[#64748B] block">
                        Email
                      </span>
                      <span className="font-mono text-[#0F172A] mt-0.5 block truncate">
                        {hallAdminData.email}
                      </span>
                    </div>
                    <div className="p-3 rounded-xl bg-[#F7F9FB] border border-[#E2E8F0] flex items-center justify-between gap-2">
                      <div>
                        <span className="text-[10px] uppercase font-bold tracking-wider text-[#64748B] block">
                          Phone
                        </span>
                        <span className="font-mono text-[#0F172A] mt-0.5 block tabular-nums">
                          {hallAdminData.phone || 'Not set'}
                        </span>
                      </div>
                      <Badge variant="brand" className="tabular-nums">
                        {venuesList.length} Halls
                      </Badge>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 rounded-xl bg-[#EEF3F8] border border-[#234060]/15 space-y-3">
                    <p className="text-xs font-semibold text-[#234060]">
                      Initial Hall Admin Setup
                    </p>
                    <input
                      type="text"
                      value={inlineInputs['hall_admin']?.name || ''}
                      onChange={(e) => handleInlineChange('hall_admin', 'name', e.target.value)}
                      placeholder="Hall Admin Name"
                      className={inputFieldClass}
                    />
                    <input
                      type="email"
                      value={inlineInputs['hall_admin']?.email || ''}
                      onChange={(e) => handleInlineChange('hall_admin', 'email', e.target.value)}
                      placeholder="Hall Admin Email"
                      className={`${inputFieldClass} font-mono`}
                    />
                    <input
                      type="tel"
                      value={inlineInputs['hall_admin']?.phone || ''}
                      onChange={(e) => handleInlineChange('hall_admin', 'phone', e.target.value)}
                      placeholder="Phone (Optional)"
                      className={inputFieldClass}
                    />
                    <Button
                      variant="primary"
                      onClick={() => handleSaveHallAdmin()}
                      disabled={isSubmitting}
                      className="w-full"
                    >
                      {isSubmitting ? 'Saving...' : 'Save Hall Admin'}
                    </Button>
                  </div>
                )}
              </div>
            </Card>
          </div>
        )}

        {/* 2. TECHNICIANS TABLE */}
        {activeTab === 'TECHNICIANS' && (
          <Card className="p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#EDF2F7]">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-[#0F172A] tracking-tight">
                  Technical Support Roster
                </h2>
                <p className="text-xs text-[#475569] mt-0.5">
                  On-duty technical crew available for Hall Admin auditorium assignments.
                </p>
              </div>
              <Button variant="primary" size="sm" onClick={openAddTechnicianModal} className="w-fit">
                <Plus className="w-3.5 h-3.5" />
                <span>Add Technician</span>
              </Button>
            </div>

            {techniciansList && techniciansList.length > 0 ? (
              <TableContainer>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>Email</TableHead>
                      <TableHead>Phone</TableHead>
                      <TableHead>Designation</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {techniciansList.map((tech) => (
                      <TableRow key={tech.id}>
                        <TableCell className="font-semibold text-[#0F172A] whitespace-nowrap">
                          {tech.technician_name || tech.name}
                        </TableCell>
                        <TableCell className="font-mono text-xs text-[#1E293B] whitespace-nowrap">
                          {tech.technician_email || tech.email}
                        </TableCell>
                        <TableCell className="font-mono text-xs text-[#475569] tabular-nums whitespace-nowrap">
                          {tech.technician_phone || tech.phone || 'Not set'}
                        </TableCell>
                        <TableCell className="text-xs text-[#475569] whitespace-nowrap">
                          {tech.designation ||
                            tech.role_designation ||
                            'Auditorium Controller / Technician'}
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          <Button
                            variant="outline"
                            size="xs"
                            onClick={() => openEditModal('TECHNICIAN', tech)}
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Edit</span>
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            ) : (
              <EmptyState
                icon={Wrench}
                title="No Technical Staff Configured"
                description="Add duty technical staff so Hall Admin can assign them to confirmed events."
                action={
                  <Button variant="primary" size="sm" onClick={openAddTechnicianModal}>
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Technician</span>
                  </Button>
                }
              />
            )}
          </Card>
        )}

        {activeTab === 'MANAGEMENT' && (
          <Card className="p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#EDF2F7]">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-[#0F172A] tracking-tight">Management Accounts</h2>
                <p className="text-xs text-[#475569] mt-0.5">
                  Management can book halls, view every booking and read reports forwarded by the Dean.
                </p>
              </div>
              <Button variant="primary" size="sm" onClick={openAddManagementModal} className="w-fit">
                <Plus className="w-3.5 h-3.5" />
                <span>Add Account</span>
              </Button>
            </div>
            {managementList.length > 0 ? (
              <TableContainer>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>Email</TableHead>
                      <TableHead>Phone</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {managementList.map((m) => (
                      <TableRow key={m.id}>
                        <TableCell className="font-semibold text-[#0F172A] whitespace-nowrap">{m.name}</TableCell>
                        <TableCell className="font-mono text-xs text-[#1E293B] whitespace-nowrap">{m.email}</TableCell>
                        <TableCell className="font-mono text-xs text-[#475569] tabular-nums whitespace-nowrap">{m.phone || 'Not set'}</TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          <Button variant="outline" size="xs" onClick={() => openEditManagementModal(m)}>
                            <Pencil className="w-3 h-3" />
                            <span>Edit</span>
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            ) : (
              <EmptyState
                icon={Users}
                title="No Management accounts yet"
                description="Add an account for each member of the management who should be able to book and view bookings."
                action={
                  <Button variant="primary" size="sm" onClick={openAddManagementModal}>
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Account</span>
                  </Button>
                }
              />
            )}
          </Card>
        )}

        {/* 3. HOD MANAGEMENT TABLE */}
        {activeTab === 'HOD' && (
          <Card className="p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#EDF2F7]">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-[#0F172A] tracking-tight">
                  Departments &amp; HOD Directory
                </h2>
                <p className="text-xs text-[#475569] mt-0.5">
                  Assign and update department HOD accounts authorized to submit booking requests.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full sm:w-auto">
                <div className="relative flex-1 sm:w-64">
                  <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchDept}
                    onChange={(e) => setSearchDept(e.target.value)}
                    placeholder="Search department or email..."
                    className="w-full h-9.5 rounded-xl border border-[#DCE3EC] bg-[#F7F9FB] px-4 pl-9 pr-8 text-xs text-[#0F172A] placeholder:text-[#94A3B8] outline-none focus:border-[#234060] focus:bg-white transition-all"
                  />
                  {searchDept && (
                    <button
                      type="button"
                      onClick={() => setSearchDept('')}
                      aria-label="Clear search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <Button variant="primary" size="sm" onClick={openAddHodModal} className="shrink-0">
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Department</span>
                </Button>
              </div>
            </div>

            <TableContainer>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Department</TableHead>
                    <TableHead>Login Email</TableHead>
                    <TableHead>Phone</TableHead>
                    <TableHead className="text-center">Status</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredDepartments.map((dept) => {
                    const hasHod = Boolean(dept.hod_email)

                    return (
                      <TableRow key={dept.id || dept.code}>
                        <TableCell className="whitespace-nowrap">
                          <div className="flex items-center gap-2.5">
                            <span className="px-2 py-0.5 rounded-md bg-[#EEF3F8] border border-[#234060]/15 font-mono font-bold text-[11px] text-[#234060]">
                              {dept.code}
                            </span>
                            <div>
                              <span className="font-semibold text-[#0F172A] block">
                                Department of {dept.code}
                              </span>
                              <span className="text-[11px] text-[#64748B]">{dept.name}</span>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {hasHod ? (
                            <span className="font-mono text-xs text-[#1E293B]">{dept.hod_email}</span>
                          ) : (
                            <span className="text-[#64748B]">—</span>
                          )}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {hasHod && dept.phone ? (
                            <span className="font-mono text-xs text-[#475569] tabular-nums">
                              {dept.phone}
                            </span>
                          ) : (
                            <span className="text-[#64748B]">—</span>
                          )}
                        </TableCell>
                        <TableCell className="text-center whitespace-nowrap">
                          {hasHod ? (
                            <Badge variant="emerald" dot>
                              Active
                            </Badge>
                          ) : (
                            <Badge variant="neutral" dot>
                              Pending
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          <Button
                            variant="outline"
                            size="xs"
                            onClick={() => openEditModal('HOD', dept)}
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Edit</span>
                          </Button>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </TableContainer>

            <div className="pt-2 text-xs text-[#64748B] tabular-nums">
              Showing {filteredDepartments.length} of {departmentsList.length} departments
            </div>
          </Card>
        )}

        {/* 4. AUDITORIUM MANAGEMENT */}
        {activeTab === 'AUDITORIUM' && (
          <Card className="p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#EDF2F7]">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-[#0F172A] tracking-tight">
                  Auditoriums, Seating Capacity &amp; Photos
                </h2>
                <p className="text-xs text-[#475569] mt-0.5">
                  Configure venues, seating capacities, locations, and venue photographs.
                </p>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <Badge variant="brand" className="tabular-nums">
                  {venuesList.length} Venues
                </Badge>
                <Button variant="primary" size="sm" onClick={openAddAuditoriumModal}>
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Auditorium</span>
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {venuesList.map((aud, idx) => {
                const audId = aud.id || aud.auditorium_id
                const audName = aud.name || aud.auditorium_name
                const fallbackImg = audName.toLowerCase().includes('srl')
                  ? '/srl.jpg'
                  : audName.toLowerCase().includes('civil')
                  ? '/civil.jpg'
                  : '/shanon.jpg'
                const currentImg = aud.image_url || aud.image || fallbackImg
                const selected = selectedAudImages[audId]
                const previewImg = selected?.previewUrl || currentImg
                const isSavingThis = savingAudId === audId
                const hasCustomImg = aud.image_url && aud.image_url !== fallbackImg

                const matchedTech = techniciansList[idx]
                const techDisplay = matchedTech
                  ? `${matchedTech.technician_name || matchedTech.name} (${matchedTech.technician_phone || matchedTech.phone || 'N/A'})`
                  : audName.toLowerCase().includes('srl')
                  ? 'Ganesh (98765 43210)'
                  : audName.toLowerCase().includes('civil')
                  ? 'Kumar (98765 12340)'
                  : 'Praveen (98765 67890)'

                return (
                  <div
                    key={audId}
                    className="rounded-2xl border border-[#E2E8F0] bg-[#F7F9FB] p-4 flex flex-col justify-between transition-colors hover:border-[#234060]/35"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2 mb-3">
                        <div className="min-w-0">
                          <h3 className="text-base font-bold text-[#0F172A] truncate">
                            {audName}
                          </h3>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#475569] mt-1">
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5 text-[#234060]" />
                              {aud.location || 'Main Campus'}
                            </span>
                            <span className="text-[#CBD5E1]">·</span>
                            <span className="inline-flex items-center gap-1 tabular-nums">
                              <Users className="w-3.5 h-3.5 text-[#234060]" />
                              <strong className="text-[#0F172A]">
                                {aud.capacity ||
                                  (audName.toLowerCase().includes('civil')
                                    ? 1200
                                    : audName.toLowerCase().includes('shanon')
                                    ? 800
                                    : 500)}{' '}
                                Seats
                              </strong>
                            </span>
                          </div>
                        </div>

                        <Button
                          variant="outline"
                          size="xs"
                          onClick={() => openEditModal('AUDITORIUM', aud)}
                          title="Edit Name, Location, and Seating Capacity"
                          className="shrink-0"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Edit</span>
                        </Button>
                      </div>

                      <div className="relative h-44 rounded-xl overflow-hidden border border-[#E2E8F0] bg-[#182D44]">
                        <img
                          src={previewImg}
                          alt={`${audName} Image`}
                          className="w-full h-full object-cover"
                          onError={(e) => {
                            e.target.src = fallbackImg
                          }}
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/70 via-transparent to-transparent pointer-events-none" />
                        <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between text-white text-[10px] font-medium">
                          <span className="truncate bg-slate-950/65 px-2 py-0.5 rounded font-mono">
                            {selected?.file
                              ? selected.file.name
                              : aud.image_url
                              ? 'Custom Photo'
                              : 'Default Asset'}
                          </span>
                          {selected?.file && (
                            <span className="bg-[#234060] text-white font-bold px-1.5 py-0.5 rounded text-[9px] uppercase">
                              Preview
                            </span>
                          )}
                        </div>
                      </div>

                      {selected?.error && (
                        <div className="mt-2 text-xs text-red-800 bg-red-50 border border-red-200 p-2.5 rounded-xl flex items-center gap-1.5">
                          <AlertCircle className="w-3.5 h-3.5 text-red-700 shrink-0" />
                          <p>{selected.error}</p>
                        </div>
                      )}

                      <div className="mt-3 text-xs text-[#64748B] flex items-center justify-between gap-2">
                        <span>Crew Lead:</span>
                        <span className="font-semibold text-[#0F172A] truncate">{techDisplay}</span>
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-[#E2E8F0] space-y-2">
                      <div className="flex items-center gap-2">
                        <input
                          id={`aud-image-input-${audId}`}
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/gif"
                          onChange={(e) => {
                            if (e.target.files?.[0]) {
                              handleAudImageSelect(audId, e.target.files[0])
                            }
                          }}
                          className="hidden"
                        />
                        <label
                          htmlFor={`aud-image-input-${audId}`}
                          className="flex-1 h-9 px-3 rounded-xl border border-[#E2E8F0] bg-white hover:bg-[#F1F5F9] text-xs font-semibold text-[#0F172A] text-center cursor-pointer transition-all flex items-center justify-center gap-1.5"
                        >
                          <Camera className="w-3.5 h-3.5 text-[#234060]" />
                          <span>
                            {selected?.file ? 'Change Photo' : 'Replace Photo'}
                          </span>
                        </label>

                        {selected?.file ? (
                          <Button
                            variant="outline"
                            size="xs"
                            onClick={() => handleCancelAudImage(audId)}
                            title="Discard selection"
                          >
                            <X className="w-3.5 h-3.5" />
                          </Button>
                        ) : hasCustomImg ? (
                          <Button
                            variant="destructive-outline"
                            size="xs"
                            onClick={() => handleRemoveAudImage(audId, audName)}
                            title="Reset back to default auditorium photo"
                          >
                            Reset
                          </Button>
                        ) : null}
                      </div>

                      {selected?.file && (
                        <Button
                          variant="primary"
                          size="sm"
                          disabled={isSavingThis}
                          onClick={() => handleSaveAudImage(audId, audName)}
                          className="w-full"
                        >
                          {isSavingThis ? (
                            <span>Uploading...</span>
                          ) : (
                            <>
                              <Save className="w-3.5 h-3.5" />
                              <span>Save Photo</span>
                            </>
                          )}
                        </Button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </Card>
        )}

        {/* 5. SESSION TIMINGS CONFIGURATION */}
        {activeTab === 'TIMINGS' && (
          <Card className="p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#EDF2F7]">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-[#0F172A] tracking-tight">
                  Booking Sessions &amp; Timings
                </h2>
                <p className="text-xs text-[#475569] mt-0.5">
                  Configure Forenoon (FN) and Afternoon (AN) booking windows.
                </p>
              </div>

              <Button variant="outline" size="sm" onClick={handleResetSessions}>
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Defaults</span>
              </Button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* FN Window */}
              <div className="rounded-2xl border border-[#E2E8F0] bg-[#F7F9FB] p-4 sm:p-5 space-y-3">
                <div>
                  <h3 className="text-sm font-bold text-[#0F172A]">Forenoon Session (FN)</h3>
                  <p className="text-xs text-[#64748B] mt-0.5">Morning half-day window</p>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className={labelFieldClass}>Start Time</label>
                    <input
                      type="text"
                      value={sessionTimings.FN?.start || '09:00 AM'}
                      onChange={(e) =>
                        setSessionTimings((prev) => ({
                          ...prev,
                          FN: { ...prev.FN, start: e.target.value },
                        }))
                      }
                      className={`${inputFieldClass} font-mono font-semibold tabular-nums`}
                      placeholder="09:00 AM"
                    />
                  </div>
                  <div>
                    <label className={labelFieldClass}>End Time</label>
                    <input
                      type="text"
                      value={sessionTimings.FN?.end || '01:00 PM'}
                      onChange={(e) =>
                        setSessionTimings((prev) => ({
                          ...prev,
                          FN: { ...prev.FN, end: e.target.value },
                        }))
                      }
                      className={`${inputFieldClass} font-mono font-semibold tabular-nums`}
                      placeholder="01:00 PM"
                    />
                  </div>
                </div>
              </div>

              {/* AN Window */}
              <div className="rounded-2xl border border-[#E2E8F0] bg-[#F7F9FB] p-4 sm:p-5 space-y-3">
                <div>
                  <h3 className="text-sm font-bold text-[#0F172A]">Afternoon Session (AN)</h3>
                  <p className="text-xs text-[#64748B] mt-0.5">Afternoon half-day window</p>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className={labelFieldClass}>Start Time</label>
                    <input
                      type="text"
                      value={sessionTimings.AN?.start || '02:00 PM'}
                      onChange={(e) =>
                        setSessionTimings((prev) => ({
                          ...prev,
                          AN: { ...prev.AN, start: e.target.value },
                        }))
                      }
                      className={`${inputFieldClass} font-mono font-semibold tabular-nums`}
                      placeholder="02:00 PM"
                    />
                  </div>
                  <div>
                    <label className={labelFieldClass}>End Time</label>
                    <input
                      type="text"
                      value={sessionTimings.AN?.end || '05:30 PM'}
                      onChange={(e) =>
                        setSessionTimings((prev) => ({
                          ...prev,
                          AN: { ...prev.AN, end: e.target.value },
                        }))
                      }
                      className={`${inputFieldClass} font-mono font-semibold tabular-nums`}
                      placeholder="05:30 PM"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-[#EDF2F7] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <span className="text-xs text-[#64748B]">
                Session timings apply across booking availability forms.
              </span>
              <Button variant="primary" onClick={handleSaveAllTimings}>
                <Save className="w-4 h-4" />
                <span>Save Session Timings</span>
              </Button>
            </div>
          </Card>
        )}
      </main>

      {/* ADD / EDIT MODAL DIALOG */}
      <DialogModal
        open={Boolean(editingItem)}
        onClose={() => setEditingItem(null)}
        title={editingItem?.title}
        subtitle={editingItem?.subtitle}
        icon={editingItem?.type?.includes('AUDITORIUM') ? Building2 : ShieldCheck}
        maxWidth="max-w-md"
      >
        {editingItem && (
          <div className="space-y-4">
            <Badge variant="brand">
              {editingItem.type === 'ADD_HOD'
                ? 'New Department Account'
                : editingItem.type === 'ADD_DEAN'
                ? 'New Dean Account'
                : editingItem.type === 'ADD_PRINCIPAL'
                ? 'New Principal Account'
                : editingItem.type === 'ADD_HALL_ADMIN'
                ? 'New Hall Admin Account'
                : editingItem.type === 'ADD_TECHNICIAN'
                ? 'New Technician Account'
                : editingItem.type === 'ADD_AUDITORIUM'
                ? 'New Auditorium Venue'
                : editingItem.type === 'TECHNICIAN'
                ? 'Technician Management'
                : `${editingItem.type} Staff Assignment`}
            </Badge>

            {formError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-medium flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                <p>{formError}</p>
              </div>
            )}

            <form onSubmit={handleModalSubmit} className="space-y-3.5">
              {/* 1. ADD_HOD Department Select */}
              {editingItem.type === 'ADD_HOD' && (
                <div>
                  <label className={labelFieldClass}>Department</label>
                  <select
                    value={selectedDeptCode}
                    onChange={(e) => {
                      setSelectedDeptCode(e.target.value)
                      setFormError('')
                    }}
                    className={`${inputFieldClass} font-medium cursor-pointer`}
                    required
                  >
                    <option value="" disabled>
                      Select Department
                    </option>
                    {departmentsList.map((d) => (
                      <option key={d.code} value={d.code}>
                        {d.code} — {d.name} {d.hod_email ? '(HOD already assigned)' : ''}
                      </option>
                    ))}
                  </select>

                  {(() => {
                    const chosen = departmentsList.find((d) => d.code === selectedDeptCode)
                    if (chosen && chosen.hod_email) {
                      return (
                        <div className="mt-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium space-y-0.5">
                          <p className="font-semibold flex items-center gap-1.5">
                            <AlertCircle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                            <span>Department already has an account.</span>
                          </p>
                          <p className="text-[11px] text-amber-800">
                            Department of {chosen.code} ({chosen.hod_email}).
                            Please use <strong>Edit</strong> to update.
                          </p>
                        </div>
                      )
                    }
                    return null
                  })()}
                </div>
              )}

              {/* 2. ADD_HALL_ADMIN Scope */}
              {editingItem.type === 'ADD_HALL_ADMIN' && (
                <div className="p-3 rounded-xl bg-[#F7F9FB] border border-[#E2E8F0]">
                  <span className="text-[10px] uppercase font-bold tracking-wider text-[#64748B] block">
                    Scope of Responsibility
                  </span>
                  <span className="text-xs text-[#0F172A] mt-0.5 block">
                    Central Hall Admin overseeing campus auditoriums ({venuesList.length} venues).
                  </span>
                </div>
              )}

              {/* 3. EDIT HOD Department Display */}
              {editingItem.type === 'HOD' && (
                <div className="p-3 rounded-xl bg-[#F7F9FB] border border-[#E2E8F0]">
                  <span className="text-[10px] uppercase font-bold tracking-wider text-[#64748B] block">
                    Department
                  </span>
                  <span className="text-sm font-bold text-[#0F172A] mt-0.5 block">
                    {editingItem.data.name} ({editingItem.data.code})
                  </span>
                </div>
              )}

              {/* 4. ADD or EDIT AUDITORIUM */}
              {editingItem.type === 'AUDITORIUM' || editingItem.type === 'ADD_AUDITORIUM' ? (
                <>
                  <div>
                    <label className={labelFieldClass}>Auditorium / Hall Name *</label>
                    <input
                      type="text"
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                      placeholder="e.g. Mechanical Seminar Hall"
                      className={inputFieldClass}
                      autoFocus
                      required
                    />
                  </div>

                  <div>
                    <label className={labelFieldClass}>Campus Location / Block</label>
                    <input
                      type="text"
                      value={formLocation}
                      onChange={(e) => setFormLocation(e.target.value)}
                      placeholder="e.g. Academic Block B, Ground Floor"
                      className={inputFieldClass}
                      required
                    />
                  </div>

                  <div>
                    <label className={labelFieldClass}>Seating Capacity (Number of Seats) *</label>
                    <input
                      type="number"
                      min="1"
                      max="10000"
                      value={formCapacity}
                      onChange={(e) => setFormCapacity(parseInt(e.target.value, 10) || '')}
                      placeholder="e.g. 500"
                      className={`${inputFieldClass} font-mono tabular-nums`}
                      required
                    />
                    <p className="text-[11px] text-[#64748B] mt-1 flex items-center gap-1">
                      <Users className="w-3 h-3 text-[#64748B] shrink-0" />
                      <span>Controls official seat count shown during event booking.</span>
                    </p>
                  </div>

                  {editingItem.type === 'ADD_AUDITORIUM' && (
                    <div>
                      <label className={labelFieldClass}>Default Visual Style</label>
                      <select
                        value={formImageUrl}
                        onChange={(e) => setFormImageUrl(e.target.value)}
                        className={`${inputFieldClass} font-medium cursor-pointer`}
                      >
                        <option value="/srl.jpg">SRL Style Photo (/srl.jpg)</option>
                        <option value="/civil.jpg">Civil Mech Style Photo (/civil.jpg)</option>
                        <option value="/shanon.jpg">Shanon Hall Style Photo (/shanon.jpg)</option>
                      </select>
                      <p className="text-[11px] text-[#64748B] mt-1">
                        You can upload a custom photograph anytime after adding.
                      </p>
                    </div>
                  )}
                </>
              ) : (
                <>
                  {editingItem.type !== 'ADD_HOD' && editingItem.type !== 'HOD' && (
                    <div>
                      <label className={labelFieldClass}>
                        {editingItem.type === 'ADD_DEAN' || editingItem.type === 'DEAN'
                          ? 'Dean Name'
                          : editingItem.type === 'ADD_PRINCIPAL' || editingItem.type === 'PRINCIPAL'
                          ? 'Principal Name'
                          : editingItem.type === 'ADD_HALL_ADMIN' ||
                            editingItem.type === 'HALL_ADMIN'
                          ? 'Hall Admin Name'
                          : editingItem.type === 'ADD_TECHNICIAN' ||
                            editingItem.type === 'TECHNICIAN'
                          ? 'Technician Name *'
                          : 'Full Name'}
                      </label>
                      <input
                        type="text"
                        value={formName}
                        onChange={(e) => setFormName(e.target.value)}
                        placeholder={
                          editingItem.type === 'ADD_DEAN' || editingItem.type === 'DEAN'
                            ? 'Enter Dean Name'
                            : editingItem.type === 'ADD_PRINCIPAL' || editingItem.type === 'PRINCIPAL'
                            ? 'Enter Principal Name'
                            : editingItem.type === 'ADD_HALL_ADMIN' ||
                              editingItem.type === 'HALL_ADMIN'
                            ? 'Enter Hall Admin Name'
                            : editingItem.type === 'ADD_TECHNICIAN' ||
                              editingItem.type === 'TECHNICIAN'
                            ? 'Enter Technician Name (e.g. Ganesh Kumar)'
                            : 'Enter full name'
                        }
                        className={inputFieldClass}
                        autoFocus
                        required
                      />
                    </div>
                  )}

                  <div>
                    <label className={labelFieldClass}>
                      {editingItem.type === 'ADD_HOD' || editingItem.type === 'HOD'
                        ? 'Department Email'
                        : editingItem.type === 'ADD_DEAN' || editingItem.type === 'DEAN'
                        ? 'Dean Email'
                        : editingItem.type === 'ADD_PRINCIPAL' || editingItem.type === 'PRINCIPAL'
                        ? 'Principal Email'
                        : editingItem.type === 'ADD_HALL_ADMIN' ||
                          editingItem.type === 'HALL_ADMIN'
                        ? 'Hall Admin Email'
                        : editingItem.type === 'ADD_TECHNICIAN' ||
                          editingItem.type === 'TECHNICIAN'
                        ? 'Technician Email *'
                        : 'Institutional Email'}
                    </label>
                    <input
                      type="email"
                      value={formEmail}
                      onChange={(e) => setFormEmail(e.target.value)}
                      placeholder={
                        editingItem.type === 'ADD_HOD' || editingItem.type === 'HOD'
                          ? 'Enter department email (e.g. it@college.edu)'
                          : editingItem.type === 'ADD_DEAN' || editingItem.type === 'DEAN'
                          ? 'Enter Dean Email (e.g. dean@college.edu)'
                          : editingItem.type === 'ADD_PRINCIPAL' || editingItem.type === 'PRINCIPAL'
                          ? 'Enter Principal Email (e.g. principal@college.edu)'
                          : editingItem.type === 'ADD_HALL_ADMIN' ||
                            editingItem.type === 'HALL_ADMIN'
                          ? 'Enter Hall Admin Email (e.g. admin.hall@college.edu)'
                          : editingItem.type === 'ADD_TECHNICIAN' ||
                            editingItem.type === 'TECHNICIAN'
                          ? 'Enter Technician Email (e.g. ganesh@psnacet.edu.in)'
                          : 'Enter institutional email'
                      }
                      className={`${inputFieldClass} font-mono`}
                      required
                    />
                  </div>

                  <div>
                    <label className={labelFieldClass}>
                      {editingItem.type === 'ADD_TECHNICIAN' || editingItem.type === 'TECHNICIAN'
                        ? 'Technician Phone Number *'
                        : 'Phone Number (Optional)'}
                    </label>
                    <input
                      type="tel"
                      value={formPhone}
                      onChange={(e) => setFormPhone(e.target.value)}
                      placeholder={
                        editingItem.type === 'ADD_TECHNICIAN' || editingItem.type === 'TECHNICIAN'
                          ? 'Enter 10-digit Phone Number (e.g. 9876543210)'
                          : 'Enter Contact Phone Number (e.g. 98421 99887)'
                      }
                      className={inputFieldClass}
                      required={
                        editingItem.type === 'ADD_TECHNICIAN' || editingItem.type === 'TECHNICIAN'
                      }
                    />
                  </div>

                  {(editingItem.type === 'ADD_HOD' ||
                    editingItem.type === 'HOD' ||
                    editingItem.type === 'ADD_DEAN' ||
                    editingItem.type === 'DEAN' ||
                    editingItem.type === 'ADD_PRINCIPAL' ||
                    editingItem.type === 'PRINCIPAL' ||
                    editingItem.type === 'ADD_HALL_ADMIN' ||
                    editingItem.type === 'HALL_ADMIN' ||
                    editingItem.type === 'ADD_TECHNICIAN' ||
                    editingItem.type === 'TECHNICIAN' ||
                    editingItem.type === 'ADD_MANAGEMENT' ||
                    editingItem.type === 'MANAGEMENT') && (
                    <div>
                      <label className={labelFieldClass}>
                        Password {editingItem.type.startsWith('ADD_') ? '*' : '(Optional)'}
                      </label>
                      <input
                        type="password"
                        value={formPassword}
                        onChange={(e) => {
                          setFormPassword(e.target.value)
                          setFormError('')
                        }}
                        placeholder={
                          editingItem.type.startsWith('ADD_')
                            ? 'Enter new password (minimum 8 characters)'
                            : 'Leave blank to keep the current password'
                        }
                        className={`${inputFieldClass} font-mono`}
                        required={editingItem.type.startsWith('ADD_')}
                      />
                      <p className="text-[11px] text-[#64748B] mt-1 flex items-center gap-1">
                        <Lock className="w-3 h-3 text-[#64748B] shrink-0" />
                        <span>
                          {editingItem.type.startsWith('ADD_')
                            ? 'Password will be securely hashed with bcrypt.'
                            : 'Leave blank to keep current password (min 8 chars if changing).'}
                        </span>
                      </p>
                    </div>
                  )}

                  {(editingItem.type === 'ADD_HALL_ADMIN' || editingItem.type === 'HALL_ADMIN') && (
                    <div>
                      <label className={labelFieldClass}>Auditorium Scope</label>
                      <div className="w-full min-h-9.5 rounded-xl border border-[#E2E8F0] bg-[#F7F9FB] px-3 py-2 flex items-center text-xs text-[#475569] font-medium">
                        <span>
                          All Auditoriums ({venuesList.map((v) => v.name || v.auditorium_name).join(', ')})
                        </span>
                      </div>
                    </div>
                  )}
                </>
              )}

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-[#EDF2F7]">
                <Button variant="outline" onClick={() => setEditingItem(null)}>
                  Cancel
                </Button>

                {(() => {
                  const isAddHodDuplicate =
                    editingItem.type === 'ADD_HOD' &&
                    Boolean(departmentsList.find((d) => d.code === selectedDeptCode)?.hod_email)

                  return (
                    <Button
                      type="submit"
                      variant="primary"
                      disabled={isSubmitting || isAddHodDuplicate}
                    >
                      {isSubmitting
                        ? 'Saving...'
                        : editingItem.type === 'ADD_HOD'
                        ? 'Save Department'
                        : editingItem.type === 'ADD_DEAN'
                        ? 'Save Dean'
                        : editingItem.type === 'ADD_PRINCIPAL'
                        ? 'Save Principal'
                        : editingItem.type === 'ADD_HALL_ADMIN'
                        ? 'Save Hall Admin'
                        : editingItem.type === 'ADD_TECHNICIAN'
                        ? 'Save Technician'
                        : editingItem.type === 'ADD_AUDITORIUM'
                        ? 'Add Auditorium'
                        : editingItem.type === 'TECHNICIAN'
                        ? 'Save Technician Details'
                        : editingItem.type === 'AUDITORIUM'
                        ? 'Save Auditorium Details'
                        : 'Save Changes'}
                    </Button>
                  )
                })()}
              </div>
            </form>
          </div>
        )}
      </DialogModal>
    </div>
  )
}
