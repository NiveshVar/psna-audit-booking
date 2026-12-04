import React, { useState } from 'react'
import { Menu, X, LogOut, ShieldCheck } from 'lucide-react'
import { cn } from '../../lib/utils'

/**
 * Shared Institutional Navigation Header (Slate-Navy palette)
 * Engineered to prevent overlap between brand, center navigation, and account controls across all breakpoints.
 */
export function PortalHeader({
  brandTitle = 'PSNA Auditorium',
  brandSubtitle = '',
  onBrandClick,
  portalBadge,
  navItems = [],
  userName,
  userRole,
  userAvatarLetter,
  onSignOut,
  rightActions,
  showLogoImage = true,
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  return (
    <header className="sticky top-0 z-40 w-full bg-white/95 backdrop-blur-md border-b border-[#E2E8F0] shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="h-16 flex items-center justify-between gap-3 xl:gap-4">
          {/* Left: Institutional Brand */}
          <div className="flex items-center min-w-0 shrink-0">
            <button
              type="button"
              onClick={onBrandClick}
              className="flex items-center gap-2.5 text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#234060]/25 rounded-xl p-1 -ml-1"
            >
              {showLogoImage ? (
                <div className="w-9 h-9 rounded-xl bg-white border border-[#E2E8F0] p-0.5 flex items-center justify-center shrink-0 group-hover:border-[#234060]/35 transition-colors overflow-hidden">
                  <img
                    src="/psna-logo.png"
                    alt="PSNA Logo"
                    className="w-full h-full object-contain"
                  />
                </div>
              ) : (
                <div className="w-9 h-9 rounded-xl bg-[#234060] text-white flex items-center justify-center font-bold text-sm shrink-0 shadow-xs">
                  P
                </div>
              )}

              <div className="min-w-0 hidden sm:block">
                <div className="flex items-center gap-2">
                  <span className="text-[14px] xl:text-[15px] font-bold text-[#0F172A] tracking-tight whitespace-nowrap">
                    {brandTitle}
                  </span>
                  {portalBadge && (
                    <span className="hidden xl:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#EEF3F8] text-[#234060] border border-[#234060]/15 whitespace-nowrap shrink-0">
                      <ShieldCheck className="w-3 h-3 shrink-0" />
                      <span>{portalBadge}</span>
                    </span>
                  )}
                </div>
                {brandSubtitle && (
                  <p className="text-[11px] font-medium text-[#475569] truncate hidden 2xl:block max-w-[240px]">
                    {brandSubtitle}
                  </p>
                )}
              </div>
            </button>
          </div>

          {/* Center: Desktop Navigation Pills */}
          {navItems.length > 0 && (
            <nav
              aria-label="Primary navigation"
              className="hidden lg:flex items-center gap-1 p-1 rounded-xl bg-[#F7F9FB] border border-[#E2E8F0] min-w-0 overflow-x-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
            >
              {navItems.map((item) => {
                const Icon = item.icon
                const active = Boolean(item.active)
                const content = (
                  <>
                    {Icon && (
                      <Icon
                        className={cn(
                          'w-3.5 h-3.5 shrink-0',
                          active ? 'text-white' : 'text-[#475569]'
                        )}
                      />
                    )}
                    <span>{item.label}</span>
                    {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                      <span
                        className={cn(
                          'inline-flex items-center justify-center min-w-[18px] h-[18px] px-1.5 rounded-full text-[10px] font-bold tabular-nums',
                          active
                            ? 'bg-white/20 text-white'
                            : 'bg-[#234060] text-white'
                        )}
                      >
                        {item.badgeCount}
                      </span>
                    )}
                  </>
                )

                const baseClasses = cn(
                  'inline-flex items-center gap-1.5 px-2.5 xl:px-3 py-1.5 rounded-lg text-xs xl:text-[13px] font-semibold transition-all duration-150 whitespace-nowrap shrink-0',
                  active
                    ? 'bg-[#234060] text-white shadow-xs'
                    : 'text-[#475569] hover:text-[#0F172A] hover:bg-white'
                )

                if (item.render) {
                  return (
                    <React.Fragment key={item.key}>
                      {item.render({ className: baseClasses, children: content, active })}
                    </React.Fragment>
                  )
                }

                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={item.onClick}
                    className={baseClasses}
                  >
                    {content}
                  </button>
                )
              })}
            </nav>
          )}

          {/* Right: Custom Actions + User Chip + Sign Out + Mobile Menu Button */}
          <div className="flex items-center gap-2 shrink-0">
            {rightActions}

            {(userName || userRole) && (
              <div className="hidden md:flex items-center gap-2 pl-1 pr-2.5 py-1 rounded-full bg-[#F7F9FB] border border-[#E2E8F0] max-w-[190px] xl:max-w-[220px]">
                <div className="w-7 h-7 rounded-full bg-[#234060] text-white text-xs font-bold flex items-center justify-center shrink-0">
                  {userAvatarLetter || (userName ? userName.charAt(0).toUpperCase() : 'U')}
                </div>
                <div className="leading-tight min-w-0">
                  <div className="text-xs font-bold text-[#0F172A] truncate">
                    {userName || userRole}
                  </div>
                  {userRole && userName && (
                    <div className="text-[10px] font-semibold text-[#475569] truncate">
                      {userRole}
                    </div>
                  )}
                </div>
              </div>
            )}

            {onSignOut && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false)
                  onSignOut()
                }}
                className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3 rounded-xl text-xs font-semibold text-[#1E293B] bg-white border border-[#E2E8F0] hover:bg-red-50 hover:text-red-700 hover:border-red-200 transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                <span>Sign out</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-xl border border-[#E2E8F0] bg-white text-[#1E293B] hover:bg-[#F7F9FB] shrink-0"
            >
              {mobileMenuOpen ? <X className="w-4.5 h-4.5" /> : <Menu className="w-4.5 h-4.5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Dropdown Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden border-t border-[#EDF2F7] bg-white px-4 py-4 space-y-3 shadow-lg wm-enter">
          {(userName || userRole) && (
            <div className="flex items-center gap-3 p-3 rounded-xl bg-[#F7F9FB] border border-[#E2E8F0]">
              <div className="w-9 h-9 rounded-full bg-[#234060] text-white text-sm font-bold flex items-center justify-center shrink-0">
                {userAvatarLetter || (userName ? userName.charAt(0).toUpperCase() : 'U')}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold text-[#0F172A] truncate">
                  {userName || userRole}
                </div>
                {userRole && (
                  <div className="text-[11px] font-medium text-[#475569] truncate">
                    {userRole}
                  </div>
                )}
              </div>
              {portalBadge && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#EEF3F8] text-[#234060] border border-[#234060]/15 shrink-0">
                  {portalBadge}
                </span>
              )}
            </div>
          )}

          {navItems.length > 0 && (
            <div className="space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon
                const active = Boolean(item.active)
                const content = (
                  <>
                    <div className="flex items-center gap-2.5">
                      {Icon && <Icon className={cn('w-4 h-4', active ? 'text-white' : 'text-[#475569]')} />}
                      <span>{item.label}</span>
                    </div>
                    {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                      <span
                        className={cn(
                          'inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold',
                          active ? 'bg-white/20 text-white' : 'bg-[#234060] text-white'
                        )}
                      >
                        {item.badgeCount}
                      </span>
                    )}
                  </>
                )

                const mobileClass = cn(
                  'w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors',
                  active
                    ? 'bg-[#234060] text-white'
                    : 'text-[#1E293B] hover:bg-[#F7F9FB]'
                )

                if (item.render) {
                  return (
                    <React.Fragment key={item.key}>
                      {item.render({
                        className: mobileClass,
                        children: content,
                        active,
                        onNavigate: () => setMobileMenuOpen(false),
                      })}
                    </React.Fragment>
                  )
                }

                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false)
                      if (item.onClick) item.onClick()
                    }}
                    className={mobileClass}
                  >
                    {content}
                  </button>
                )
              })}
            </div>
          )}

          {onSignOut && (
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false)
                onSignOut()
              }}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 transition-colors"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          )}
        </div>
      )}
    </header>
  )
}

/**
 * Clean Page Header Banner with consistent institutional hierarchy.
 */
export function PageHeader({
  eyebrow,
  eyebrowIcon: EyebrowIcon,
  title,
  description,
  actions,
  meta,
  className = '',
}) {
  return (
    <div
      className={cn(
        'bg-white rounded-2xl border border-[#E2E8F0] p-5 sm:p-6 shadow-2xs wm-enter',
        className
      )}
    >
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="min-w-0 space-y-1.5">
          {eyebrow && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#EEF3F8] text-[#234060] border border-[#234060]/15 text-[11px] font-bold uppercase tracking-wider">
              {EyebrowIcon && <EyebrowIcon className="w-3.5 h-3.5 shrink-0" />}
              <span>{eyebrow}</span>
            </div>
          )}
          <h1 className="text-xl sm:text-2xl font-bold text-[#0F172A] tracking-tight">
            {title}
          </h1>
          {description && (
            <p className="text-xs sm:text-sm text-[#475569] max-w-3xl leading-relaxed">
              {description}
            </p>
          )}
          {meta && <div className="pt-1 flex flex-wrap items-center gap-2">{meta}</div>}
        </div>

        {actions && (
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">{actions}</div>
        )}
      </div>
    </div>
  )
}
