import { CheckCircle2, Eye, EyeOff, AlertCircle, Info, ArrowRight, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'

export const AUTH_INPUT_CLASS =
  'w-full h-11 rounded-xl border border-[#CBD5E1] bg-white px-3.5 text-[13px] sm:text-sm text-[#0F172A] placeholder:text-[#94A3B8] outline-none focus:border-[#234060] focus:ring-2 focus:ring-[#234060]/15 transition-all'

export const AUTH_LABEL_CLASS =
  'block text-[11px] font-bold uppercase tracking-wider text-[#475569] mb-1.5'

export function AuthAlert({ variant = 'error', children }) {
  if (variant === 'error') {
    return (
      <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs text-left flex items-start gap-2.5 wm-enter">
        <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
        <p className="font-medium leading-relaxed">{children}</p>
      </div>
    )
  }

  return (
    <div className="mb-4 p-3 rounded-xl bg-[#EEF3F8] border border-[#234060]/20 text-[#1E3A5F] text-xs text-left flex items-start gap-2.5 wm-enter">
      <Info className="w-4 h-4 text-[#234060] shrink-0 mt-0.5" />
      <p className="font-medium leading-relaxed">{children}</p>
    </div>
  )
}

export function AuthTextField({
  label,
  icon: Icon,
  type = 'text',
  value,
  onChange,
  placeholder,
  autoComplete = 'username',
  readOnly = false,
  disabled = false,
}) {
  return (
    <div>
      <label className={AUTH_LABEL_CLASS}>{label}</label>
      <div className="relative">
        <input
          type={type}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          autoComplete={autoComplete}
          readOnly={readOnly}
          disabled={disabled}
          className={
            disabled
              ? 'w-full h-11 rounded-xl border border-[#E2E8F0] bg-[#F1F5F9] px-3.5 text-[13px] sm:text-sm font-semibold text-[#475569] cursor-not-allowed select-none outline-none'
              : `${AUTH_INPUT_CLASS} ${Icon ? 'pr-10' : ''}`
          }
        />
        {Icon && (
          <span className="absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none">
            <Icon className="w-4 h-4 text-[#94A3B8]" />
          </span>
        )}
      </div>
    </div>
  )
}

export function AuthPasswordField({
  label = 'PASSWORD',
  value,
  onChange,
  showPassword,
  onToggleShow,
  placeholder = 'Enter password',
  icon: LockIcon,
}) {
  return (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <label className="block text-[11px] font-bold uppercase tracking-wider text-[#475569]">
          {label}
        </label>
        <button
          type="button"
          onClick={onToggleShow}
          className="text-[11px] font-semibold text-[#234060] hover:underline flex items-center gap-1"
        >
          {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          <span>{showPassword ? 'Hide' : 'Show'}</span>
        </button>
      </div>
      <div className="relative">
        <input
          type={showPassword ? 'text' : 'password'}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          autoComplete="current-password"
          className={`${AUTH_INPUT_CLASS} pr-10 font-mono`}
        />
        {LockIcon && (
          <span className="absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none">
            <LockIcon className="w-4 h-4 text-[#94A3B8]" />
          </span>
        )}
      </div>
    </div>
  )
}

export function AuthSubmitButton({ isLoading, loadingText, label }) {
  return (
    <button
      type="submit"
      disabled={isLoading}
      className="w-full h-11 mt-1 rounded-xl text-white text-[13px] sm:text-sm font-semibold tracking-tight bg-[#234060] hover:bg-[#182D44] shadow-sm active:scale-[0.99] transition-all flex items-center justify-center gap-2 disabled:opacity-70"
    >
      {isLoading ? (
        <span>{loadingText}</span>
      ) : (
        <>
          <span>{label}</span>
          <ArrowRight className="w-4 h-4" />
        </>
      )}
    </button>
  )
}

export function AuthPortalFooterLinks() {
  return (
    <div className="mt-6 pt-4 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 text-xs">
      <Link
        to="/login"
        className="font-semibold text-[#475569] hover:text-[#234060] transition-colors"
      >
        ← Switch to Main Portal
      </Link>
      <Link
        to="/super-head-login"
        className="font-semibold text-[#234060] hover:underline inline-flex items-center gap-1"
      >
        <ShieldCheck className="w-3.5 h-3.5" />
        <span>Super Head</span>
      </Link>
    </div>
  )
}

export default function AuthSplitShell({
  badge = 'Institutional Portal',
  title = 'Sign In',
  description = 'Access your administrative dashboard with your college credentials',
  leftRoleLabel = 'Venue Management System',
  leftHeading = 'Auditorium Booking System',
  leftDescription = 'Centralized venue reservations, technical clearance, and multi-tier administrative governance for PSNA College.',
  bgImage = '/college-campus.jpg',
  highlights = [
    'Conflict-free automated scheduling and slot detection',
    'Multi-tier administrative sanctions (HOD → Principal → Dean → Hall Admin)',
    'Real-time technician allocation and facility coordination',
  ],
  children,
}) {
  return (
    <div className="min-h-screen w-full relative flex items-center justify-center p-3 sm:p-6 lg:p-10 overflow-x-hidden bg-[#F1F5F9]">
      {/* Subtle Full-Page Architectural Campus Frame */}
      <div
        className="fixed inset-0 bg-cover bg-center bg-no-repeat pointer-events-none"
        style={{
          backgroundImage: `url('${bgImage}')`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
        aria-hidden="true"
      />
      <div
        className="fixed inset-0 pointer-events-none backdrop-blur-[3px]"
        style={{
          background:
            'linear-gradient(135deg, rgba(15, 23, 42, 0.56) 0%, rgba(30, 58, 95, 0.44) 100%)',
        }}
        aria-hidden="true"
      />

      {/* Centered Split Editorial Auth Card */}
      <div className="wm-scale-in w-full max-w-5xl rounded-2xl sm:rounded-3xl bg-white shadow-[0_24px_64px_-16px_rgba(15,23,42,0.45)] border border-white/60 overflow-hidden grid grid-cols-1 lg:grid-cols-12 lg:min-h-[560px] relative z-10 my-2 sm:my-6">
        {/* Left Panel: Mild Deep Slate-Navy with Architectural Campus Depth (below form on mobile) */}
        <div
          className="order-2 lg:order-1 lg:col-span-5 text-white p-6 sm:p-8 lg:p-10 flex flex-col justify-between relative overflow-hidden bg-cover bg-center"
          style={{
            backgroundImage: `url('${bgImage}')`,
          }}
        >
          {/* Smooth Slate-Navy Tint Overlay so campus geometry subtly anchors the panel */}
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'linear-gradient(160deg, rgba(24, 45, 68, 0.94) 0%, rgba(35, 64, 96, 0.91) 55%, rgba(24, 45, 68, 0.96) 100%)',
            }}
            aria-hidden="true"
          />

          {/* Top Institutional Identity */}
          <div className="relative z-10">
            <div className="hidden lg:flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-white p-1.5 shadow-md border border-white/30 flex items-center justify-center shrink-0">
                <img
                  src="/psna-logo.png"
                  alt="PSNA College Logo"
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="min-w-0">
                <span className="font-bold text-base sm:text-[17px] tracking-tight text-white block leading-snug">
                  PSNA College Of Engineering and Technology
                </span>
                <span className="text-xs font-semibold text-sky-200 tracking-wide block mt-0.5">
                  Auditorium Booking System
                </span>
              </div>
            </div>

            <div className="lg:mt-5 inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[10px] font-bold text-slate-100 tracking-wider uppercase">
              <span className="w-1.5 h-1.5 rounded-full bg-sky-300" />
              <span>{leftRoleLabel}</span>
            </div>
          </div>

          {/* Middle Value Proposition */}
          <div className="relative z-10 my-5 lg:my-8 space-y-3.5">
            <h2 className="text-xl sm:text-2xl lg:text-[26px] font-bold tracking-tight text-white leading-tight">
              {leftHeading}
            </h2>
            <p className="text-xs sm:text-sm text-slate-200/90 leading-relaxed">
              {leftDescription}
            </p>

            <div className="pt-1.5 space-y-2">
              {highlights.map((item, idx) => (
                <div
                  key={idx}
                  className="flex items-start gap-2.5 text-xs text-slate-100 rounded-xl bg-white/[0.07] border border-white/[0.1] px-3.5 py-2.5"
                >
                  <CheckCircle2 className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" />
                  <span className="leading-snug">{item}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Bottom Campus Footer */}
          <div className="relative z-10 pt-4 border-t border-white/15 flex items-center justify-between text-[11px] text-slate-300">
            <span>Autonomous Institution · Estd 1984</span>
            <span className="hidden sm:inline font-medium text-slate-200">Dindigul Campus</span>
          </div>
        </div>

        {/* Right Panel: Crisp Porcelain White Auth Form (first on mobile) */}
        <div className="order-1 lg:order-2 lg:col-span-7 bg-white p-5 sm:p-9 lg:p-11 flex flex-col justify-center relative">
          <div className="w-full max-w-md mx-auto wm-enter">
            {/* Compact Mobile Brand Bar */}
            <div className="lg:hidden flex items-center gap-3 pb-4 mb-4 border-b border-[#E2E8F0]">
              <div className="w-10 h-10 rounded-xl bg-[#F8FAFC] p-1 border border-[#E2E8F0] flex items-center justify-center shrink-0">
                <img
                  src="/psna-logo.png"
                  alt="PSNA College Logo"
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#0F172A] truncate">
                  PSNA College Of Engineering and Technology
                </p>
                <p className="text-[11px] font-semibold text-[#234060] truncate">
                  Auditorium Booking System
                </p>
              </div>
            </div>

            <div className="mb-5 pb-4 border-b border-[#F1F5F9]">
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-[#EEF3F8] text-[#234060] border border-[#234060]/15 mb-2">
                {badge}
              </span>
              <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold text-[#0F172A] tracking-tight">
                {title}
              </h1>
              <p className="mt-1 text-xs sm:text-sm text-[#475569] leading-relaxed">
                {description}
              </p>
            </div>

            {children}
          </div>
        </div>
      </div>
    </div>
  )
}
