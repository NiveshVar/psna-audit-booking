import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useBooking } from '../context/BookingContext'
import { Mail, Lock } from 'lucide-react'
import AuthSplitShell, {
  AuthAlert,
  AuthPasswordField,
  AuthPortalFooterLinks,
  AuthSubmitButton,
  AuthTextField,
} from './AuthSplitShell'
import ForgotPasswordModal from './ForgotPasswordModal'

export default function HallAdminLoginPage() {
  const navigate = useNavigate()
  const { loginWithCredentials } = useBooking()

  const [emailOrUser, setEmailOrUser] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [forgotOpen, setForgotOpen] = useState(false)

  const handleAdminLogin = async (e) => {
    e.preventDefault()
    setErrorMessage('')

    const cleanInput = emailOrUser.trim().toLowerCase()
    const cleanPass = password.trim()

    if (!cleanInput) {
      setErrorMessage('Please enter your Hall Admin email or username.')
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

  return (
    <AuthSplitShell
      badge="Operations Portal"
      title="Auditorium Operations"
      description="Estate management, acoustics, and technician duty allocation"
      leftRoleLabel="Estate & Hall Admin"
      leftHeading="Technical Operations & Clearance"
      leftDescription="Inspect technical readiness, assign sound and electrical technicians, and issue final auditorium booking confirmations."
      highlights={[
        'Technical staff and electrical technician duty allocation',
        'Final reservation clearance and booking certificate issuance',
        'Equipment maintenance tracking and venue readiness logs',
      ]}
    >
      {errorMessage && <AuthAlert variant="error">{errorMessage}</AuthAlert>}

      <form onSubmit={handleAdminLogin} className="space-y-4 text-left">
        <AuthTextField
          label="HALL ADMIN EMAIL OR USERNAME"
          icon={Mail}
          value={emailOrUser}
          onChange={(e) => setEmailOrUser(e.target.value)}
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
          loadingText="Signing in..."
          label="Login to Operations Portal"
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

        <AuthPortalFooterLinks />
      </form>

      <ForgotPasswordModal
        open={forgotOpen}
        onClose={() => setForgotOpen(false)}
        defaultEmail={emailOrUser.includes('@') ? emailOrUser : ''}
      />
    </AuthSplitShell>
  )
}
