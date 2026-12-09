import { Eye, EyeOff, AlertCircle, Info, Loader2 } from 'lucide-react'

// Shared building blocks for the sign-in screens: a quiet, centred card in the style of
// mainstream account sign-in pages (one heading, plain labels, one primary action).

export const AUTH_INPUT_CLASS =
  'w-full h-11 rounded-lg border border-[#CBD5E1] bg-white px-3.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] outline-none focus:border-[#234060] focus:ring-2 focus:ring-[#234060]/15 transition-colors'

export const AUTH_LABEL_CLASS = 'block text-[13px] font-medium text-[#334155] mb-1.5'

export function AuthAlert({ variant = 'error', children }) {
  const isError = variant === 'error'
  const Icon = isError ? AlertCircle : Info
  return (
    <div
      role={isError ? 'alert' : 'status'}
      className={`mb-4 px-3 py-2.5 rounded-lg text-[13px] text-left flex items-start gap-2 ${
        isError
          ? 'bg-red-50 border border-red-200 text-red-800'
          : 'bg-[#EEF3F8] border border-[#234060]/15 text-[#1E3A5F]'
      }`}
    >
      <Icon className={`w-4 h-4 shrink-0 mt-px ${isError ? 'text-red-600' : 'text-[#234060]'}`} />
      <p className="leading-snug">{children}</p>
    </div>
  )
}

function toLabelCase(label) {
  // Older callers pass labels in capitals ("EMAIL ADDRESS"); show them in sentence case
  const text = String(label || '')
  if (text && text === text.toUpperCase()) {
    return text.charAt(0) + text.slice(1).toLowerCase()
  }
  return text
}

export function AuthTextField({
  label,
  type = 'text',
  value,
  onChange,
  autoComplete = 'username',
  readOnly = false,
  disabled = false,
  autoFocus = false,
  id,
}) {
  const inputId = id || `auth-${String(label || 'field').toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
  return (
    <div>
      <label htmlFor={inputId} className={AUTH_LABEL_CLASS}>
        {toLabelCase(label)}
      </label>
      <input
        id={inputId}
        type={type}
        value={value}
        onChange={onChange}
        autoComplete={autoComplete}
        readOnly={readOnly}
        disabled={disabled}
        autoFocus={autoFocus}
        className={
          disabled
            ? 'w-full h-11 rounded-lg border border-[#E2E8F0] bg-[#F1F5F9] px-3.5 text-sm text-[#475569] cursor-not-allowed outline-none'
            : AUTH_INPUT_CLASS
        }
      />
    </div>
  )
}

export function AuthPasswordField({
  label = 'Password',
  value,
  onChange,
  showPassword,
  onToggleShow,
  autoComplete = 'current-password',
  id,
  rightLabel,
}) {
  const inputId = id || `auth-${String(label).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
  return (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <label htmlFor={inputId} className="block text-[13px] font-medium text-[#334155]">
          {toLabelCase(label)}
        </label>
        {rightLabel}
      </div>
      <div className="relative">
        <input
          id={inputId}
          type={showPassword ? 'text' : 'password'}
          value={value}
          onChange={onChange}
          autoComplete={autoComplete}
          className={`${AUTH_INPUT_CLASS} pr-11`}
        />
        <button
          type="button"
          onClick={onToggleShow}
          aria-label={showPassword ? 'Hide password' : 'Show password'}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-md flex items-center justify-center text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9]"
        >
          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>
    </div>
  )
}

export function AuthSubmitButton({ isLoading, loadingText = 'Signing in…', label = 'Sign in' }) {
  return (
    <button
      type="submit"
      disabled={isLoading}
      className="w-full h-11 rounded-lg text-white text-sm font-semibold bg-[#234060] hover:bg-[#182D44] transition-colors flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-wait"
    >
      {isLoading && <Loader2 className="w-4 h-4 animate-spin" />}
      <span>{isLoading ? loadingText : label}</span>
    </button>
  )
}

export default function AuthSplitShell({ title = 'Sign in', description, children, footer }) {
  return (
    <div className="relative min-h-screen w-full flex flex-col bg-[#182D44]">
      {/* Campus photo, heavily blurred and tinted so it sets the scene without competing with the form */}
      <div
        aria-hidden="true"
        className="fixed inset-0 bg-cover bg-center scale-110 blur-[6px]"
        style={{ backgroundImage: "url('/college-campus.jpg')" }}
      />
      <div
        aria-hidden="true"
        className="fixed inset-0"
        style={{ background: 'linear-gradient(160deg, rgba(15, 30, 48, 0.78) 0%, rgba(24, 45, 68, 0.70) 50%, rgba(15, 30, 48, 0.82) 100%)' }}
      />

      <main className="relative z-10 flex-1 flex items-center justify-center px-4 py-10 sm:py-14">
        <div className="w-full max-w-[420px]">
          <div className="bg-white rounded-2xl shadow-[0_24px_60px_-20px_rgba(0,0,0,0.55)] px-6 py-8 sm:px-10 sm:py-10">
            <div className="flex flex-col items-center text-center mb-7">
              <img src="/psna-logo.png" alt="PSNA College" className="w-14 h-14 object-contain" />
              <p className="mt-3 text-[13px] font-medium text-[#475569]">
                PSNA College of Engineering and Technology
              </p>
              <h1 className="mt-5 text-2xl font-semibold tracking-tight text-[#0F172A]">{title}</h1>
              {description && <p className="mt-1.5 text-sm text-[#475569]">{description}</p>}
            </div>
            {children}
          </div>
          {footer && <div className="mt-5 text-center">{footer}</div>}
        </div>
      </main>
      <footer className="relative z-10 pb-6 text-center text-xs text-white/70">
        © {new Date().getFullYear()} PSNA College of Engineering and Technology
      </footer>
    </div>
  )
}
