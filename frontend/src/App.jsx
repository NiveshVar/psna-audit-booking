import { Routes, Route, Navigate } from 'react-router-dom'
import { useBooking } from './context/BookingContext'
import { getAuthToken, getTokenRole, isTokenExpired } from './services/api'
import LoginPage from './components/LoginPage'
import HomePage from './components/HomePage'
import BookingPage from './components/BookingPage'
import ProfilePage from './components/ProfilePage'
import DeanDashboard from './components/DeanDashboard'
import SuperHeadDashboard from './components/SuperHeadDashboard'
import OverallBookingPage from './components/OverallBookingPage'
import OversightDashboard from './components/OversightDashboard'
import TechnicianDashboard from './components/TechnicianDashboard'
import PwaInstallPrompt from './components/PwaInstallPrompt'
import BackupReminder from './components/BackupReminder'
import PublicAvailabilityPage from './components/PublicAvailabilityPage'
import { getHomeRouteForRole } from './utils/roleRoutes'

function hasValidSessionForUser(user) {
  if (!user) return false
  const token = getAuthToken()
  if (!token || isTokenExpired(token)) return false
  const uRole = String(user.role || '').toUpperCase().trim()
  const tRole = String(getTokenRole(token) || '').toUpperCase().trim()
  if (!uRole || !tRole) return false
  if (uRole === tRole) return true
  if ((uRole === 'ADMIN' || uRole === 'AUDITORIUM HEAD') && (tRole === 'ADMIN' || tRole === 'AUDITORIUM HEAD')) {
    return true
  }
  if (uRole === 'SUPER_HEAD' && (tRole === 'SUPER_HEAD' || tRole === 'SUPER_ADMIN')) {
    return true
  }
  return false
}

// Protected Route Guard: requires active authenticated session with non-expired matching JWT

function ProtectedRoute({ children, allowedRoles, redirectTo = '/login' }) {
  const { currentUser } = useBooking()

  if (!hasValidSessionForUser(currentUser)) {
    return <Navigate to={redirectTo} replace />
  }

  if (allowedRoles && !allowedRoles.includes(currentUser.role)) {
    return <Navigate to={getHomeRouteForRole(currentUser.role)} replace />
  }

  return children
}

// Public-only Route Guard: prevents authenticated users from returning to Login pages via URL or Browser Back
function PublicOnlyRoute({ children }) {
  const { currentUser } = useBooking()

  if (hasValidSessionForUser(currentUser)) {
    return <Navigate to={getHomeRouteForRole(currentUser.role)} replace />
  }

  return children
}

// Root PWA launch entry ('/'): resumes active session cleanly instead of showing LoginPage on start_url
function RootEntryRoute() {
  const { currentUser } = useBooking()

  if (hasValidSessionForUser(currentUser)) {
    return <Navigate to={getHomeRouteForRole(currentUser.role)} replace />
  }

  return <LoginPage />
}

// Who can open which page
const ROLES = {
  department: ['HOD'],
  requesters: ['HOD', 'PRINCIPAL', 'MANAGEMENT'],
  oversight: ['PRINCIPAL', 'MANAGEMENT'],
  hallAdmin: ['ADMIN', 'AUDITORIUM HEAD'],
  calendar: ['HOD', 'ADMIN', 'AUDITORIUM HEAD', 'PRINCIPAL', 'MANAGEMENT', 'DEAN'],
}

function App() {
  const guard = (element, allowedRoles) => (
    <ProtectedRoute allowedRoles={allowedRoles} redirectTo="/login">
      {element}
    </ProtectedRoute>
  )

  return (
    <>
      <Routes>
        {/* Sign-in (old role-specific addresses open the same page) */}
        <Route path="/" element={<RootEntryRoute />} />
        {['/login', '/hod-login', '/dean-login', '/dean/login', '/principal-login', '/principal/login',
          '/hall-admin-login', '/hall-admin/login', '/halladmin-login'].map((path) => (
          <Route key={path} path={path} element={<PublicOnlyRoute><LoginPage /></PublicOnlyRoute>} />
        ))}
        {/* Public hall availability (no sign-in) */}
        <Route path="/availability" element={<PublicAvailabilityPage />} />

        {/* The separate Super Head sign-in is retired: the Hall Admin administers the system */}
        <Route path="/super-head-login" element={<Navigate to="/login" replace />} />
        <Route path="/superhead-login" element={<Navigate to="/login" replace />} />

        {/* Department */}
        <Route path="/home" element={guard(<HomePage />, ROLES.department)} />
        <Route path="/settings" element={guard(<Navigate to="/profile?tab=settings" replace />, ROLES.department)} />

        {/* Booking form: departments, Principal, Management */}
        <Route path="/booking" element={guard(<BookingPage />, ROLES.requesters)} />

        {/* Department and Hall Admin workspace */}
        <Route path="/profile" element={guard(<ProfilePage />, [...ROLES.department, ...ROLES.hallAdmin])} />
        <Route path="/hall-admin" element={<Navigate to="/profile" replace />} />
        <Route path="/hall-admin-dashboard" element={<Navigate to="/profile" replace />} />

        {/* Hall Admin administration (accounts, technicians, halls, sessions) */}
        <Route path="/administration" element={guard(<SuperHeadDashboard />, [...ROLES.hallAdmin, 'SUPER_HEAD'])} />
        <Route path="/super-head" element={<Navigate to="/administration" replace />} />
        <Route path="/superhead" element={<Navigate to="/administration" replace />} />

        {/* Principal and Management */}
        <Route path="/overview" element={guard(<OversightDashboard />, ROLES.oversight)} />
        <Route path="/principal" element={<Navigate to="/overview" replace />} />
        <Route path="/principal-dashboard" element={<Navigate to="/overview" replace />} />

        {/* Dean */}
        {['/dean-dashboard', '/dean/dashboard', '/dean'].map((path) => (
          <Route key={path} path={path} element={guard(<DeanDashboard />, ['DEAN'])} />
        ))}

        {/* Technician */}
        <Route path="/technician" element={guard(<TechnicianDashboard />, ['TECHNICIAN'])} />

        {/* Campus-wide booking calendar */}
        <Route path="/overall-booking" element={guard(<OverallBookingPage />, ROLES.calendar)} />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <PwaInstallPrompt />
      <BackupReminder />
    </>
  )
}

export default App
