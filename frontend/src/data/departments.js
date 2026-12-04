/**
 * Central Department and HOD Directory
 *
 * Contains the single source of truth for all 12 college departments.
 * Synchronizes with PostgreSQL backend database.
 */

export const DEFAULT_DEPARTMENTS = [
  {
    id: 'cse',
    code: 'CSE',
    name: 'Computer Science & Engineering',
    hod: '',
    email: '',
    office: 'Academic Block B, Room 204',
    phone: '',
  },
  {
    id: 'ece',
    code: 'ECE',
    name: 'Electronics & Communication',
    hod: '',
    email: '',
    office: 'Academic Block A, Room 108',
    phone: '',
  },
  {
    id: 'mech',
    code: 'MECH',
    name: 'Mechanical Engineering',
    hod: '',
    email: '',
    office: 'Mechanical Block, Room 101',
    phone: '',
  },
  {
    id: 'it',
    code: 'IT',
    name: 'Information Technology',
    hod: '',
    email: '',
    office: 'IT Block, Room 302',
    phone: '',
  },
  {
    id: 'eee',
    code: 'EEE',
    name: 'Electrical Engineering',
    hod: '',
    email: '',
    office: 'Electrical Block, Room 205',
    phone: '',
  },
  {
    id: 'civil',
    code: 'CIVIL',
    name: 'Civil Engineering',
    hod: '',
    email: '',
    office: 'Civil Block, Room 104',
    phone: '',
  },
  {
    id: 'aids',
    code: 'AI&DS',
    name: 'Artificial Intelligence & Data Science',
    hod: '',
    email: '',
    office: 'Tech Innovation Block, Room 401',
    phone: '',
  },
  {
    id: 'csbs',
    code: 'CSBS',
    name: 'Computer Science & Business Systems',
    hod: '',
    email: '',
    office: 'Tech Innovation Block, Room 402',
    phone: '',
  },
  {
    id: 'bme',
    code: 'BME',
    name: 'Biomedical Engineering',
    hod: '',
    email: '',
    office: 'Bio Wing, Room 105',
    phone: '',
  },
  {
    id: 'chem',
    code: 'CHEM',
    name: 'Chemical Engineering',
    hod: '',
    email: '',
    office: 'Chemical Sciences Block, Room 201',
    phone: '',
  },
  {
    id: 'bt',
    code: 'BT',
    name: 'Biotechnology',
    hod: '',
    email: '',
    office: 'Bio Wing, Room 202',
    phone: '',
  },
  {
    id: 'sh',
    code: 'S&H',
    name: 'Science & Humanities',
    hod: '',
    email: '',
    office: 'Basic Sciences Block, Room 101',
    phone: '',
  },
]

const STORAGE_KEY = 'auditoria_staff_departments'

function loadStoredDepartments() {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      if (saved) {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed) && parsed.length > 0) {
          return DEFAULT_DEPARTMENTS.map((def) => {
            const match = parsed.find(
              (p) =>
                p.id === def.id ||
                p.code?.toLowerCase() === def.code?.toLowerCase() ||
                p.name?.toLowerCase() === def.name?.toLowerCase()
            )
            return match ? { ...def, ...match } : def
          })
        }
      }
    } catch (e) {
      console.warn('[departments] Failed to load saved departments:', e)
    }
  }
  return DEFAULT_DEPARTMENTS.map((d) => ({ ...d }))
}

// In-memory array that serves as the single source of truth
export const DEPARTMENTS = loadStoredDepartments()

/**
 * Get all departments (returns fresh array)
 */
export function getDepartments() {
  return [...DEPARTMENTS]
}

/**
 * Synchronize departments from PostgreSQL database records
 * @param {Array} dbDepts - Rows from database departments table
 */
export function syncDepartmentsFromDb(dbDepts) {
  if (!Array.isArray(dbDepts) || dbDepts.length === 0) return [...DEPARTMENTS]

  const synced = DEFAULT_DEPARTMENTS.map((def) => {
    const match = dbDepts.find(
      (db) =>
        db.code?.toLowerCase() === def.code?.toLowerCase() ||
        db.name?.toLowerCase() === def.name?.toLowerCase() ||
        String(db.id) === String(def.id)
    )
    if (match) {
      const deptHodLabel = formatDepartmentLabel(match.code || match.name || def.code || def.name)
      return {
        ...def,
        dbId: match.id,
        hod: match.hod_email ? deptHodLabel : '',
        email: match.hod_email || '',
        phone: match.phone || def.phone || '',
        office: match.office || def.office || '',
      }
    }
    return def
  })

  DEPARTMENTS.splice(0, DEPARTMENTS.length, ...synced)

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(DEPARTMENTS))
    } catch (e) {
      console.warn('[departments] Failed to cache departments:', e)
    }
  }

  return [...DEPARTMENTS]
}

/**
 * Update HOD name and email for a specific department
 * @param {string} deptIdOrName
 * @param {Object} updates { hod, email }
 * @returns {Object|null} updated department
 */
export function updateDepartmentHod(deptIdOrName, { hod, email, phone, office }) {
  if (!deptIdOrName) return null
  const cleanId = String(deptIdOrName).trim().toLowerCase()
  const index = DEPARTMENTS.findIndex(
    (d) =>
      d.id?.toLowerCase() === cleanId ||
      d.code?.toLowerCase() === cleanId ||
      d.name?.toLowerCase() === cleanId ||
      String(d.dbId) === cleanId
  )

  if (index !== -1) {
    if (hod !== undefined && hod !== null) DEPARTMENTS[index].hod = hod.trim()
    if (email !== undefined && email !== null) DEPARTMENTS[index].email = email.trim()
    if (phone !== undefined && phone !== null) DEPARTMENTS[index].phone = phone.trim()
    if (office !== undefined && office !== null) DEPARTMENTS[index].office = office.trim()

    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(DEPARTMENTS))
        window.dispatchEvent(new CustomEvent('auditoria_staff_updated', { detail: { type: 'departments' } }))
      } catch (e) {
        console.warn('[departments] Failed to save departments:', e)
      }
    }
    return { ...DEPARTMENTS[index] }
  }
  return null
}

/**
 * Reset all departments back to defaults
 */
export function resetDepartmentsToDefault() {
  const fresh = DEFAULT_DEPARTMENTS.map((d) => ({ ...d }))
  DEPARTMENTS.splice(0, DEPARTMENTS.length, ...fresh)
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      localStorage.removeItem(STORAGE_KEY)
      window.dispatchEvent(new CustomEvent('auditoria_staff_updated', { detail: { type: 'departments' } }))
    } catch (e) {
      console.warn('[departments] Failed to reset departments:', e)
    }
  }
  return [...DEPARTMENTS]
}

/**
 * Format standardized department-based HOD label (e.g., "Department of IT", "Department of CSE").
 * @param {string} departmentNameOrCode
 * @returns {string}
 */
export function formatDepartmentLabel(departmentNameOrCode) {
  if (!departmentNameOrCode) return 'Department HOD'
  const raw = String(departmentNameOrCode).trim()
  if (!raw) return 'Department HOD'
  const stripped = raw.replace(/^department\s+of\s+/i, '').trim()
  const cleanName = stripped.toLowerCase()
  const matched = DEPARTMENTS.find(
    (d) =>
      d.name.toLowerCase() === cleanName ||
      d.code.toLowerCase() === cleanName ||
      d.id.toLowerCase() === cleanName
  )
  const shortCode = matched?.code || stripped
  return `Department of ${shortCode}`
}

/**
 * Get the standardized department label for an HOD department (no personal HOD names).
 * @param {string} departmentName
 * @returns {string}
 */
export function getHodForDepartment(departmentName) {
  return formatDepartmentLabel(departmentName)
}

/**
 * Get department object by department name or code.
 * @param {string} departmentName
 * @returns {Object|undefined}
 */
export function getDepartmentByName(departmentName) {
  if (!departmentName) return DEPARTMENTS[0]
  const cleanName = departmentName.trim().toLowerCase()
  return (
    DEPARTMENTS.find(
      (d) =>
        d.name.toLowerCase() === cleanName ||
        d.code.toLowerCase() === cleanName ||
        d.id.toLowerCase() === cleanName
    ) || DEPARTMENTS[0]
  )
}

/**
 * Get department object by HOD email.
 * @param {string} email
 * @returns {Object|undefined}
 */
export function getDepartmentByEmail(email) {
  if (!email) return undefined
  const cleanEmail = email.trim().toLowerCase()
  return DEPARTMENTS.find((d) => d.email?.toLowerCase() === cleanEmail)
}
