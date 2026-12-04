import { Routes, Route, Navigate } from 'react-router-dom'
import { useBooking } from './context/BookingContext'
import { getAuthToken, getTokenRole, isTokenExpired } from './services/api'
import LoginPage from './components/LoginPage'
import HomePage from './components/HomePage'
import BookingPage from './components/BookingPage'
import ProfilePage from './components/ProfilePage'
import DeanLoginPage from './components/DeanLoginPage'
import DeanDashboard from './components/DeanDashboard'
import PrincipalLoginPage from './components/PrincipalLoginPage'
import HallAdminLoginPage from './components/HallAdminLoginPage'
import SuperHeadLoginPage from './components/SuperHeadLoginPage'
import SuperHeadDashboard from './components/SuperHeadDashboard'
import OverallBookingPage from './components/OverallBookingPage'
import PwaInstallPrompt from './components/PwaInstallPrompt'

function getHomeRouteForRole(role) {
  const upper = String(role || '').toUpperCase().trim()
  if (upper === 'DEAN') return '/dean-dashboard'
  if (upper === 'SUPER_HEAD' || upper === 'SUPER_ADMIN') return '/super-head'
  if (upper === 'PRINCIPAL' || upper === 'ADMIN' || upper === 'AUDITORIUM HEAD') {
    return '/profile'
  }
  return '/home'
}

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

function App() {
  return (
    <>
      <Routes>
      {/* Super Head Institutional Governance Routes */}
      <Route path="/super-head-login" element={<PublicOnlyRoute><SuperHeadLoginPage /></PublicOnlyRoute>} />
      <Route path="/superhead-login" element={<PublicOnlyRoute><SuperHeadLoginPage /></PublicOnlyRoute>} />
      <Route
        path="/super-head"
        element={
          <ProtectedRoute allowedRoles={['SUPER_HEAD']} redirectTo="/super-head-login">
            <SuperHeadDashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/superhead"
        element={
          <ProtectedRoute allowedRoles={['SUPER_HEAD']} redirectTo="/super-head-login">
            <SuperHeadDashboard />
          </ProtectedRoute>
        }
      />

      {/* Primary Authentication Portal & PWA start_url entry */}
      <Route path="/" element={<RootEntryRoute />} />
      <Route path="/login" element={<PublicOnlyRoute><LoginPage /></PublicOnlyRoute>} />
      <Route path="/hod-login" element={<PublicOnlyRoute><LoginPage /></PublicOnlyRoute>} />

      {/* Dedicated Dean Portal Routes */}
      <Route path="/dean-login" element={<PublicOnlyRoute><DeanLoginPage /></PublicOnlyRoute>} />
      <Route path="/dean/login" element={<PublicOnlyRoute><DeanLoginPage /></PublicOnlyRoute>} />
      <Route
        path="/dean-dashboard"
        element={
          <ProtectedRoute allowedRoles={['DEAN']} redirectTo="/dean-login">
            <DeanDashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/dean/dashboard"
        element={
          <ProtectedRoute allowedRoles={['DEAN']} redirectTo="/dean-login">
            <DeanDashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/dean"
        element={
          <ProtectedRoute allowedRoles={['DEAN']} redirectTo="/dean-login">
            <DeanDashboard />
          </ProtectedRoute>
        }
      />

      {/* Dedicated Principal Portal Routes */}
      <Route path="/principal-login" element={<PublicOnlyRoute><PrincipalLoginPage /></PublicOnlyRoute>} />
      <Route path="/principal/login" element={<PublicOnlyRoute><PrincipalLoginPage /></PublicOnlyRoute>} />
      <Route
        path="/principal-dashboard"
        element={
          <ProtectedRoute allowedRoles={['PRINCIPAL']} redirectTo="/principal-login">
            <ProfilePage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/principal"
        element={
          <ProtectedRoute allowedRoles={['PRINCIPAL']} redirectTo="/principal-login">
            <ProfilePage />
          </ProtectedRoute>
        }
      />

      {/* Dedicated Hall Admin / Auditorium Head Routes */}
      <Route path="/hall-admin-login" element={<PublicOnlyRoute><HallAdminLoginPage /></PublicOnlyRoute>} />
      <Route path="/hall-admin/login" element={<PublicOnlyRoute><HallAdminLoginPage /></PublicOnlyRoute>} />
      <Route path="/halladmin-login" element={<PublicOnlyRoute><HallAdminLoginPage /></PublicOnlyRoute>} />
      <Route
        path="/hall-admin-dashboard"
        element={
          <ProtectedRoute allowedRoles={['ADMIN', 'AUDITORIUM HEAD']} redirectTo="/hall-admin-login">
            <ProfilePage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/hall-admin"
        element={
          <ProtectedRoute allowedRoles={['ADMIN', 'AUDITORIUM HEAD']} redirectTo="/hall-admin-login">
            <ProfilePage />
          </ProtectedRoute>
        }
      />

      {/* Campus Portal Routes (Home, Booking, Dashboard & Requests) */}
      <Route
        path="/home"
        element={
          <ProtectedRoute allowedRoles={['HOD', 'PRINCIPAL']} redirectTo="/login">
            <HomePage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/booking"
        element={
          <ProtectedRoute allowedRoles={['HOD', 'ADMIN', 'AUDITORIUM HEAD', 'PRINCIPAL', 'DEAN']} redirectTo="/login">
            <BookingPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/profile"
        element={
          <ProtectedRoute allowedRoles={['HOD', 'PRINCIPAL', 'ADMIN', 'AUDITORIUM HEAD', 'DEAN']} redirectTo="/login">
            <ProfilePage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/settings"
        element={
          <ProtectedRoute allowedRoles={['HOD']} redirectTo="/login">
            <Navigate to="/profile?tab=settings" replace />
          </ProtectedRoute>
        }
      />
      <Route
        path="/overall-booking"
        element={
          <ProtectedRoute allowedRoles={['HOD', 'ADMIN', 'AUDITORIUM HEAD', 'PRINCIPAL', 'DEAN']} redirectTo="/login">
            <OverallBookingPage />
          </ProtectedRoute>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <PwaInstallPrompt />
    </>

  )
}

export default App
