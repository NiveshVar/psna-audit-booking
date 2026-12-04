import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useBooking } from '../context/BookingContext'
import { Lock, User } from 'lucide-react'
import AuthSplitShell, {
  AuthAlert,
  AuthPasswordField,
  AuthSubmitButton,
  AuthTextField,
} from './AuthSplitShell'
import ForgotPasswordModal from './ForgotPasswordModal'

export const SUPER_HEAD_STORAGE_KEY = 'auditoria_super_head_session'

export default function SuperHeadLoginPage() {
  const navigate = useNavigate()
  const { loginWithCredentials } = useBooking()

  const [usernameOrEmail, setUsernameOrEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [forgotOpen, setForgotOpen] = useState(false)

  const handleLogin = async (e) => {
    e.preventDefault()
    setErrorMessage('')

    const cleanInput = usernameOrEmail.trim().toLowerCase()
    const cleanPass = password.trim()

    if (!cleanInput) {
      setErrorMessage('Please enter your Super Head email address.')
      return
    }

    if (!cleanPass) {
      setErrorMessage('Please enter your password.')
      return
    }

    setIsLoading(true)

    try {
      const user = await loginWithCredentials(cleanInput, cleanPass, 'SUPER_HEAD')
      if (user) {
        navigate('/super-head', { replace: true })
      }
    } catch (err) {
      setErrorMessage(err.message || 'Invalid credentials for Super Head login.')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <AuthSplitShell
      badge="Root Governance"
      title="Super Head Sign In"
      description="Highest-level institutional master control and system governance"
      leftRoleLabel="Institutional Governance"
      leftHeading="Master Administration Portal"
      leftDescription="Full administrative sovereignty over auditorium inventory, faculty rosters, session period timings, and system logs."
      highlights={[
        'Full administrative authority over auditoriums & technician roster',
        'Direct synchronization with PostgreSQL institutional records',
        'Custom academic slot and session period timing governance',
      ]}
    >
      {errorMessage && <AuthAlert variant="error">{errorMessage}</AuthAlert>}

      <form onSubmit={handleLogin} className="space-y-4 text-left">
        <AuthTextField
          label="SUPER HEAD USERNAME OR EMAIL"
          icon={User}
          value={usernameOrEmail}
          onChange={(e) => setUsernameOrEmail(e.target.value)}
          placeholder="e.g. superhead123@gmail.com"
        />

        <AuthPasswordField
          label="SECURITY PASSWORD"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          showPassword={showPassword}
          onToggleShow={() => setShowPassword(!showPassword)}
          placeholder="Enter governance credentials"
          icon={Lock}
        />

        <AuthSubmitButton
          isLoading={isLoading}
          loadingText="Verifying Master Authority..."
          label="Authenticate Super Head"
        />

        <div className="text-center pt-1">
          <button
            type="button"
            onClick={() => setForgotOpen(true)}
            className="text-xs font-semibold text-[#234060] hover:underline"
          >
            Forgot password? Reset via email OTP
          </button>
        </div>

        <div className="mt-4 pt-4 border-t border-[#E2E8F0] text-center text-xs">
          <Link
            to="/login"
            className="font-semibold text-[#475569] hover:text-[#234060] transition-colors"
          >
            ← Return to Standard Campus Portal Login
          </Link>
        </div>
      </form>

      <ForgotPasswordModal
        open={forgotOpen}
        onClose={() => setForgotOpen(false)}
        defaultEmail={usernameOrEmail.includes('@') ? usernameOrEmail : ''}
      />
    </AuthSplitShell>
  )
}
