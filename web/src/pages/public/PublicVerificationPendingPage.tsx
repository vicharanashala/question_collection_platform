import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/context/AuthContext'
import { Button } from '@/components/ui/button'
import markUrl from '@/assets/annadatha-mark.svg'
import { Check, Clock, Hourglass, Loader2, Lock, LogOut, PencilLine, RefreshCw, XCircle } from 'lucide-react'
import { authApi } from '@/api/client'
import { EditPublicProfileDialog } from '@/components/profile/EditPublicProfileDialog'
import { cn, formatDate } from '@/lib/utils'
import { RAISE_TICKET_URL } from '@/constants/public'
import { toast } from 'sonner'

const FONT_HEADING = "font-['Plus_Jakarta_Sans',system-ui,sans-serif]"

/** One row of the progress list: finished, in progress (admin review) or still locked. */
function ProgressRow({
  state,
  title,
  hint,
}: {
  state: 'done' | 'current' | 'locked'
  title: string
  hint: string
}) {
  return (
    <li className="flex items-start gap-3 text-left">
      <span
        aria-hidden="true"
        className={cn(
          'flex h-8 w-8 shrink-0 items-center justify-center rounded-full',
          state === 'done' && 'bg-primary text-white',
          state === 'current' && 'border-2 border-[#F2B544] bg-white text-[#B7791F] dark:bg-transparent',
          state === 'locked' && 'bg-[#EDEBE2] text-[#8A928C] dark:bg-surface-variant',
        )}
      >
        {state === 'done' && <Check className="h-4 w-4" strokeWidth={3} />}
        {state === 'current' && <Clock className="h-4 w-4" />}
        {state === 'locked' && <Lock className="h-3.5 w-3.5" />}
      </span>
      <div className="min-w-0">
        <p
          className={cn(
            'text-[15px] font-bold leading-tight sm:text-base',
            state === 'locked' ? 'text-[#6B746E] dark:text-text-tertiary' : 'text-[#14201A] dark:text-text',
          )}
        >
          {title}
        </p>
        <p className="mt-0.5 text-sm text-[#55605A] dark:text-text-secondary">{hint}</p>
      </div>
    </li>
  )
}

/** "9876543210" → "+91 98765 43210". */
function formatMobile(mobile?: string | null) {
  const digits = (mobile ?? '').replace(/\D/g, '').slice(-10)
  return digits.length === 10 ? `+91 ${digits.slice(0, 5)} ${digits.slice(5)}` : ''
}

/**
 * Shown while a public user waits for admin approval, and the only page such an
 * account can reach — `PublicRoute` redirects the rest of `/home` here until
 * `verificationStatus` is `verified`.
 *
 * Pressing the button calls /auth/me; the user is routed into the public app only
 * once the admin has verified them, otherwise they stay here.
 *
 * All UI text is translated via the i18n namespace `verificationPending.*`.
 * When the user picks a language in the profile-completion wizard's Step 4,
 * `useLanguage().setLanguage()` flips i18n's active language, which fires
 * `languageChanged` and re-renders this page in the chosen language.
 */
export function PublicVerificationPendingPage() {
  const navigate = useNavigate()
  const { user, updateUser, logout } = useAuth()
  const { t } = useTranslation()
  const [status, setStatus] = useState<string>(user?.verificationStatus ?? 'pending')
  const [rejectionReason, setRejectionReason] = useState<string | null>(
    user?.rejectionReason ?? null,
  )
  const [rejectedAt, setRejectedAt] = useState<string | null>(
    user?.rejectedAt ?? null,
  )
  const [checking, setChecking] = useState(false)
  const [editProfileOpen, setEditProfileOpen] = useState(false)

  useEffect(() => {
    if (!user) { navigate('/login', { replace: true }); return }
    if (user.role !== 'user') { navigate('/dashboard', { replace: true }); return }
    setStatus(user.verificationStatus ?? 'pending')
    setRejectionReason(user.rejectionReason ?? null)
    setRejectedAt(user.rejectedAt ?? null)
    if (user.verificationStatus === 'verified') { navigate('/home', { replace: true }) }
  }, [user, navigate])

  // Fetch the latest approval status and rejection reason on mount so updates show immediately.
  useEffect(() => {
    let cancelled = false
    authApi.me()
      .then(({ user: fresh }) => {
        if (cancelled) return
        updateUser(fresh)
        setStatus(fresh.verificationStatus ?? 'pending')
        setRejectionReason(fresh.rejectionReason ?? null)
        setRejectedAt(fresh.rejectedAt ?? null)
        if (fresh.verificationStatus === 'verified') {
          navigate('/home', { replace: true })
        }
      })
      .catch(() => undefined)
    return () => { cancelled = true }
  }, [])

  /** Signs the pending account out so a different account can be used from this screen. */
  function handleLogout() {
    logout()
    navigate('/login', { replace: true })
  }

  /** Re-reads the account from /auth/me and enters the app only once it is verified. */
  async function checkNow() {
    setChecking(true)
    try {
      const { user: fresh } = await authApi.me()
      updateUser(fresh)
      setStatus(fresh.verificationStatus ?? 'pending')
      setRejectionReason(fresh.rejectionReason ?? null)
      setRejectedAt(fresh.rejectedAt ?? null)
      if (fresh.verificationStatus === 'verified') {
        toast.success(t('verificationPending.toastVerified'))
        navigate('/home', { replace: true })
        return
      }
      if (fresh.verificationStatus === 'rejected') {
        toast.error('Your profile was rejected. Please review the reason and resubmit.')
        return
      }
      toast.info(t('verificationPending.statusNote'))
    } catch {
      toast.error(t('verificationPending.toastCheckFailed'))
    } finally {
      setChecking(false)
    }
  }

  const isRejected = status === 'rejected'
  const mobileLabel = formatMobile(user?.mobileNumber)

  return (
    <div className="flex min-h-screen flex-col bg-[#F6F5EF] dark:bg-background">
      {/* Header */}
      <header className="sm:border-b sm:border-[#E4E2D8] sm:bg-white dark:sm:border-border-subtle dark:sm:bg-surface">
        <div className="flex h-16 items-center justify-between px-6 sm:px-7">
          <div className="flex items-center gap-2.5">
            <img src={markUrl} alt="" draggable={false} className="h-9 w-9 sm:h-[34px] sm:w-[34px]" />
            <span className={cn(FONT_HEADING, 'text-lg font-bold text-[#14201A] dark:text-text sm:text-[19px]')}>
              {t('app.name')}
            </span>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-2 text-sm font-bold text-[#55605A] transition-colors hover:text-[#14201A] sm:h-10 sm:rounded-xl sm:border sm:border-[#E4E2D8] sm:bg-white sm:px-4 sm:text-[#14201A] sm:hover:bg-white/70 dark:text-text-secondary dark:hover:text-text dark:sm:border-border-subtle dark:sm:bg-surface dark:sm:text-text"
          >
            <LogOut className="h-4 w-4 rotate-180" aria-hidden="true" />
            Log out
          </button>
        </div>
      </header>

      <main className="flex flex-1 flex-col items-center px-5 pb-6 pt-6 sm:justify-center sm:px-6 sm:py-12">
        <div className="flex w-full max-w-[455px] flex-1 flex-col text-center sm:flex-none sm:rounded-3xl sm:border sm:border-[#E4E2D8] sm:bg-white sm:p-8 dark:sm:border-border-subtle dark:sm:bg-surface">
          {/* Status icon */}
          <div
            className={cn(
              'mx-auto flex h-[68px] w-[68px] items-center justify-center rounded-full',
              isRejected
                ? 'bg-rose-100 shadow-[0_0_0_14px_rgba(254,226,226,0.5)] sm:shadow-none dark:bg-rose-950/40'
                : 'bg-[#FFF3D6] shadow-[0_0_0_14px_rgba(255,243,214,0.55)] sm:shadow-none dark:bg-amber-950/40',
            )}
          >
            {isRejected ? (
              <XCircle className="h-8 w-8 text-rose-600 dark:text-rose-400" />
            ) : (
              <Hourglass className="h-7 w-7 text-[#8A5A00] dark:text-amber-300" />
            )}
          </div>

          <h1 className={cn(FONT_HEADING, 'mt-6 text-[26px] font-bold text-[#14201A] dark:text-text sm:text-[32px]')}>
            {isRejected ? 'Profile Rejected' : t('verificationPending.welcomeHeading')}
          </h1>
          <p className="mx-auto mt-2 max-w-sm text-[15px] leading-relaxed text-[#55605A] dark:text-text-secondary sm:text-base">
            {isRejected
              ? 'Your profile needs updates before it can be approved. Please review the feedback below and resubmit.'
              : "You can submit questions once a Super Admin verifies your account. We'll send you an email when it's done."}
          </p>

          {isRejected ? (
            <div className="mt-6 rounded-2xl border border-rose-200 bg-rose-50/70 p-4 text-left dark:border-rose-900/50 dark:bg-rose-950/30">
              <p className="text-xs font-semibold uppercase tracking-wide text-rose-700 dark:text-rose-300">
                Rejection Reason
              </p>
              <p className="mt-1.5 text-sm font-medium text-foreground">
                {rejectionReason || 'No reason provided. Please review your profile details and resubmit.'}
              </p>
              {rejectedAt && (
                <p className="mt-2 text-[11px] text-text-tertiary">Rejected on {formatDate(rejectedAt)}</p>
              )}
            </div>
          ) : (
            <ul className="mt-7 space-y-4 rounded-2xl border border-[#E4E2D8] bg-white p-5 sm:border-0 sm:bg-[#F6F5EF] dark:border-border-subtle dark:bg-surface dark:sm:bg-surface-variant">
              <ProgressRow
                state="done"
                title={t('verificationPending.accountCreated')}
                hint={mobileLabel ? `Signed in with ${mobileLabel}` : t('verificationPending.detailsSaved')}
              />
              <ProgressRow state="done" title="Profile submitted" hint={t('verificationPending.detailsSaved')} />
              <ProgressRow state="current" title="Admin review" hint={t('verificationPending.pendingCardHint')} />
              <ProgressRow
                state="locked"
                title="Start asking questions"
                hint="Earn rewards for every approved question."
              />
            </ul>
          )}

          {/* Actions */}
          <div
            className={cn(
              'mt-auto flex flex-col gap-2.5 pt-8 sm:mt-8 sm:pt-0',
              !isRejected && 'sm:flex-row-reverse sm:flex-wrap sm:justify-center sm:gap-3',
            )}
          >
            {isRejected && user && (
              <Button
                onClick={() => setEditProfileOpen(true)}
                className="h-12 w-full gap-2 whitespace-nowrap rounded-xl text-[15px] font-bold sm:h-[46px]"
              >
                <PencilLine className="h-4 w-4 shrink-0" />
                Update Profile &amp; Resubmit
              </Button>
            )}
            <div
              className={cn(
                'flex flex-col gap-2.5',
                isRejected
                  ? 'sm:flex-row sm:items-center sm:gap-2.5'
                  : 'sm:contents',
              )}
            >
              <Button
                onClick={checkNow}
                disabled={checking}
                variant={isRejected ? 'outline' : 'default'}
                className={cn(
                  'h-12 w-full gap-2 whitespace-nowrap rounded-xl text-sm font-bold sm:h-[46px] sm:px-4',
                  isRejected ? 'sm:flex-1' : 'sm:w-auto sm:px-5 sm:text-[15px]',
                )}
              >
                {checking ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : <RefreshCw className="h-4 w-4 shrink-0" />}
                {checking ? t('verificationPending.checkingStatus') : t('verificationPending.checkStatus')}
              </Button>
              <p className={cn('text-[13px] text-[#55605A] dark:text-text-secondary sm:shrink-0', !isRejected && 'mt-0.5 sm:mt-0')}>
                <span className="sm:hidden">Questions? </span>
                <a
                  href={RAISE_TICKET_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="whitespace-nowrap font-bold text-primary underline underline-offset-2 dark:text-emerald-300 sm:inline-flex sm:h-[46px] sm:items-center sm:justify-center sm:rounded-xl sm:border sm:border-[#E4E2D8] sm:bg-white sm:px-5 sm:text-sm sm:text-[#14201A] sm:no-underline sm:hover:bg-white/70 dark:sm:border-border-subtle dark:sm:bg-surface dark:sm:text-text"
                >
                  Visit Help
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </p>
            </div>
          </div>
        </div>
      </main>

      {user && (
        <EditPublicProfileDialog
          open={editProfileOpen}
          onOpenChange={setEditProfileOpen}
          user={user}
          resubmitMode
          onSaved={(updatedUser) => {
            updateUser(updatedUser)
            setStatus(updatedUser.verificationStatus ?? 'pending')
            setRejectionReason(updatedUser.rejectionReason ?? null)
            setRejectedAt(updatedUser.rejectedAt ?? null)
          }}
        />
      )}
    </div>
  )
}
