import { Routes, Route, Navigate, useLocation, useParams } from 'react-router-dom'
import { useAuth } from '@/context/AuthContext'
import { AppLayout } from '@/components/layout/AppLayout'
import { PublicLayout } from '@/components/layout/PublicLayout'
import { PrefetchProvider } from '@/context/PrefetchContext'
import { lazyRoute } from '@/components/LazyRoute'
import { LockedAccountModal } from '@/components/LockedAccountModal'
import type { UserRole } from '@/types'
import { canAccessPayments } from '@/utils/paymentAccess'
import { IS_ENABLED_ANVESHAN, isEffectiveAnveshanUser } from '@/config/features'


// ── Staff / admin pages (existing) ─────────────────────────────────────────
const LoginPage       = lazyRoute(() => import('@/pages/auth/LoginPage').then(m => ({ default: m.LoginPage })))
const DashboardRouter = lazyRoute(() => import('@/pages/dashboard/DashboardRouter').then(m => ({ default: m.DashboardRouter })))
const UsersPage       = lazyRoute(() => import('@/pages/users/UsersPage').then(m => ({ default: m.UsersPage })))
const AnveshanUserDetailPage = lazyRoute(() => import('@/pages/users/AnveshanUserDetailPage').then(m => ({ default: m.AnveshanUserDetailPage })))
const UserDetailPage  = lazyRoute(() => import('@/pages/users/UserDetailPage').then(m => ({ default: m.UserDetailPage })))
const QuestionsPage   = lazyRoute(() => import('@/pages/questions/QuestionsPage').then(m => ({ default: m.QuestionsPage })))
const ReviewsPage     = lazyRoute(() => import('@/pages/reviews/ReviewsPage').then(m => ({ default: m.ReviewsPage })))
const ProfilePage     = lazyRoute(() => import('@/pages/profile/ProfilePage').then(m => ({ default: m.ProfilePage })))
const SettingsPage    = lazyRoute(() => import('@/pages/settings/SettingsPage').then(m => ({ default: m.SettingsPage })))
const WithdrawalsPage = lazyRoute(() => import('@/pages/withdrawals/WithdrawalsPage').then(m => ({ default: m.WithdrawalsPage })))
const WalletsPage     = lazyRoute(() => import('@/pages/wallets/WalletsPage').then(m => ({ default: m.WalletsPage })))
const AuditLogsPage   = lazyRoute(() => import('@/pages/audit-logs/AuditLogsPage').then(m => ({ default: m.AuditLogsPage })))
const ReportsPage     = lazyRoute(() => import('@/pages/reports/ReportsPage').then(m => ({ default: m.default })))
const ReportDetailPage = lazyRoute(() => import('@/pages/reports/ReportDetailPage').then(m => ({ default: m.default })))
const FaqListPage   = lazyRoute(() => import('@/pages/faqs/FaqListPage').then(m => ({ default: m.FaqListPage })))
const FaqsPage      = lazyRoute(() => import('@/pages/faqs/FaqsPage').then(m => ({ default: m.FaqsPage })))
const DistributionsPage = lazyRoute(() => import('@/pages/distributions/DistributionsPage').then(m => ({ default: m.DistributionsPage })))
const FeedbacksPage = lazyRoute(() => import('@/pages/feedbacks/FeedbacksPage').then(m => ({ default: m.FeedbacksPage })))
const AgriEntitiesPage = lazyRoute(() => import('@/pages/agri-entities/AgriEntitiesPage').then(m => ({ default: m.AgriEntitiesPage })))

// ── Public-user pages (role="user") ────────────────────────────────────────

const PublicVerificationPendingPage  = lazyRoute(() => import('@/pages/public/PublicVerificationPendingPage').then(m => ({ default: m.PublicVerificationPendingPage })))
const PublicHomePage                 = lazyRoute(() => import('@/pages/public/PublicHomePage').then(m => ({ default: m.PublicHomePage })))
const PublicAskPage                  = lazyRoute(() => import('@/pages/public/PublicAskPage').then(m => ({ default: m.PublicAskPage })))
const PublicQuestionsPage            = lazyRoute(() => import('@/pages/public/PublicQuestionsPage').then(m => ({ default: m.PublicQuestionsPage })))
const PublicFaqsPage                 = lazyRoute(() => import('@/pages/public/PublicFaqsPage').then(m => ({ default: m.PublicFaqsPage })))
const PublicProfilePage              = lazyRoute(() => import('@/pages/public/PublicProfilePage').then(m => ({ default: m.PublicProfilePage })))
const PublicWalletPage               = lazyRoute(() => import('@/pages/public/PublicWalletPage').then(m => ({ default: m.PublicWalletPage })))
const PublicReportsPage              = lazyRoute(() => import('@/pages/public/PublicReportsPage').then(m => ({ default: m.default })))
const PublicReportDetailPage         = lazyRoute(() => import('@/pages/public/PublicReportDetailPage').then(m => ({ default: m.default })))
const PublicPaymentMethodsPage       = lazyRoute(() => import('@/pages/public/PublicPaymentMethodsPage').then(m => ({ default: m.PublicPaymentMethodsPage })))
const PublicTermsPage                = lazyRoute(() => import('@/pages/public/PublicTermsPage').then(m => ({ default: m.default })))
const PublicPrivacyPage              = lazyRoute(() => import('@/pages/public/PublicPrivacyPage').then(m => ({ default: m.default })))
const PublicNotificationsPage        = lazyRoute(() => import('@/pages/public/PublicNotificationsPage').then(m => ({ default: m.default })))
const PublicLeaderboardPage          = lazyRoute(() => import('@/pages/public/PublicLeaderboardPage').then(m => ({ default: m.default })))

const AnveshanAnswersPage            = lazyRoute(() => import('@/pages/public/AnveshanAnswersPage').then(m => ({ default: m.AnveshanAnswersPage })))
const AnveshanPhaseGatePage              = lazyRoute(()=>import('@/pages/public/AnveshanPhaseGate').then(m => ({ default: m.AnveshanPhaseGatePage })))

/** Pages visible per role (staff / admin side) */
const PAGE_ROLES: Record<string, UserRole[]> = {
  dashboard:   ['admin', 'super_admin', 'curator', 'finance', 'distributor'],
  users:       ['finance', 'admin', 'super_admin'],
  userDetail:  ['admin', 'super_admin', 'finance'],
  questions:   ['curator', 'admin', 'super_admin'],
  reviews:     ['curator', 'super_admin'],
  profile:     ['user', 'curator', 'finance', 'distributor', 'admin', 'super_admin'],
  settings:    ['super_admin'],
  withdrawals: ['finance', 'admin', 'super_admin'],
  wallets:     ['finance', 'admin', 'super_admin'],
  auditLogs:   ['super_admin', 'admin', 'finance', 'curator', 'distributor'],
  reports:     ['admin', 'super_admin', 'curator'],
  reportDetail: ['admin', 'super_admin', 'curator'],
  faqs:        ['user', 'curator', 'admin', 'super_admin', 'finance'],
  faqAdmin:    ['admin', 'super_admin'],
  distributions: ['distributor', 'admin', 'super_admin'],
  agriEntities: ['curator', 'admin', 'super_admin'],
  feedbacks:   ['admin', 'super_admin'],
}

/** If unauthenticated, send to /login. */
function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth()
  if (isLoading) return null
  if (!isAuthenticated) return <Navigate to="/login" replace />
  return <>{children}</>
}

/**
 * Blocks role="user" from entering the staff shell. Public users
 * (`role="user"`) get redirected to their own app at `/public`.
 */
function StaffRoute({ children }: { children: React.ReactNode }) {
  const { user } = useAuth()
  if (user?.role === 'user') return <Navigate to="/home" replace />
  return <>{children}</>
}

/**
 * Root route gate: serves the public registration/wizard as the home
 * page for unauthenticated visitors, sends authenticated role="user"
 * accounts to their `/public` app, and falls through to the existing
 * staff shell for staff users. Wraps the `/` route's element.
 */
function RootGate({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated, isLoading } = useAuth()
  if (isLoading) return null
  if (!isAuthenticated) {
    // Visitors at "/" without auth get routed to /register where the
    // mobile + OTP gate lives.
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
function PublicRoute({ children }: { children: React.ReactNode }) {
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

// Only Anveshan users can open the answer page when the feature is enabled; everyone else goes back to home.
function AnveshanRoute({ children }: { children: React.ReactNode }) {
  const { user } = useAuth()
  if (!isEffectiveAnveshanUser(user)) return <Navigate to="/home" replace />
  return <>{children}</>
}

// Redirects /users/:userId/anveshan back to the standard user detail page when Anveshan is disabled.
function DisabledAnveshanUserRedirect() {
  const { userId } = useParams<{ userId: string }>()
  return <Navigate to={userId ? `/users/${userId}` : '/users'} replace />
}

// Sends Anveshan users back to home when they open a wallet or payment page directly.
function PaymentRoute({ children }: { children: React.ReactNode }) {
  const { user } = useAuth()
  if (!canAccessPayments(user)) return <Navigate to="/home" replace />
  return <>{children}</>
}

/** Redirects to the first accessible page if current role has no access to the page */
function RoleRoute({ pageKey }: { pageKey: string }) {
  const { user } = useAuth()
  const allowedRoles = PAGE_ROLES[pageKey] ?? []
  if (!allowedRoles.includes(user?.role as UserRole)) {
    // Find the first page this role can access
    const redirectPage = Object.entries(PAGE_ROLES).find(([, roles]) =>
      roles.includes(user?.role as UserRole)
    )?.[0]
    return <Navigate to={`/${redirectPage}`} replace />
  }
  return null
}

/**
 * Decide where to send a freshly-authenticated user based on their role.
 * Public users → /public. Staff users → /dashboard.
 */
function HomeRedirect() {
  const { user } = useAuth()
  if (user?.role === 'user') return <Navigate to="/home" replace />
  return <Navigate to="/dashboard" replace />
}

/**
 * Outer shell — provides PrefetchContext to all routes.
 * All route components are code-split via React.lazy above.
 */
export default function App() {
  return (
    <PrefetchProvider>
      {/* Locked account modal rendered outside the protected layout so it
          survives navigation to /login after a 423 lock response. */}
      <LockedAccountModal />

      <Routes>
        {/* ── Public auth pages (no auth required) ──────────────────────── */}
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<Navigate to="/login" replace />} />
        <Route path="/home/verification-pending" element={<PublicVerificationPendingPage />} />
        <Route
          path="/home/anveshan-phase-gate"
          element={IS_ENABLED_ANVESHAN ? <AnveshanPhaseGatePage /> : <Navigate to="/login" replace />}
        />

        {/* ── Root gate: home page for visitors, staff shell for staff ──── */}
        <Route
          path="/"
          element={
            <RootGate>
              <ProtectedRoute>
                <StaffRoute>
                  <AppLayout />
                </StaffRoute>
              </ProtectedRoute>
           </RootGate>
          }
        >
          <Route index element={<HomeRedirect />} />
          <Route path="dashboard"   element={<><RoleRoute pageKey="dashboard" /><DashboardRouter /></>} />
          <Route path="users"      element={<><RoleRoute pageKey="users" /><UsersPage /></>} />
          <Route path="users/:userId" element={<><RoleRoute pageKey="userDetail" /><UserDetailPage /></>} />
          <Route
            path="users/:userId/anveshan"
            element={
              IS_ENABLED_ANVESHAN
                ? <><RoleRoute pageKey="userDetail" /><AnveshanUserDetailPage /></>
                : <DisabledAnveshanUserRedirect />
            }
          />
          <Route path="questions"  element={<><RoleRoute pageKey="questions" /><QuestionsPage /></>} />
          <Route path="reviews"    element={<><RoleRoute pageKey="reviews" /><ReviewsPage /></>} />
          <Route path="profile"    element={<><RoleRoute pageKey="profile" /><ProfilePage /></>} />
          <Route path="settings"   element={<><RoleRoute pageKey="settings" /><SettingsPage /></>} />
          <Route path="withdrawals" element={<><RoleRoute pageKey="withdrawals" /><WithdrawalsPage /></>} />
          <Route path="wallets"        element={<><RoleRoute pageKey="wallets"      /><WalletsPage    /></>} />
          <Route path="audit-logs" element={<><RoleRoute pageKey="auditLogs" /><AuditLogsPage /></>} />
          <Route path="reports"    element={<><RoleRoute pageKey="reports" /><ReportsPage /></>} />
          <Route path="reports/:reportId" element={<><RoleRoute pageKey="reportDetail" /><ReportDetailPage /></>} />
          <Route path="faqs"           element={<><RoleRoute pageKey="faqs"     /><FaqListPage  /></>} />
          <Route path="admin/faqs"     element={<><RoleRoute pageKey="faqAdmin" /><FaqsPage     /></>} />
          <Route path="distributions"  element={<><RoleRoute pageKey="distributions" /><DistributionsPage /></>} />
          <Route
            path="agri-entities"
            element={
              IS_ENABLED_ANVESHAN
                ? <><RoleRoute pageKey="agriEntities" /><AgriEntitiesPage /></>
                : <Navigate to="/dashboard" replace />
            }
          />
          <Route
            path="feedbacks"
            element={
              IS_ENABLED_ANVESHAN
                ? <><RoleRoute pageKey="feedbacks" /><FeedbacksPage /></>
                : <Navigate to="/dashboard" replace />
            }
          />
        </Route>

        {/* ── Public user shell (role="user" only) ───────────────────────── */}
        <Route
          path="/home"
          element={
            <PublicRoute>
              <PublicLayout />
            </PublicRoute>
          }
        >
          <Route index               element={<PublicHomePage />} />
          <Route path="ask"          element={<PublicAskPage />} />
          <Route path="questions"    element={<PublicQuestionsPage />} />
          <Route path="faqs"         element={<PublicFaqsPage />} />
          <Route path="profile"      element={<PublicProfilePage />} />
          <Route path="wallet"             element={<PaymentRoute><PublicWalletPage /></PaymentRoute>} />
          <Route path="reports"             element={<PublicReportsPage />} />
          <Route path="reports/:reportId"   element={<PublicReportDetailPage />} />
          <Route path="payment-methods"    element={<PaymentRoute><PublicPaymentMethodsPage /></PaymentRoute>} />
          <Route path="terms"              element={<PublicTermsPage />} />
          <Route path="privacy"            element={<PublicPrivacyPage />} />
          <Route path="notifications"      element={<PublicNotificationsPage />} />
          <Route path="leaderboard"        element={<PublicLeaderboardPage />} />
          <Route path="anveshan-answers"   element={<AnveshanRoute><AnveshanAnswersPage /></AnveshanRoute>} />
        </Route>

        {/* ── Fallback ────────────────────────────────────────────────────── */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </PrefetchProvider>
  )
}