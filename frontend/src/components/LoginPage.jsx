import { useState } from 'react'
import { useNavigate, useLocation, Link } from 'react-router-dom'
import { CalendarDays } from 'lucide-react'
import { useBooking } from '../context/BookingContext'
import { getHomeRouteForRole } from '../utils/roleRoutes'
import AuthSplitShell, {
  AuthAlert,
  AuthPasswordField,
  AuthSubmitButton,
  AuthTextField,
} from './AuthSplitShell'
import ForgotPasswordModal from './ForgotPasswordModal'

const PORTALS = [
  { key: 'DEPARTMENT', label: 'Department' },
  { key: 'MANAGEMENT', label: 'Management' },
]

// Old role-specific addresses (/dean-login, /principal-login, /hall-admin-login…) open the Management tab
function getInitialPortal(pathname) {
  return /dean|principal|hall/i.test(pathname) ? 'MANAGEMENT' : 'DEPARTMENT'
}

export default function LoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const { loginWithCredentials, logout } = useBooking()

  const [portal, setPortal] = useState(() => getInitialPortal(location.pathname))
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [forgotOpen, setForgotOpen] = useState(false)

  const switchPortal = (key) => {
    if (key === portal) return
    setPortal(key)
    setErrorMessage('')
    setPassword('')
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setErrorMessage('')

    const cleanEmail = email.trim().toLowerCase()
    if (!cleanEmail) {
      setErrorMessage('Enter your email address.')
      return
    }
    if (!password) {
      setErrorMessage('Enter your password.')
      return
    }

    setIsLoading(true)
    try {
      if (portal === 'DEPARTMENT') {
        const user = await loginWithCredentials(cleanEmail, password, 'HOD')
        if (user) navigate('/home', { replace: true })
        return
      }

      // Management sign-in: the account itself decides the role (Principal, Dean, Hall Admin…)
      const user = await loginWithCredentials(cleanEmail, password)
      if (!user) return
      if (String(user.role).toUpperCase() === 'HOD') {
        logout()
        setErrorMessage('This is a department account. Sign in under Department.')
        return
      }
      navigate(getHomeRouteForRole(user.role), { replace: true })
    } catch (err) {
      if (err?.status === 401 || err?.status === 400) {
        setErrorMessage('Incorrect email or password.')
      } else if (err?.status === 429) {
        setErrorMessage('Too many attempts. Please wait a few minutes and try again.')
      } else {
        setErrorMessage('Unable to sign in right now. Check your connection and try again.')
      }
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <AuthSplitShell title="Sign in" description="Auditorium Booking System">
      <div
        role="tablist"
        aria-label="Account type"
        className="grid grid-cols-2 p-1 mb-6 rounded-lg bg-[#F1F5F9] border border-[#E2E8F0]"
      >
        {PORTALS.map(({ key, label }) => {
          const active = portal === key
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => switchPortal(key)}
              className={`h-9 rounded-md text-sm font-medium transition-colors ${
                active
                  ? 'bg-white text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                  : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              {label}
            </button>
          )
        })}
      </div>

      {errorMessage && <AuthAlert variant="error">{errorMessage}</AuthAlert>}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <AuthTextField
          id="login-email"
          label="Email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="username"
          autoFocus
        />

        <AuthPasswordField
          id="login-password"
          label="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          showPassword={showPassword}
          onToggleShow={() => setShowPassword((v) => !v)}
          rightLabel={
            <button
              type="button"
              onClick={() => setForgotOpen(true)}
              className="text-[13px] font-medium text-[#234060] hover:underline"
            >
              Forgot password?
            </button>
          }
        />

        <div className="pt-2">
          <AuthSubmitButton isLoading={isLoading} />
        </div>
      </form>

      <div className="my-5 flex items-center gap-3 text-xs text-[#94A3B8]">
        <span className="h-px flex-1 bg-[#E2E8F0]" />
        <span>or</span>
        <span className="h-px flex-1 bg-[#E2E8F0]" />
      </div>
      <Link
        to="/availability"
        className="w-full h-11 rounded-lg border border-[#CBD5E1] bg-white text-sm font-semibold text-[#0F172A] hover:bg-[#F7F9FB] transition-colors flex items-center justify-center gap-2"
      >
        <CalendarDays className="w-4 h-4 text-[#234060]" />
        <span>Check hall availability</span>
      </Link>

      <ForgotPasswordModal
        open={forgotOpen}
        onClose={() => setForgotOpen(false)}
        defaultEmail={email.includes('@') ? email.trim() : ''}
      />
    </AuthSplitShell>
  )
}
