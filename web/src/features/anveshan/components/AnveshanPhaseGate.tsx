import { useLocation, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { ExternalLink, LogIn, Mail, RotateCw } from "lucide-react";
import { Button } from "@/components/atoms/button";
import { Card } from "@/components/atoms/card";
import { BrandLogo } from "@/components/atoms/BrandLogo";
import { useAuth } from "@/stores/AuthContext";
import { ANVESHAN_PLATFORM_URL } from "@/config/public";
import { cn } from "@/lib/utils";
import { JOURNEY, JourneyStep, type PhaseStatus } from "@/features/anveshan/components/AnveshanJourney";
import { useTranslation } from 'react-i18next';

interface AnveshanPhaseGateState {
  currentPhase: string;
  requiredPhase: string;
  /** Question collection progress (0-100); the module phase counts as done only at 100. */
  questionProgressPercent?: number;
  /** Number the user signed in with, so "Check again" can prefill it. */
  mobileNumber?: string;
}

const DEFAULT_REQUIRED_PHASE = "module";
import { env } from "@/config/env";
const SUPPORT_EMAIL = env.supportEmail;
const ANVESHAN_LOGIN_PATH = "/login?isAnveshan=true";

// Finds a phase's position in the journey, tolerating case and singular or plural spellings.
function phaseIndex(phase: string | undefined): number {
  if (!phase) return -1;
  const key = phase.trim().toLowerCase();
  return JOURNEY.findIndex((p) => p.id === key || p.id === `${key}s` || `${p.id}s` === key);
}

// Status of a journey step relative to the candidate's current phase and the phase that unlocks the app.
function statusFor(index: number, currentIndex: number, requiredIndex: number): PhaseStatus {
  if (currentIndex >= 0 && index < currentIndex) return "done";
  if (index === currentIndex) return "current";
  return index === requiredIndex ? "unlock" : "upcoming";
}

// Colour of one segment in the progress bar under the percentage.
function segmentClass(status: PhaseStatus): string {
  if (status === "done") return "bg-primary";
  if (status === "current") return "bg-amber-500";
  if (status === "unlock") return "bg-primary/25";
  return "bg-muted";
}

/** Shown to Anveshan candidates who signed in before reaching the phase that unlocks this app. */
export function AnveshanPhaseGatePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { logout, isAuthenticated } = useAuth();
  const info = location.state as AnveshanPhaseGateState | null;

  const currentIndex = phaseIndex(info?.currentPhase);
  const requiredIndex = Math.max(phaseIndex(info?.requiredPhase ?? DEFAULT_REQUIRED_PHASE), 0);
  const requiredLabel = JOURNEY[requiredIndex].label;
  const questionPercent = Math.min(100, Math.max(0, info?.questionProgressPercent ?? 0));
  // Anveshan may already be past the module phase while the question collection is still unfinished.
  const isPastModule = currentIndex > requiredIndex;
  const moduleIncomplete = isPastModule && questionPercent < 100;
  const displayIndex = moduleIncomplete ? requiredIndex : currentIndex;
  const nextIndex = isPastModule ? (moduleIncomplete ? requiredIndex + 1 : currentIndex) : -1;
  const currentLabel = displayIndex >= 0 ? JOURNEY[displayIndex].label : null;
  const progressPercent = displayIndex >= 0 ? Math.round(((displayIndex + 1) / JOURNEY.length) * 100) : 0;
  const statuses = JOURNEY.map((_, i) => statusFor(i, displayIndex, requiredIndex));

  // Badge override: question collection % on the unfinished module, "Next" on the following phase.
  const badgeFor = (index: number): string | undefined => {
    if (moduleIncomplete && index === requiredIndex) return `${questionPercent}%`;
    return index === nextIndex ? "Next" : undefined;
  };

  // Re-checking needs a fresh sign-in (the phase is only verified with an OTP), so any session is
  // cleared and the user returns to the Anveshan login with their number already filled in.
  const checkAgain = () => {
    if (isAuthenticated) logout();
    navigate(ANVESHAN_LOGIN_PATH, { replace: true, state: info?.mobileNumber ? { mobileNumber: info.mobileNumber } : undefined });
  };

  const backToLogin = () => {
    if (isAuthenticated) logout();
    navigate(ANVESHAN_LOGIN_PATH, { replace: true });
  };

  const contactSupport = () => {
    if (!SUPPORT_EMAIL) return;
    window.location.href = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("Anveshan phase eligibility query")}`;
  };

  const actions = (
    <div className="space-y-2">
      <Button className="w-full gap-2" onClick={checkAgain}>
        <RotateCw className="h-4 w-4" aria-hidden="true" />
        {t('anveshanPhaseGate.checkAgain')}
      </Button>
      <Button variant="outline" className="w-full gap-2" asChild>
        <a href={ANVESHAN_PLATFORM_URL} target="_blank" rel="noopener noreferrer">
          Go to Anveshan
          <ExternalLink className="h-4 w-4" aria-hidden="true" />
          <span className="sr-only">{t('common.opensInNewTab')}</span>
        </a>
      </Button>
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 pt-1">
        <Button variant="link" size="sm" className="gap-1.5 text-muted-foreground" onClick={backToLogin}>
          <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
          {t('anveshanPhaseGate.backToLogin')}
        </Button>
        {SUPPORT_EMAIL && (
          <Button variant="link" size="sm" className="gap-1.5 text-muted-foreground" onClick={contactSupport}>
            <Mail className="h-3.5 w-3.5" aria-hidden="true" />
            {t('anveshanPhaseGate.contactSupport')}
          </Button>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background bg-[radial-gradient(ellipse_at_top,hsl(var(--primary)/0.12),transparent_60%)] px-4 py-8 sm:py-12">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: "easeOut" }}
        className="w-full max-w-md lg:max-w-4xl"
      >
        <div className="mb-5 flex items-center justify-center gap-2">
          <BrandLogo className="h-8 w-8" />
          <span className="text-sm font-bold text-foreground">{t('anveshanCompletionScreen.annadathaAnveshan')}</span>
        </div>

        <Card className="overflow-hidden rounded-2xl p-0 shadow-lg lg:grid lg:grid-cols-[0.9fr_1.1fr]">
          {/* Progress summary; actions sit here on desktop */}
          <div className="flex flex-col px-6 pb-6 pt-8 lg:border-r lg:border-border-subtle">
            <p className="text-xs font-semibold uppercase tracking-wider text-primary dark:text-emerald-400">{t('anveshanPhaseGate.towardsVerifiedAgricultureExpert')}</p>

            {currentLabel && (
              <>
                <div className="mt-3 flex items-end gap-3">
                  <span className="text-6xl font-extrabold leading-none text-primary dark:text-emerald-400">
                    {progressPercent}%
                  </span>
                  <span className="pb-1 text-sm text-muted-foreground">{t('anveshanPhaseGate.journeyComplete')}</span>
                </div>
                <div
                  className="mt-5 flex gap-1.5"
                  role="progressbar"
                  aria-label={t('anveshanPhaseGate.journeyProgress')}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={progressPercent}
                  aria-valuetext={`Step ${displayIndex + 1} of ${JOURNEY.length}`}
                >
                  {statuses.map((status, i) => (
                    <motion.span
                      key={JOURNEY[i].id}
                      className={cn("h-2 flex-1 origin-left rounded-full", segmentClass(status))}
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: 0.3, delay: 0.15 + i * 0.06, ease: "easeOut" }}
                    />
                  ))}
                </div>
              </>
            )}

            <h1 className="mt-6 text-xl font-bold text-foreground">{t('anveshanPhaseGate.youReAlmostThere')}</h1>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
              AnnaDatha unlocks at <strong className="text-foreground">{requiredLabel}</strong>.{" "}
              {moduleIncomplete ? (
                <>
                  Your <strong className="text-foreground">{requiredLabel}</strong> is {questionPercent}% complete on AnnaDatha.
                </>
              ) : currentLabel ? (
                <>
                  Finish <strong className="text-foreground">{currentLabel}</strong> on Anveshan, then check again.
                </>
              ) : (
                <>Continue on Anveshan, then check again.</>
              )}
            </p>

            <div className="mt-auto hidden pt-8 lg:block">{actions}</div>
          </div>

          {/* Journey list */}
          <section aria-label={t('anveshanComplete.journeyHeading')} className="px-5 pb-6 sm:px-6 lg:bg-surface-variant/20 lg:py-8">
            <ol className="space-y-2">
              {JOURNEY.map((phase, i) => (
                <JourneyStep key={phase.id} phase={phase} status={statuses[i]} badgeLabel={badgeFor(i)} />
              ))}
            </ol>
          </section>

          <div className="border-t border-border-subtle bg-surface-variant/30 px-5 py-5 lg:hidden">{actions}</div>
        </Card>
      </motion.div>
    </div>
  );
}
