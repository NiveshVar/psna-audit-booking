import { NavLink, useNavigate, useLocation } from 'react-router-dom'
import { useBooking } from '../context/BookingContext'
import { Home, Calendar, LayoutDashboard, ClipboardList, History, Settings } from 'lucide-react'
import { PortalHeader } from './ui/app-shell'
import { getDepartmentByName, formatDepartmentLabel } from '../data/departments'
import NotificationBell from './NotificationBell'

export default function Navbar() {
  const navigate = useNavigate()
  const location = useLocation()
  const { currentUser, logout } = useBooking()

  const handleSignOut = () => {
    logout()
    navigate('/login', { replace: true })
  }

  const role = currentUser?.role
  const isHallAdmin = role === 'AUDITORIUM HEAD' || role === 'ADMIN'
  const isPrincipal = role === 'PRINCIPAL'
  const isDean = role === 'DEAN'
  const isHod = role === 'HOD'

  const navLinks = []

  if (isHod) {
    navLinks.push(
      { to: '/home', label: 'Home', icon: Home },
      { to: '/booking', label: 'Book Venue', icon: Calendar },
      { to: '/profile', label: 'My Requests', icon: LayoutDashboard },
      { to: '/overall-booking', label: 'All Bookings', icon: ClipboardList },
      { to: '/profile?tab=settings', label: 'Settings', icon: Settings }
    )
  } else if (isPrincipal) {
    navLinks.push(
      { to: '/profile', label: 'Approvals', icon: LayoutDashboard },
      { to: '/booking', label: 'Calendar', icon: Calendar },
      { to: '/overall-booking', label: 'All Bookings', icon: ClipboardList }
    )
  } else if (isHallAdmin) {
    navLinks.push(
      { to: '/profile', label: 'Operations', icon: LayoutDashboard },
      { to: '/booking', label: 'Book Venue', icon: Calendar },
      { to: '/overall-booking', label: 'All Bookings', icon: ClipboardList },
      { to: '/profile?tab=history', label: 'Event History', icon: History }
    )
  } else if (isDean) {
    navLinks.push(
      { to: '/dean-dashboard', label: 'Approvals', icon: LayoutDashboard },
      { to: '/booking', label: 'Calendar', icon: Calendar },
      { to: '/overall-booking', label: 'All Bookings', icon: ClipboardList }
    )
  } else {
    navLinks.push(
      { to: '/home', label: 'Home', icon: Home },
      { to: '/booking', label: 'Book Venue', icon: Calendar },
      { to: '/profile', label: 'Dashboard', icon: LayoutDashboard }
    )
  }

  const searchParams = new URLSearchParams(location.search)
  const currentTab = searchParams.get('tab')

  const isLinkActive = (linkTo) => {
    const targetUrl = new URL(linkTo, 'http://localhost')
    const targetPath = targetUrl.pathname
    const targetTab = targetUrl.searchParams.get('tab')

    if (location.pathname !== targetPath) {
      return false
    }

    if (targetPath === '/profile') {
      if (targetTab === 'history') {
        return currentTab === 'history'
      }
      if (targetTab === 'settings') {
        return currentTab === 'settings'
      }
      return currentTab !== 'history' && currentTab !== 'settings'
    }

    return true
  }

  const navItems = navLinks.map((link) => {
    const active = isLinkActive(link.to)
    return {
      key: link.to,
      label: link.label,
      icon: link.icon,
      active,
      render: ({ className, children, onNavigate }) => (
        <NavLink
          to={link.to}
          onClick={() => {
            if (onNavigate) onNavigate()
          }}
          className={className}
        >
          {children}
        </NavLink>
      ),
    }
  })

  const portalBadge = isHallAdmin
    ? 'Hall Admin'
    : isPrincipal
    ? 'Principal'
    : isDean
    ? 'Dean'
    : isHod
    ? 'HOD Portal'
    : null

  const hodDeptCode = isHod && currentUser?.department
    ? getDepartmentByName(currentUser.department)?.code
    : null
  const hodDeptLabel = isHod && currentUser?.department
    ? formatDepartmentLabel(currentUser.department)
    : null

  const compactUserRole = isHallAdmin
    ? 'Hall Admin'
    : isPrincipal
    ? 'Principal'
    : isDean
    ? 'Dean'
    : isHod
    ? hodDeptCode
      ? `HOD · ${hodDeptCode}`
      : 'Department HOD'
    : currentUser?.role || ''

  const displayUserName = isHod ? (hodDeptLabel || currentUser?.name || compactUserRole) : (currentUser?.name || compactUserRole)
  const displayAvatarLetter = isHod && hodDeptCode ? hodDeptCode.charAt(0).toUpperCase() : currentUser?.avatarLetter

  const defaultHomeRoute = isHallAdmin || isPrincipal ? '/profile' : isDean ? '/dean-dashboard' : '/home'

  return (
    <PortalHeader
      brandTitle="PSNA Auditorium"
      portalBadge={portalBadge}
      showLogoImage={true}
      onBrandClick={() => navigate(defaultHomeRoute)}
      navItems={navItems}
      userName={displayUserName}
      userRole={compactUserRole}
      userAvatarLetter={displayAvatarLetter}
      onSignOut={handleSignOut}
      rightActions={currentUser ? <NotificationBell /> : null}
    />
  )
}
