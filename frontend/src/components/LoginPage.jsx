import { useState } from 'react'
import { useNavigate, useLocation, Link } from 'react-router-dom'
import { useBooking } from '../context/BookingContext'
import { DEPARTMENTS, getDepartmentByName } from '../data/departments'
import { User, GraduationCap, Building2, SlidersHorizontal, ShieldCheck, Mail, Lock } from 'lucide-react'
import AuthSplitShell, {
  AUTH_INPUT_CLASS,
  AUTH_LABEL_CLASS,
  AuthAlert,
  AuthPasswordField,
  AuthSubmitButton,
  AuthTextField,
} from './AuthSplitShell'
import ForgotPasswordModal from './ForgotPasswordModal'

export default function LoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const { loginWithCredentials } = useBooking()

  // Determine initial tab from path if applicable
  const getInitialPortal = () => {
    if (location.pathname.includes('principal')) return 'PRINCIPAL'
    if (location.pathname.includes('dean')) return 'DEAN'
    if (location.pathname.includes('hall')) return 'HALL_ADMIN'
    return 'HOD'
  }

  const [activePortal, setActivePortal] = useState(getInitialPortal) // 'HOD' | 'DEAN' | 'PRINCIPAL' | 'HALL_ADMIN'

  // Input states
  const [hodEmail, setHodEmail] = useState('')
  const [hodDepartment, setHodDepartment] = useState(DEPARTMENTS[0].name)
  const [deanEmail, setDeanEmail] = useState('')
  const [principalEmail, setPrincipalEmail] = useState('')
  const [hallAdminEmail, setHallAdminEmail] = useState('')

  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [forgotOpen, setForgotOpen] = useState(false)

  const handlePortalSwitch = (role) => {
    setActivePortal(role)
    setErrorMessage('')
    setPassword('')
  }

  // 1. Handle HOD Login
  const handleHodSubmit = async (e) => {
    e.preventDefault()
    setErrorMessage('')

    const cleanEmail = hodEmail.trim().toLowerCase()
    const cleanPass = password.trim()

    if (!cleanEmail) {
      setErrorMessage('Please enter your HOD institutional email or faculty username.')
      return
    }

    if (!cleanPass) {
      setErrorMessage('Please enter your password.')
      return
    }

    setIsLoading(true)
    try {
      const user = await loginWithCredentials(cleanEmail, cleanPass, 'HOD')
      if (user) {
        navigate('/home', { replace: true })
      }
    } catch (err) {
      setErrorMessage(err.message || 'Invalid credentials for HOD login.')
    } finally {
      setIsLoading(false)
    }
  }

  // 2. Handle Dean Login
  const handleDeanSubmit = async (e) => {
    e.preventDefault()
    setErrorMessage('')

    const cleanInput = deanEmail.trim().toLowerCase()
    const cleanPass = password.trim()

    if (!cleanInput) {
      setErrorMessage('Please enter your Dean email or administrative username.')
      return
    }

    if (!cleanPass) {
      setErrorMessage('Please enter your password.')
      return
    }

    setIsLoading(true)
    try {
      const user = await loginWithCredentials(cleanInput, cleanPass, 'DEAN')
      if (user) {
        navigate('/dean-dashboard', { replace: true })
      }
    } catch (err) {
      setErrorMessage(err.message || 'Invalid credentials for Dean login.')
    } finally {
      setIsLoading(false)
    }
  }

  // 3. Handle Principal Login
  const handlePrincipalSubmit = async (e) => {
    e.preventDefault()
    setErrorMessage('')

    const cleanInput = principalEmail.trim().toLowerCase()
    const cleanPass = password.trim()

    if (!cleanInput) {
      setErrorMessage('Please enter your Principal email or username.')
      return
    }

    if (!cleanPass) {
      setErrorMessage('Please enter your password.')
      return
    }

    setIsLoading(true)
    try {
      const user = await loginWithCredentials(cleanInput, cleanPass, 'PRINCIPAL')
      if (user) {
        navigate('/profile', { replace: true })
      }
    } catch (err) {
      setErrorMessage(err.message || 'Invalid credentials for Principal login.')
    } finally {
      setIsLoading(false)
    }
  }

  // 4. Handle Hall Admin Login
  const handleHallAdminSubmit = async (e) => {
    e.preventDefault()
    setErrorMessage('')

    const cleanInput = hallAdminEmail.trim().toLowerCase()
    const cleanPass = password.trim()

    if (!cleanInput) {
      setErrorMessage('Please enter your Hall Admin email or estate username.')
      return
    }

    if (!cleanPass) {
      setErrorMessage('Please enter your password.')
      return
    }

    setIsLoading(true)
    try {
      const user = await loginWithCredentials(cleanInput, cleanPass, 'ADMIN')
      if (user) {
        navigate('/profile', { replace: true })
      }
    } catch (err) {
      setErrorMessage(err.message || 'Invalid credentials for Hall Admin login.')
    } finally {
      setIsLoading(false)
    }
  }

  const getRoleConfig = () => {
    switch (activePortal) {
      case 'DEAN':
        return {
          badge: 'Dean Portal',
          title: 'Dean Administration',
          desc: 'Academic clearances & venue sanction recommendations',
          leftRole: 'Academic Governance',
          leftHeading: 'Dean Review & Sanction Portal',
        }
      case 'PRINCIPAL':
        return {
          badge: 'Principal Portal',
          title: 'Executive Sanctions',
          desc: 'Institutional authority & clearance portal',
          leftRole: 'Executive Office',
          leftHeading: 'Executive Governance & Clearances',
        }
      case 'HALL_ADMIN':
        return {
          badge: 'Hall Operations',
          title: 'Auditorium Head Login',
          desc: 'Acoustics, technical staff allocation & final booking confirmation',
          leftRole: 'Estate & Operations',
          leftHeading: 'Technical Operations & Clearance',
        }
      case 'HOD':
      default:
        return {
          badge: 'Faculty Portal',
          title: 'HOD Sign In',
          desc: 'Department venue reservations & request management',
          leftRole: 'Department Faculty',
          leftHeading: 'Institutional Venue Reservations & Clearances',
        }
    }
  }

  const roleConfig = getRoleConfig()

  return (
    <AuthSplitShell
      badge={roleConfig.badge}
      title={roleConfig.title}
      description={roleConfig.desc}
      leftRoleLabel={roleConfig.leftRole}
      leftHeading={roleConfig.leftHeading}
    >
      {/* Role Switcher Segmented Control */}
      <div className="mb-5 p-1 rounded-xl bg-[#F1F5F9] border border-[#E2E8F0] grid grid-cols-2 sm:grid-cols-4 gap-1">
        {[
          { key: 'HOD', label: 'HOD', Icon: User },
          { key: 'DEAN', label: 'Dean', Icon: GraduationCap },
          { key: 'PRINCIPAL', label: 'Principal', Icon: Building2 },
          { key: 'HALL_ADMIN', label: 'Hall Admin', Icon: SlidersHorizontal },
        ].map(({ key, label, Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => handlePortalSwitch(key)}
            className={`h-9 px-2 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 ${
              activePortal === key
                ? 'bg-[#234060] text-white shadow-xs'
                : 'text-[#475569] hover:text-[#0F172A] hover:bg-white'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {errorMessage && <AuthAlert variant="error">{errorMessage}</AuthAlert>}

      {/* 1. HOD FORM */}
      {activePortal === 'HOD' && (
        <form onSubmit={handleHodSubmit} className="text-left space-y-4 wm-enter">
          <div>
            <label className={AUTH_LABEL_CLASS}>DEPARTMENT</label>
            <select
              value={hodDepartment}
              onChange={(e) => {
                setHodDepartment(e.target.value)
                const dept = getDepartmentByName(e.target.value)
                if (dept) setHodEmail(dept.email)
              }}
              className={AUTH_INPUT_CLASS}
            >
              {DEPARTMENTS.map((dept) => (
                <option key={dept.name} value={dept.name}>
                  {dept.name} ({dept.code})
                </option>
              ))}
            </select>
          </div>

          <AuthTextField
            label="HOD EMAIL OR USERNAME"
            icon={Mail}
            value={hodEmail}
            onChange={(e) => setHodEmail(e.target.value)}
            placeholder="e.g. hod.cse@college.edu"
          />

          <AuthPasswordField
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            showPassword={showPassword}
            onToggleShow={() => setShowPassword(!showPassword)}
            icon={Lock}
          />

          <AuthSubmitButton
            isLoading={isLoading}
            loadingText="Logging in as HOD..."
            label="Login as HOD"
          />
        </form>
      )}

      {/* 2. DEAN FORM */}
      {activePortal === 'DEAN' && (
        <form onSubmit={handleDeanSubmit} className="text-left space-y-4 wm-enter">
          <AuthTextField
            label="DEAN EMAIL OR USERNAME"
            icon={Mail}
            value={deanEmail}
            onChange={(e) => setDeanEmail(e.target.value)}
            placeholder="e.g. dean.academics@college.edu"
          />

          <AuthPasswordField
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            showPassword={showPassword}
            onToggleShow={() => setShowPassword(!showPassword)}
            icon={Lock}
          />

          <AuthSubmitButton
            isLoading={isLoading}
            loadingText="Logging in as Dean..."
            label="Login as Dean"
          />
        </form>
      )}

      {/* 3. PRINCIPAL FORM */}
      {activePortal === 'PRINCIPAL' && (
        <form onSubmit={handlePrincipalSubmit} className="text-left space-y-4 wm-enter">
          <AuthTextField
            label="PRINCIPAL EMAIL OR USERNAME"
            icon={Mail}
            value={principalEmail}
            onChange={(e) => setPrincipalEmail(e.target.value)}
            placeholder="e.g. principal@college.edu"
          />

          <AuthPasswordField
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            showPassword={showPassword}
            onToggleShow={() => setShowPassword(!showPassword)}
            icon={Lock}
          />

          <AuthSubmitButton
            isLoading={isLoading}
            loadingText="Logging in as Principal..."
            label="Login to Principal Portal"
          />
        </form>
      )}

      {/* 4. HALL ADMIN FORM */}
      {activePortal === 'HALL_ADMIN' && (
        <form onSubmit={handleHallAdminSubmit} className="text-left space-y-4 wm-enter">
          <AuthTextField
            label="HALL ADMIN EMAIL OR USERNAME"
            icon={Mail}
            value={hallAdminEmail}
            onChange={(e) => setHallAdminEmail(e.target.value)}
            placeholder="e.g. auditorium.head@college.edu"
          />

          <AuthPasswordField
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            showPassword={showPassword}
            onToggleShow={() => setShowPassword(!showPassword)}
            icon={Lock}
          />

          <AuthSubmitButton
            isLoading={isLoading}
            loadingText="Logging in as Hall Admin..."
            label="Login as Hall Admin"
          />
        </form>
      )}

      <div className="text-center mt-4">
        <button
          type="button"
          onClick={() => setForgotOpen(true)}
          className="text-xs font-semibold text-[#234060] hover:underline"
        >
          Forgot password? Reset via email OTP
        </button>
      </div>

      {/* Super Head Link */}
      <div className="mt-5 pt-4 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/super-head-login"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#234060] hover:text-[#182D44] hover:underline transition-colors py-1 px-2.5 rounded-lg hover:bg-[#EEF3F8]"
        >
          <ShieldCheck className="w-4 h-4" />
          <span>Super Head Governance Login →</span>
        </Link>
        <span className="text-[11px] font-medium text-[#475569] hidden sm:inline">Protected System</span>
      </div>

      <ForgotPasswordModal
        open={forgotOpen}
        onClose={() => setForgotOpen(false)}
        defaultEmail={(() => {
          const activeInput =
            activePortal === 'DEAN'
              ? deanEmail
              : activePortal === 'PRINCIPAL'
              ? principalEmail
              : activePortal === 'HALL_ADMIN'
              ? hallAdminEmail
              : hodEmail
          return activeInput.includes('@') ? activeInput : ''
        })()}
      />
    </AuthSplitShell>
  )
}
