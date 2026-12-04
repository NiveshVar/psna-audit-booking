import { useState } from 'react'
import { useBooking } from '../context/BookingContext'
import { useNavigate } from 'react-router-dom'
import { Mail, Lock } from 'lucide-react'
import AuthSplitShell, {
  AuthAlert,
  AuthPasswordField,
  AuthPortalFooterLinks,
  AuthSubmitButton,
  AuthTextField,
} from './AuthSplitShell'
import ForgotPasswordModal from './ForgotPasswordModal'

export default function DeanLoginPage() {
  const navigate = useNavigate()
  const { loginWithCredentials } = useBooking()

  const [emailOrUser, setEmailOrUser] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [forgotOpen, setForgotOpen] = useState(false)

  const handleDeanLogin = async (e) => {
    e.preventDefault()
    setErrorMessage('')

    const cleanInput = emailOrUser.trim().toLowerCase()
    const cleanPass = password.trim()

    if (!cleanInput) {
      setErrorMessage('Please enter your Dean email or username.')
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

  return (
    <AuthSplitShell
      badge="Dean Portal"
      title="Dean Administration"
      description="Academic clearance and venue sanction recommendation portal"
      leftRoleLabel="Academic Affairs Office"
      leftHeading="Dean Review & Sanction Portal"
      leftDescription="Review departmental booking requests, verify curriculum calendars, and provide administrative clearance for campus venues."
      highlights={[
        'Real-time queue of pending departmental booking requests',
        'Direct sanction recommendations forwarded to Hall Admin',
        'Event history and semester auditorium utilization analytics',
      ]}
    >
      {errorMessage && <AuthAlert variant="error">{errorMessage}</AuthAlert>}

      <form onSubmit={handleDeanLogin} className="space-y-4 text-left">
        <AuthTextField
          label="DEAN EMAIL OR USERNAME"
          icon={Mail}
          value={emailOrUser}
          onChange={(e) => setEmailOrUser(e.target.value)}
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
          loadingText="Signing in..."
          label="Login to Dean Portal"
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
