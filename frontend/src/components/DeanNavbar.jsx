import { useNavigate } from 'react-router-dom'
import { useBooking } from '../context/BookingContext'
import { DUMMY_USERS } from '../data/mockData'
import { Clock, CheckCircle2, XCircle, FileText, Building2 } from 'lucide-react'
import { PortalHeader } from './ui/app-shell'
import NotificationBell from './NotificationBell'

export default function DeanNavbar({ activeSection, onSectionChange, pendingCount = 0 }) {
  const navigate = useNavigate()
  const { currentUser, logout } = useBooking()

  const handleSignOut = () => {
    logout()
    navigate('/dean-login', { replace: true })
  }

  const navItems = onSectionChange
    ? [
        {
          key: 'pending',
          label: 'Pending',
          icon: Clock,
          active: activeSection === 'pending',
          badgeCount: pendingCount,
          onClick: () => onSectionChange('pending'),
        },
        {
          key: 'approved',
          label: 'Approved',
          icon: CheckCircle2,
          active: activeSection === 'approved',
          onClick: () => onSectionChange('approved'),
        },
        {
          key: 'rejected',
          label: 'Rejected',
          icon: XCircle,
          active: activeSection === 'rejected',
          onClick: () => onSectionChange('rejected'),
        },
        {
          key: 'all',
          label: 'All Registry',
          icon: FileText,
          active: activeSection === 'all',
          onClick: () => onSectionChange('all'),
        },
        {
          key: 'venues',
          label: 'Venues',
          icon: Building2,
          active: activeSection === 'venues',
          onClick: () => onSectionChange('venues'),
        },
      ]
    : []

  const deanName = currentUser?.name || DUMMY_USERS.dean?.name || 'Dean'
  const avatarLetter = currentUser?.avatarLetter || DUMMY_USERS.dean?.avatarLetter || 'D'

  return (
    <PortalHeader
      brandTitle="PSNA Auditorium"
      portalBadge="Dean Portal"
      showLogoImage={true}
      onBrandClick={() => {
        if (onSectionChange) onSectionChange('pending')
      }}
      navItems={navItems}
      userName={deanName}
      userRole="Dean · Academics"
      userAvatarLetter={avatarLetter}
      onSignOut={handleSignOut}
      rightActions={<NotificationBell />}
    />
  )
}
