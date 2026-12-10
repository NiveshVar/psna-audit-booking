import { useNavigate } from 'react-router-dom'
import { useBooking } from '../context/BookingContext'
import { DUMMY_USERS } from '../data/mockData'
import { Clock, CheckCircle2, FileText, FileWarning, Download, DatabaseBackup } from 'lucide-react'
import { PortalHeader } from './ui/app-shell'
import NotificationBell from './NotificationBell'

export default function DeanNavbar({ activeSection, onSectionChange, pendingCount = 0 }) {
  const navigate = useNavigate()
  const { currentUser, logout } = useBooking()

  const handleSignOut = () => {
    logout()
    navigate('/login', { replace: true })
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
          key: 'all',
          label: 'All Bookings',
          icon: FileText,
          active: activeSection === 'all',
          onClick: () => onSectionChange('all'),
        },
        {
          key: 'reports',
          label: 'Reports',
          icon: FileWarning,
          active: activeSection === 'reports',
          onClick: () => onSectionChange('reports'),
        },
        {
          key: 'downloads',
          label: 'Downloads',
          icon: Download,
          active: activeSection === 'downloads',
          onClick: () => onSectionChange('downloads'),
        },
        {
          key: 'backup',
          label: 'Backup',
          icon: DatabaseBackup,
          active: activeSection === 'backup',
          onClick: () => onSectionChange('backup'),
        },
      ]
    : []

  const deanName = currentUser?.name || DUMMY_USERS.dean?.name || 'Dean'
  const avatarLetter = currentUser?.avatarLetter || DUMMY_USERS.dean?.avatarLetter || 'D'

  return (
    <PortalHeader
      brandTitle="PSNA Auditorium"
      portalBadge="Dean"
      showLogoImage={true}
      onBrandClick={() => {
        if (onSectionChange) onSectionChange('pending')
      }}
      navItems={navItems}
      userName={deanName}
      userRole="Dean"
      userAvatarLetter={avatarLetter}
      onSignOut={handleSignOut}
      rightActions={<NotificationBell />}
    />
  )
}
