// Helper to generate date string (YYYY-MM-DD) offset by N days from today
export function getOffsetDateString(dayOffset = 0) {
  const date = new Date()
  date.setDate(date.getDate() + dayOffset)
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

// 1. DEFAULT PROFILE DEFINITIONS (Non-sensitive display defaults; authentication always runs via Backend PostgreSQL)
export const DEFAULT_DEAN = {
  id: 'user_dean',
  name: '',
  role: 'DEAN',
  roleTitle: 'Dean (Academic Affairs)',
  department: 'Academic Administration',
  email: '',
  username: 'dean',
  phone: '',
  avatarLetter: 'D',
  designation: 'Dean - Academic Affairs',
  employeeId: 'EMP-ADM-002',
  office: 'Main Administrative Block, Room 102',
}

export const DEFAULT_PRINCIPAL = {
  id: 'user_principal',
  name: '',
  role: 'PRINCIPAL',
  roleTitle: 'Principal & Executive Head',
  department: 'Institutional Leadership',
  email: '',
  username: 'principal',
  phone: '',
  avatarLetter: 'P',
  designation: 'Principal',
  employeeId: 'EMP-DIR-001',
  office: 'Executive Wing, Ground Floor',
}

export const DEFAULT_HALL_ADMIN = {
  id: 'user_auditorium_head',
  name: '',
  email: '',
  phone: '',
  role: 'AUDITORIUM HEAD',
  roleTitle: 'Auditorium Head & Hall Admin',
  designation: 'Estate Officer & Hall In-Charge',
  department: 'Campus Infrastructure & Events',
  employeeId: 'EMP-EST-005',
  office: 'Central Auditorium Control Office',
}

export const DEFAULT_HALL_ADMINS = {
  'single': DEFAULT_HALL_ADMIN,
}

const STORAGE_KEYS = {
  DEAN: 'auditoria_staff_dean',
  PRINCIPAL: 'auditoria_staff_principal',
  HALL_ADMIN: 'auditoria_staff_hall_admin',
  HALL_ADMINS: 'auditoria_staff_hall_admins',
}

function loadStoredDean() {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.DEAN)
      if (saved) return { ...DEFAULT_DEAN, ...JSON.parse(saved) }
    } catch (e) {
      console.warn('[mockData] Failed to load dean:', e)
    }
  }
  return { ...DEFAULT_DEAN }
}

function loadStoredPrincipal() {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.PRINCIPAL)
      if (saved) return { ...DEFAULT_PRINCIPAL, ...JSON.parse(saved) }
    } catch (e) {
      console.warn('[mockData] Failed to load principal:', e)
    }
  }
  return { ...DEFAULT_PRINCIPAL }
}

function loadStoredHallAdmin() {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.HALL_ADMIN)
      if (saved) return { ...DEFAULT_HALL_ADMIN, ...JSON.parse(saved) }
    } catch (e) {
      console.warn('[mockData] Failed to load hall admin:', e)
    }
  }
  return { ...DEFAULT_HALL_ADMIN }
}

const currentDean = loadStoredDean()
const currentPrincipal = loadStoredPrincipal()
const currentHallAdmin = loadStoredHallAdmin()

/**
 * Synchronize Dean, Principal, and Hall Admin from PostgreSQL records
 */
export function syncStaffFromDb({ dean, principal, hall_admin, hall_admins }) {
  if (dean) {
    Object.assign(DUMMY_USERS.dean, {
      id: `user_dean_${dean.id || 'db'}`,
      dbId: dean.id,
      name: dean.name || '',
      email: dean.email || '',
      phone: dean.phone || DUMMY_USERS.dean.phone,
      avatarLetter: dean.name ? dean.name.replace(/^Dr\.\s*|Prof\.\s*/i, '').charAt(0) : 'D',
    })
    if (typeof window !== 'undefined' && window.localStorage) {
      localStorage.setItem(STORAGE_KEYS.DEAN, JSON.stringify(DUMMY_USERS.dean))
    }
  }

  if (principal) {
    Object.assign(DUMMY_USERS.principal, {
      id: `user_principal_${principal.id || 'db'}`,
      dbId: principal.id,
      name: principal.name || '',
      email: principal.email || '',
      phone: principal.phone || DUMMY_USERS.principal.phone,
      avatarLetter: principal.name ? principal.name.replace(/^Dr\.\s*|Prof\.\s*/i, '').charAt(0) : 'P',
    })
    if (typeof window !== 'undefined' && window.localStorage) {
      localStorage.setItem(STORAGE_KEYS.PRINCIPAL, JSON.stringify(DUMMY_USERS.principal))
    }
  }

  const singleAdmin = hall_admin || (Array.isArray(hall_admins) && hall_admins.length > 0 ? hall_admins[0] : null)
  if (singleAdmin) {
    const adminName = singleAdmin.name || singleAdmin.admin_name || ''
    const adminEmail = singleAdmin.email || singleAdmin.admin_email || ''
    const adminPhone = singleAdmin.phone || singleAdmin.phone_number || DUMMY_USERS.auditorium_head.phone

    Object.assign(DUMMY_USERS.auditorium_head, {
      id: `user_admin_${singleAdmin.id || 'db'}`,
      dbId: singleAdmin.id,
      name: adminName,
      email: adminEmail,
      phone: adminPhone,
      avatarLetter: adminName ? adminName.replace(/^Dr\.\s*|Prof\.\s*|Mr\.\s*/i, '').charAt(0) : 'A',
    })

    if (typeof window !== 'undefined' && window.localStorage) {
      localStorage.setItem(STORAGE_KEYS.HALL_ADMIN, JSON.stringify(DUMMY_USERS.auditorium_head))
    }
  }
}

// 1. DUMMY USER PROFILES ACROSS ALL 4 ROLES
export const DUMMY_USERS = {
  hod_cse: {
    id: 'user_hod_cse',
    name: '',
    role: 'HOD',
    roleTitle: 'Head of the Department',
    department: 'Computer Science & Engineering',
    email: '',
    phone: '',
    avatarLetter: 'H',
    designation: 'Professor & HOD',
    employeeId: 'EMP-CSE-001',
    office: 'Academic Block B, Room 204',
  },
  hod_ece: {
    id: 'user_hod_ece',
    name: '',
    role: 'HOD',
    roleTitle: 'Head of the Department',
    department: 'Electronics & Communication',
    email: '',
    phone: '',
    avatarLetter: 'H',
    designation: 'Professor & HOD',
    employeeId: 'EMP-ECE-002',
    office: 'Academic Block A, Room 108',
  },
  dean: currentDean,
  principal: currentPrincipal,
  auditorium_head: {
    id: 'user_auditorium_head',
    name: currentHallAdmin?.name || '',
    role: 'AUDITORIUM HEAD',
    roleTitle: 'Auditorium Head & Hall Admin',
    department: 'Campus Infrastructure & Events',
    email: currentHallAdmin?.email || '',
    phone: currentHallAdmin?.phone || '',
    avatarLetter: currentHallAdmin?.name ? currentHallAdmin.name.charAt(0) : 'A',
    designation: 'Estate Officer & Hall In-Charge',
    employeeId: 'EMP-EST-005',
    office: 'Central Auditorium Control Office',
  },
  srl_technician: {
    id: 'user_ctrl_srl',
    name: 'Ganesh',
    role: 'CONTROLLER',
    roleTitle: 'Auditorium Controller & Technician (SRL)',
    department: 'Campus Infrastructure (SRL Auditorium)',
    auditoriumId: 'srl-auditorium',
    auditoriumName: 'SRL Auditorium',
    email: 'ganesh.technician@college.edu',
    phone: '98765 43210',
    avatarLetter: 'G',
    designation: 'SRL Hall Controller',
    employeeId: 'EMP-TECH-001',
    office: 'SRL Auditorium Control Room',
  },
  civilmech_technician: {
    id: 'user_ctrl_civilmech',
    name: 'Kumar',
    role: 'CONTROLLER',
    roleTitle: 'Auditorium Controller & Technician (Civil Mech)',
    department: 'Campus Infrastructure (Civil Mech Auditorium)',
    auditoriumId: 'civil-mech-auditorium',
    auditoriumName: 'Civil Mech Auditorium',
    email: 'kumar.technician@college.edu',
    phone: '98765 12340',
    avatarLetter: 'K',
    designation: 'Civil Mech Hall Controller',
    employeeId: 'EMP-TECH-002',
    office: 'Civil Mech Auditorium Control Room',
  },
  shanon_technician: {
    id: 'user_ctrl_shanon',
    name: 'Praveen',
    role: 'CONTROLLER',
    roleTitle: 'Auditorium Controller & Technician (Shanon Hall)',
    department: 'Campus Infrastructure (Shanon Hall)',
    auditoriumId: 'shanon-hall',
    auditoriumName: 'Shanon Hall',
    email: 'praveen.technician@college.edu',
    phone: '98765 67890',
    avatarLetter: 'P',
    designation: 'Shanon Hall Controller',
    employeeId: 'EMP-TECH-003',
    office: 'Shanon Hall Control Room',
  },
}

// Getters and Updaters for Dean
export function getDeanProfile() {
  return { ...DUMMY_USERS.dean }
}

export function updateDeanProfile({ name, email }) {
  if (name !== undefined && name !== null) DUMMY_USERS.dean.name = name.trim()
  if (email !== undefined && email !== null) DUMMY_USERS.dean.email = email.trim()
  if (DUMMY_USERS.dean.name) {
    DUMMY_USERS.dean.avatarLetter = DUMMY_USERS.dean.name.replace(/^Dr\.\s*|Prof\.\s*|Mr\.\s*|Mrs\.\s*|Ms\.\s*/i, '').charAt(0) || 'D'
  }
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      localStorage.setItem(STORAGE_KEYS.DEAN, JSON.stringify(DUMMY_USERS.dean))
      window.dispatchEvent(new CustomEvent('auditoria_staff_updated', { detail: { type: 'dean' } }))
    } catch (e) {
      console.warn('[mockData] Failed to save dean:', e)
    }
  }
  return { ...DUMMY_USERS.dean }
}

// Getters and Updaters for Principal
export function getPrincipalProfile() {
  return { ...DUMMY_USERS.principal }
}

export function updatePrincipalProfile({ name, email }) {
  if (name !== undefined && name !== null) DUMMY_USERS.principal.name = name.trim()
  if (email !== undefined && email !== null) DUMMY_USERS.principal.email = email.trim()
  if (DUMMY_USERS.principal.name) {
    DUMMY_USERS.principal.avatarLetter = DUMMY_USERS.principal.name.replace(/^Dr\.\s*|Prof\.\s*|Mr\.\s*|Mrs\.\s*|Ms\.\s*/i, '').charAt(0) || 'P'
  }
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      localStorage.setItem(STORAGE_KEYS.PRINCIPAL, JSON.stringify(DUMMY_USERS.principal))
      window.dispatchEvent(new CustomEvent('auditoria_staff_updated', { detail: { type: 'principal' } }))
    } catch (e) {
      console.warn('[mockData] Failed to save principal:', e)
    }
  }
  return { ...DUMMY_USERS.principal }
}

// Getters and Updaters for Single Hall Admin
export function getHallAdmins() {
  return [DUMMY_USERS.auditorium_head]
}

export function getHallAdminProfile() {
  return { ...DUMMY_USERS.auditorium_head }
}

export function updateHallAdminProfile(auditoriumIdOrData, maybeData) {
  const data = typeof auditoriumIdOrData === 'object' && auditoriumIdOrData !== null ? auditoriumIdOrData : (maybeData || {})
  const name = data.name !== undefined ? data.name : (data.admin_name !== undefined ? data.admin_name : undefined)
  const email = data.email !== undefined ? data.email : (data.admin_email !== undefined ? data.admin_email : undefined)

  if (name !== undefined && name !== null) DUMMY_USERS.auditorium_head.name = name.trim()
  if (email !== undefined && email !== null) DUMMY_USERS.auditorium_head.email = email.trim()
  if (DUMMY_USERS.auditorium_head.name) {
    DUMMY_USERS.auditorium_head.avatarLetter = DUMMY_USERS.auditorium_head.name.replace(/^Dr\.\s*|Prof\.\s*|Mr\.\s*/i, '').charAt(0) || 'A'
  }

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      localStorage.setItem(STORAGE_KEYS.HALL_ADMIN, JSON.stringify(DUMMY_USERS.auditorium_head))
      window.dispatchEvent(new CustomEvent('auditoria_staff_updated', { detail: { type: 'hall_admin' } }))
    } catch (e) {
      console.warn('[mockData] Failed to save hall admin:', e)
    }
  }
  return { ...DUMMY_USERS.auditorium_head }
}

// Reset all role staff profiles to institutional defaults
export function resetStaffProfilesToDefault() {
  Object.assign(DUMMY_USERS.dean, DEFAULT_DEAN)
  Object.assign(DUMMY_USERS.principal, DEFAULT_PRINCIPAL)
  Object.assign(DUMMY_USERS.auditorium_head, DEFAULT_HALL_ADMIN)

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      localStorage.removeItem(STORAGE_KEYS.DEAN)
      localStorage.removeItem(STORAGE_KEYS.PRINCIPAL)
      localStorage.removeItem(STORAGE_KEYS.HALL_ADMIN)
      localStorage.removeItem(STORAGE_KEYS.HALL_ADMINS)
      window.dispatchEvent(new CustomEvent('auditoria_staff_updated', { detail: { type: 'all' } }))
    } catch (e) {
      console.warn('[mockData] Failed to reset staff profiles:', e)
    }
  }
}


// 2. STATUS DEFINITIONS
export const REQUEST_STATUS = {
  PENDING_DEAN: 'PENDING_DEAN',
  PENDING_PRINCIPAL: 'PENDING_PRINCIPAL',
  APPROVED: 'APPROVED',           // Approved by Principal
  CONFIRMED: 'CONFIRMED',         // Confirmed by Hall Admin
  APPROVED_BOOKED: 'CONFIRMED',   // Compatibility alias
  REJECTED: 'REJECTED',
  COMPLETED: 'COMPLETED',
}

// 3. INITIAL EVENT REQUESTS (Clean State)
export const INITIAL_REQUESTS = []




