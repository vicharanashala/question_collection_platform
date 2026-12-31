import { useEffect, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { motion, MotionConfig } from 'framer-motion'
import { Loader2 } from 'lucide-react'
import { VerificationBanner } from '@/components/user/VerificationBanner'
import { TesterBanner } from '@/components/user/TesterBanner'
import { AnveshanAnswerTaskBanner, AnveshanProgressBanner } from '@/features/anveshan/components/AnveshanBanner'
import { AnveshanCompletionScreen } from '@/features/anveshan/components/AnveshanCompletionScreen'
import {
  AnveshanMilestoneModal,
  getAnveshanMilestonePercent,
  getAnveshanRemainingSubmissions,
} from '@/features/anveshan/components/AnveshMileStone'
import { PublicSidebar } from '@/shared/components/layout/PublicSidebar'
import { PublicHeader } from '@/shared/components/layout/PublicHeader'
import { PublicMobileNav } from '@/shared/components/layout/PublicMobileNav'
import { PublicBottomNav } from '@/shared/components/layout/PublicBottomNav'
import { isTabPage } from '@/shared/components/layout/mobileHeaderSlot'
import { cn } from '@/lib/utils'
import { useAuth } from '@/stores/AuthContext'
import { questionApi, type AnveshanMilestoneResponse } from '@/services/api'
import { anveshanProgressEmitter } from '@/events/anveshanProgressEvents'
import { ANVESHAN_ANSWERS_ROUTE } from '@/config/public'
import { AnveshanFeedbackDialog } from '@/features/anveshan/components/AnveshanFeedbackDialog'
import { deferFeedback, isFeedbackDeferred } from '@/features/anveshan/utils/feedbackPrompt'
import { useTranslation } from 'react-i18next'
import { EmailLinkBanner } from '@/components/user/EmailLinkBanner'
import { LegalReconsentModal } from '@/shared/components/LegalReconsentModal'

/**
 * Shell for the public-user app (role="user"). Visually distinct from the
 * staff `AppLayout` so users can never accidentally see admin pages.
 *
 * Navigation chrome:
 *  - Desktop (`md:`): left sidebar with full nav links + user/logout block.
 *  - Mobile: bottom tab bar mirroring the mobile app, plus a hamburger
 *    drawer in the header for secondary actions.
 */
export function PublicLayout() {
  const { t } = useTranslation()
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const { user } = useAuth()
  const [milestone, setMilestone] = useState<AnveshanMilestoneResponse | null>(null)
  // Anveshan users wait for this first check so users who reached 100% never see the regular pages.
  const [milestoneChecked, setMilestoneChecked] = useState(false)
  // Bumped after each successful submission so progress reloads without a page refresh.
  const [progressVersion, setProgressVersion] = useState(0)
  const [answerTaskDismissed, setAnswerTaskDismissed] = useState(false)
  const [progressBannerDismissed, setProgressBannerDismissed] = useState(false)
  const [milestoneDetailsOpen, setMilestoneDetailsOpen] = useState(false)
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()
  const onAnswersPage = location.pathname === ANVESHAN_ANSWERS_ROUTE

  useEffect(() => anveshanProgressEmitter.on(() => setProgressVersion((version) => version + 1)), [])

  // Loads milestone progress on mount, on each page change and after each submission, so banners and the completion lock stay current.
  // If the check fails the regular app is shown rather than locking the user out.
  useEffect(() => {
    if (!user?.isAnveshanUser || !user.id) return;
    // Skip milestone probe while user still needs to accept consent so ConsentGuard
    // doesn't block the shell before the consent modal can open.
    if (user.consentGiven === false) {
      setMilestoneChecked(true);
      return;
    }

    questionApi.getMyAnveshanMilestone()
      .then((data) => {
        setMilestone(data)
        if (data.completed && !data.feedbackSubmitted && !isFeedbackDeferred(user.id)) setFeedbackOpen(true)
      })
      .catch(() => undefined)
      .finally(() => setMilestoneChecked(true))
  }, [user?.id, user?.isAnveshanUser, user?.consentGiven, location.pathname, progressVersion])

  const showProgressBanner = !!milestone && !milestone.submissionsCompleted && !progressBannerDismissed && !onAnswersPage

  const showAnswerTaskBanner =
    !!milestone?.submissionsCompleted && !milestone.completed && !answerTaskDismissed && !onAnswersPage

  const feedbackDialog = (
    <AnveshanFeedbackDialog
      open={feedbackOpen}
      onOpenChange={(open) => {
        setFeedbackOpen(open)
        // Closing without sending means "maybe later": ask again next session, not on every page.
        if (!open && user?.id && !milestone?.feedbackSubmitted) deferFeedback(user.id)
      }}
      onSubmitted={() => setMilestone((prev) => (prev ? { ...prev, feedbackSubmitted: true } : prev))}
    />
  )

  if (user?.isAnveshanUser && !milestoneChecked) {
    return (
      <div className="flex h-dvh w-full items-center justify-center bg-background" role="status">
        <Loader2 className="h-6 w-6 animate-spin text-primary" aria-hidden="true" />
        <span className="sr-only">{t('leaderboard.loading')}</span>
      </div>
    )
  }

  // Anveshan users who reached 100% only see the completion screen; every other page is closed to them.
  if (user?.isAnveshanUser && milestone?.completed) {
    return (
      <MotionConfig reducedMotion="user">
        <AnveshanCompletionScreen milestone={milestone} userName={user.name} onShareFeedback={() => setFeedbackOpen(true)} />
        {feedbackDialog}
      </MotionConfig>
    )
  }

  return (
    // Framer Motion animations in the public app follow the user's reduced-motion setting.
    <MotionConfig reducedMotion="user">
    <div className="flex h-screen w-screen overflow-hidden bg-[#F6F5EF] dark:bg-background">
      {/* Desktop sidebar (hidden on mobile) */}
      <div className="hidden md:flex h-full shrink-0">
        <PublicSidebar />
      </div>

      <div className="flex flex-1 flex-col overflow-hidden">
        <PublicHeader onOpenMobileNav={() => setMobileNavOpen(true)} />
        {/* The phone Ask page draws its own header inside <main>, so keep this banner from sitting above it. */}
        <div className={location.pathname === '/home/ask' ? 'max-md:hidden' : 'contents'}>
          <EmailLinkBanner />
        </div>
        <VerificationBanner />
        <TesterBanner />
        <AnveshanProgressBanner
          visible={showProgressBanner}
          percent={milestone ? getAnveshanMilestonePercent(milestone) : 0}
          remaining={milestone ? getAnveshanRemainingSubmissions(milestone) : []}
          onViewDetails={() => setMilestoneDetailsOpen(true)}
          onDismiss={() => setProgressBannerDismissed(true)}
        />
        <AnveshanAnswerTaskBanner
          visible={showAnswerTaskBanner}
          answered={milestone?.progress.answers ?? 0}
          required={milestone?.requirements.answers ?? 0}
          onStart={() => navigate(ANVESHAN_ANSWERS_ROUTE)}
          onDismiss={() => setAnswerTaskDismissed(true)}
        />
        <main className={cn('flex-1 overflow-y-auto p-4 sm:p-6 md:pb-6', user?.isAnveshanUser || isTabPage(location.pathname, false) || location.pathname === '/home/ask' ? 'pb-24' : 'pb-6')}>
          {/* Keyed by path so each page fades and rises in on navigation; query-only changes (tabs) do not replay it. */}
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, ease: 'easeOut' }}
          >
            <Outlet />
          </motion.div>
        </main>
      </div>

      <AnveshanMilestoneModal open={milestoneDetailsOpen} onOpenChange={setMilestoneDetailsOpen} data={milestone} />

      <LegalReconsentModal />

      {feedbackDialog}

      {/* Mobile bottom tab bar (hidden on desktop) */}
      <PublicBottomNav />

      {/* Mobile drawer (hamburger menu) */}
      <PublicMobileNav
        open={mobileNavOpen}
        onClose={() => setMobileNavOpen(false)}
      />
    </div>
    </MotionConfig>
  )
}
