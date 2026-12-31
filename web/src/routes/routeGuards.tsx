import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '@/stores/AuthContext'
import type { UserRole } from '@/types'
import { canAccessPayments } from '@/utils/paymentAccess'
import { PAGE_ROLES } from './routeConfig'

/** If unauthenticated, send to /login. */
export function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth()
  if (isLoading) return null
  if (!isAuthenticated) return <Navigate to="/login" replace />
  return <>{children}</>
}

/**
 * Blocks role="user" from entering the staff shell. Public users
 * (`role="user"`) get redirected to their own app at `/home`.
 */
export function StaffRoute({ children }: { children: React.ReactNode }) {
  const { user } = useAuth()
  if (user?.role === 'user') return <Navigate to="/home" replace />
  return <>{children}</>
}

/**
 * Root route gate: sends unauthenticated visitors to /register,
 * authenticated role="user" accounts to /home, and falls through to
 * the staff shell for staff users.
 */
export function RootGate({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated, isLoading } = useAuth()
  if (isLoading) return null
  if (!isAuthenticated) {
    return <Navigate to="/register" replace />
  }
  if (user?.role === 'user') return <Navigate to="/home" replace />
  return <>{children}</>
}

/**
 * Public-side guard: must be authenticated AND must be role="user". Staff
 * (admin/super_admin/curator/etc.) get bounced to the staff dashboard, and
 * accounts still awaiting admin verification are held on the pending screen.
 */
export function PublicRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading, user } = useAuth()
  const location = useLocation()
  const state = location.state as { mobileNumber?: string } | null
  // Allow visitors who just verified their OTP (state.mobileNumber is set)
  // through without full auth so they can complete the profile on /home via
  // the modal. Without this carve-out they would be bounced to /login and
  // would lose the post-OTP flow.
  const postOtpNeedingProfile = !!state?.mobileNumber && !isAuthenticated
  if (isLoading) return null
  if (!isAuthenticated && !postOtpNeedingProfile) return <Navigate to="/login" replace />
  if (user?.role && user.role !== 'user') return <Navigate to="/dashboard" replace />
  // Accounts an admin has not approved yet stay on the pending screen. The backend
  // rejects their submissions, so the rest of the public app would only dead-end.
  if (user?.verificationStatus && user.verificationStatus !== 'verified') {
    return <Navigate to="/home/verification-pending" replace />
  }
  return <>{children}</>
}

/** Only Anveshan users can open the answer page; everyone else goes back to home. */
export function AnveshanRoute({ children }: { children: React.ReactNode }) {
  const { user } = useAuth()
  if (!user?.isAnveshanUser) return <Navigate to="/home" replace />
  return <>{children}</>
}

/** Sends Anveshan users back to home when they open a wallet or payment page directly. */
export function PaymentRoute({ children }: { children: React.ReactNode }) {
  const { user } = useAuth()
  if (!canAccessPayments(user)) return <Navigate to="/home" replace />
  return <>{children}</>
}

/** Redirects to the first accessible page if current role has no access to the page. */
export function RoleRoute({ pageKey }: { pageKey: string }) {
  const { user } = useAuth()
  const allowedRoles = PAGE_ROLES[pageKey] ?? []
  if (!allowedRoles.includes(user?.role as UserRole)) {
    const redirectPage = Object.entries(PAGE_ROLES).find(([, roles]) =>
      roles.includes(user?.role as UserRole),
    )?.[0]
    return <Navigate to={`/${redirectPage}`} replace />
  }
  return null
}

/**
 * Decide where to send a freshly-authenticated user based on their role.
 * Public users -> /home. Staff users -> /dashboard.
 */
export function HomeRedirect() {
  const { user } = useAuth()
  if (user?.role === 'user') return <Navigate to="/home" replace />
  return <Navigate to="/dashboard" replace />
}
