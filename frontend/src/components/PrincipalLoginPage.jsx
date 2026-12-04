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

export default function PrincipalLoginPage() {
  const navigate = useNavigate()
  const { loginWithCredentials } = useBooking()

  const [emailOrUser, setEmailOrUser] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [forgotOpen, setForgotOpen] = useState(false)

  const handlePrincipalLogin = async (e) => {
    e.preventDefault()
    setErrorMessage('')

    const cleanInput = emailOrUser.trim().toLowerCase()
    const cleanPass = password.trim()

    if (!cleanInput) {
      setErrorMessage('Please enter your Principal email or administrative username.')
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

  return (
    <AuthSplitShell
      badge="Principal Portal"
      title="Principal Executive Portal"
      description="Institutional clearance and executive venue sanctioning"
      leftRoleLabel="Office of the Principal"
      leftHeading="Executive Governance & Clearances"
      leftDescription="Grant executive approvals for institutional events, guest conferences, and campus auditorium reservations."
      highlights={[
        'Highest-tier administrative clearance for campus auditorium bookings',
        'Direct oversight on departmental events and guest VIP presentations',
        'Consolidated executive dashboard with real-time analytics',
      ]}
    >
      {errorMessage && <AuthAlert variant="error">{errorMessage}</AuthAlert>}

      <form onSubmit={handlePrincipalLogin} className="space-y-4 text-left">
        <AuthTextField
          label="PRINCIPAL EMAIL OR USERNAME"
          icon={Mail}
          value={emailOrUser}
          onChange={(e) => setEmailOrUser(e.target.value)}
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
          loadingText="Signing in..."
          label="Login to Principal Portal"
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
