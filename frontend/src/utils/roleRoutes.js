// Where each role lands after signing in (shared by the router and the sign-in page)
export function getHomeRouteForRole(role) {
  const upper = String(role || '').toUpperCase().trim()
  if (upper === 'DEAN') return '/dean-dashboard'
  if (upper === 'PRINCIPAL' || upper === 'MANAGEMENT') return '/overview'
  if (upper === 'TECHNICIAN') return '/technician'
  if (upper === 'ADMIN' || upper === 'AUDITORIUM HEAD') return '/profile'
  if (upper === 'SUPER_HEAD' || upper === 'SUPER_ADMIN') return '/administration'
  return '/home'
}
