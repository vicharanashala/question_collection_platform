import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/stores/AuthContext'
import type { AuthUser } from '@/types'
import { questionApi, getErrorMessage, parseQuestionRejected, type QuestionRejectionCategory } from '@/services/api'
import { storageApi } from '@/services/api/storage.service'
import { Button } from '@/components/atoms/button'
import { Textarea } from '@/components/atoms/textarea'
import { Loader2, Send, ArrowLeft, CheckCircle2, MapPin, Lock, Info, Flag, Globe, ChevronDown, Leaf, Check } from 'lucide-react'
import { toast } from 'sonner'
import { DOMAINS, SEASONS, MAX_QUESTION_CHARS, AGRI_ENTITY_TYPES } from '@/config/public'
import { AgriEntitySubmitForm } from '@/features/agri-entities/components/AgriEntitySubmitForm'
import { SubmissionTabPanel, SubmissionTypeTabs, parseSubmissionTab, useTabDirection, type SubmissionTab } from '@/features/agri-entities/components/SubmissionTypeTabs'
import { MicButton, DEFAULT_MAX_RECORDING_MS } from '@/shared/components/MicButton'
import { useLanguage } from '@/hooks/services/useLanguage'
import { LanguageSwitcher } from '@/shared/components/LanguageSwitcher'
import { cn } from '@/lib/utils'
import { CropPickerModal } from '@/shared/components/crop-picker-modal'
import { useCrops } from '@/hooks/api/auth/useCrops'
import { useDebouncedValue } from '@/hooks/ui/useDebouncedValue'
import {
  runOnDeviceValidation,
  cacheQuestionForDuplicateDetection,
  type AIValidationResult,
} from '@/utils/onDeviceAI'
import { QuestionRejectedDialog } from '@/features/questions/components/QuestionRejectedDialog'
import { DuplicateFoundDialog, type DuplicateInfo } from '@/features/questions/components/DuplicateFoundDialog'
import { QuestionSubmittedView } from '@/features/questions/components/QuestionSubmittedView'
import {
  getQuestionDraft,
  saveQuestionDraft,
  clearQuestionDraft,
} from '@/utils/questionDraft'
import { LocationCaptureModal, type SubmissionLocation } from '@/features/anveshan/components/LocationCapture'
import { AnveshanMilestoneData, AnveshanMilestoneModal, getAnveshanMilestonePercent } from '@/features/anveshan/components/AnveshMileStone'
import { Award } from "lucide-react";
import { anveshanProgressEmitter } from "@/events/anveshanProgressEvents";

// Server-derived fields from `questionApi.preview` — location/zone are locked
// to the user's profile (not user-editable), domain/season/crop seed the
// details-step form but remain adjustable before final submit.
interface PreviewMeta {
  state: string
  district: string
  block: string | null
  agroClimaticZone: string
  remainingToday: number | null
  dailyLimit: number | null
}

// ─── Crop Type picker modal ────────────────────────────────────────────────────
// Mirrors the mobile `Select` component's bottom-sheet behaviour for the
// `cropType` field on `QuestionPreviewScreen`: search-driven, alphabetised,
// single-select with an "Other (enter manually)" fallback so users whose crop
// isn't in the list can still submit. Module-scope so its identity is stable
// across renders (same rationale as MobileStage / OtpStage in PublicRegisterPage).


interface AskHeaderProps {
  step?: 1 | 2
  title: string
  subtitle: string
  onBack: () => void
  onReport?: () => void
  remainingToday?: number | null
  dailyLimit?: number | null
  atLimit: boolean
  user?: AuthUser | null
  setMilestoneModalOpen?: (open: boolean) => void
  milestonePercent?: number | null
}

interface MilestoneProgressButtonProps {
  percent: number
  onClick: () => void
}

// "My Progress" pill whose border fills clockwise with the overall milestone percentage.
function MilestoneProgressButton({ percent, onClick }: MilestoneProgressButtonProps) {
  const { t } = useTranslation()
  const clamped = Math.min(100, Math.max(0, percent))
  const fillColor = clamped >= 100 ? 'rgb(16 185 129)' : 'hsl(var(--primary))'

  return (
    <span
      className="inline-flex rounded-full p-[2px] transition-[background] duration-500"
      style={{ background: `conic-gradient(${fillColor} ${clamped}%, hsl(var(--border-subtle)) ${clamped}% 100%)` }}
    >
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={onClick}
        aria-label={t('anveshan.myProgressWithPercent', { percent: clamped })}
        className="gap-1.5 rounded-full bg-background hover:bg-surface-variant"
      >
        <Award className="h-4 w-4" aria-hidden="true" />
        {/* Label is hidden on phones to keep the header compact; the aria-label still names the button. */}
        <span className="hidden sm:inline">{t('anveshan.myProgress')}</span>
        <span className="tabular-nums text-text-secondary">{clamped}%</span>
      </Button>
    </span>
  )
}

/**
 * Shared header for both steps of the ask flow: back action, daily-limit chip,
 * page title and a two-step progress indicator.
 */
function AskHeader({ step, title, subtitle, onBack, onReport, remainingToday, dailyLimit, atLimit, user, setMilestoneModalOpen, milestonePercent }: AskHeaderProps) {
  const { t } = useTranslation()
  const steps = [
    { n: 1 as const, label: t('question.yourQuestion') },
    { n: 2 as const, label: t('additionalDetails') },
  ]

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <Button type="button" variant="ghost" size="sm" onClick={onBack} className="-ml-2 gap-1.5">
          <ArrowLeft className="h-4 w-4" />{t('common.back')}
        </Button>

        <div className="flex items-center gap-2">
          {onReport && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onReport}
              className="text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:text-rose-400 dark:hover:text-rose-300 dark:hover:bg-rose-950/50"
              aria-label={t('report.title')}
            >
              <Flag className="h-4 w-4 sm:mr-1.5" />
              <span className="hidden sm:inline-block">{t('report.title')}</span>
            </Button>
          )}
          {/* Anveshan users have no daily limit, so the "N of M left today" chip is hidden for them. */}
          {!user?.isAnveshanUser && remainingToday != null && dailyLimit != null && (
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold sm:text-xs ${
                atLimit
                  ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                  : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${atLimit ? 'bg-rose-500' : 'bg-emerald-500'}`} />
              {atLimit
                ? t('question.dailyLimitIndicator')
                : t('question.dailyLeftToday', { remaining: remainingToday, total: dailyLimit })}
            </span>
          )}

 {user?.isAnveshanUser && setMilestoneModalOpen && (
  <MilestoneProgressButton percent={milestonePercent ?? 0} onClick={() => setMilestoneModalOpen(true)} />
)}
        </div>
      </div>

      <div>
        <h1 className="text-lg font-bold text-foreground sm:text-xl">{title}</h1>
        <p className="mt-0.5 text-xs text-text-secondary sm:text-sm">{subtitle}</p>
      </div>

      {/* Progress — current step is marked by weight and an aria-current, not
          colour alone, and completed steps carry a check icon. Hidden on small
          screens to save vertical space. */}
      {step && <ol className="hidden items-center gap-3 sm:flex" aria-label={t('common.steps')}>
        {steps.map(({ n, label }) => {
          const done = n < step
          const current = n === step
          return (
            <li key={n} className="flex flex-1 items-center gap-2" aria-current={current ? 'step' : undefined}>
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold ${
                  done || current
                    ? 'border-emerald-500 bg-emerald-500 text-white'
                    : 'border-border-subtle bg-surface text-text-tertiary'
                }`}
              >
                {done ? <CheckCircle2 className="h-3.5 w-3.5" /> : n}
              </span>
              <span className={`truncate text-xs sm:text-sm ${current ? 'font-semibold text-foreground' : 'text-text-tertiary'}`}>
                {label}
              </span>
              {n === 1 && <span className={`h-px flex-1 ${done ? 'bg-emerald-500/50' : 'bg-border-subtle'}`} aria-hidden="true" />}
            </li>
          )
        })}
      </ol>}
    </div>
  )
}

const FONT_HEADING = "font-['Plus_Jakarta_Sans',system-ui,sans-serif]"

interface StatsState {
  remainingToday: number | null
  dailyLimit: number | null
}

export function PublicAskPage() {
  const navigate = useNavigate()
  const { t } = useTranslation()
  const { user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const showAgriTabs = user?.isAnveshanUser || ['admin', 'curator', 'super_admin'].includes(user?.role ?? '')
  const requestedTab = parseSubmissionTab(searchParams.get('tab'))
  const activeTab = showAgriTabs ? requestedTab : 'question'
  const tabDirection = useTabDirection(activeTab)

  // Keeps the selected tab in the URL so it survives refresh and can be linked to.
  function handleTabChange(tab: SubmissionTab) {
    setSearchParams(tab === 'question' ? {} : { tab }, { replace: true })
  }
  // ─── Two-step flow ─────────────────────────────────────────────────────────
  // Mirrors mobile's QuestionScreen → QuestionPreviewScreen split: the user
  // first writes their question text, then `questionApi.preview` classifies
  // it server-side (Gemma LLM) and returns suggested domain(s)/season/crop
  // plus profile-derived location, which seed the details step below instead
  // of the user picking everything from empty dropdowns.

  


  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewMeta, setPreviewMeta] = useState<PreviewMeta | null>(null)

  const [questionText, setQuestionText] = useState(getQuestionDraft)
  const [domains, setDomains] = useState<string[]>([])
  const [season, setSeason] = useState<string>('')
  const [cropType, setCropType] = useState('')
  const [cropPickerOpen, setCropPickerOpen] = useState(false)
  const crops = useCrops()
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [stats, setStats] = useState<StatsState | null>(null)
  const [duplicate, setDuplicate] = useState<DuplicateInfo | null>(null)
  const [rejection, setRejection] = useState<QuestionRejectionCategory | null>(null)
  const [languageOpen, setLanguageOpen] = useState(false)
  const { nativeName } = useLanguage()
  const [micStatus, setMicStatus] = useState<{ label: string; recording: boolean; busy: boolean } | null>(null)
  const [locationModalOpen, setLocationModalOpen] = useState(false)
  const [submissionLocation, setSubmissionLocation] = useState<SubmissionLocation | null>(null)
  const [audioData, setAudioData] = useState<{ blob: Blob; filename: string }[]>([])

  // Preview saves a rejected duplicate before any audio is uploaded, so the recordings are
  // uploaded afterwards and attached to that record. Never blocks the duplicate screen.
  async function attachAudioToDuplicate(questionId: string | undefined) {
    if (!questionId || audioData.length === 0) return
    const recordings = audioData
    try {
      const uploads = await Promise.all(
        recordings.map(data => storageApi.uploadAudio(data.blob, data.filename))
      )
      await questionApi.attachAudio(questionId, uploads.map(u => u.url))
    } catch (err) {
      console.warn('[PublicAskPage] could not attach audio to duplicate question:', err)
    }
  }

  const [milestoneModalOpen, setMilestoneModalOpen] = useState(false);
const [milestone, setMilestone] = useState<AnveshanMilestoneData | null>(null);
const [milestoneJustCompleted, setMilestoneJustCompleted] = useState(false);

const fetchMilestone = useCallback(() => {
  if (!user?.isAnveshanUser) return;
  questionApi.getMyAnveshanMilestone() // add this method to your api/client.ts
    .then((data: AnveshanMilestoneData) => {
      setMilestone((prev) => {
        if (!prev?.completed && data.completed) {
          setMilestoneJustCompleted(true);
        }
        return data;
      });
    })
    .catch(() => undefined);
}, [user?.isAnveshanUser]);

useEffect(() => {
  fetchMilestone();
}, [fetchMilestone]);

// Reloads the progress button after each successful question or crop/weed/pest/disease submission.
useEffect(() => anveshanProgressEmitter.on(fetchMilestone), [fetchMilestone]);

useEffect(() => {
  if (milestoneJustCompleted) {
    toast.success(
      t("anveshan.milestoneCompleteToast"),
      { duration: 6000 },
    );
    setMilestoneJustCompleted(false);
  }
}, [milestoneJustCompleted, t]);

  // Refreshes progress each time the modal opens, so new submissions from any tab are reflected.
  const openMilestoneModal = useCallback((open: boolean) => {
    if (open) fetchMilestone()
    setMilestoneModalOpen(open)
  }, [fetchMilestone])

  // Progress button props shared by every header on this page (question steps and crop/weed/pest/disease tabs).
  const milestoneHeaderProps = {
    user,
    setMilestoneModalOpen: openMilestoneModal,
    milestonePercent: milestone ? getAnveshanMilestonePercent(milestone) : null,
  }

  const milestoneModal = (
    <AnveshanMilestoneModal open={milestoneModalOpen} onOpenChange={setMilestoneModalOpen} data={milestone} />
  )

  const atLimit = stats != null && stats.remainingToday != null && stats.remainingToday <= 0

useEffect(() => {
  saveQuestionDraft(questionText)
}, [questionText])

useEffect(() => {
  if (!user?.isAnveshanUser && activeTab !== 'question') {
    setSearchParams({}, { replace: true })
  }
}, [user?.isAnveshanUser, activeTab, setSearchParams])



  // ─── On-device AI validation pipeline ─────────────────────────────────────
  // Debounced run of `runOnDeviceValidation` against the live question text.
  // Mirrors the mobile `QuestionScreen` behaviour: warn the user when their
  // text looks off-topic or duplicates a recent submission, block submit on
  // spam verdict.
  const debouncedQuestion = useDebouncedValue(questionText, 600)
  const [aiValidation, setAiValidation] = useState<AIValidationResult | null>(null)
  // Sequence counter prevents out-of-order results from clobbering the latest.
  const validationSeqRef = useRef(0)

  useEffect(() => {
    const text = debouncedQuestion.trim()
    if (text.length === 0) {
      setAiValidation(null)
      return
    }
    // Always run the pipeline, even for short input — `isLikelySpam` now
    // emits `onDeviceAI.spam.tooShort` for `< 3 words`, producing the
    // "Please describe your agriculture question in more detail." banner
    // that mobile shows. Mirrors `mobile/src/screens/Question/QuestionScreen.tsx`.
    const seq = ++validationSeqRef.current
    runOnDeviceValidation(text).then((r) => {
      if (seq !== validationSeqRef.current) return // stale response
      setAiValidation(r)
    })
  }, [debouncedQuestion])

  // Submit is hard-blocked when the AI flags the text as spam (incl. "too short").
  const blockedByAi = aiValidation?.verdict === 'fail'

  // ─── Stats (daily limit counter) ──────────────────────────────────────────
useEffect(() => {
  questionApi.getMyStats()
    .then((s) => setStats({
      remainingToday: (s as any).remainingToday ?? null,
      dailyLimit: (s as any).dailyLimit ?? null,
    }))
    .catch(() => { setStats({ remainingToday: 20, dailyLimit: 20 }) })
}, [])

  function toggleDomain(d: string) {
    setDomains((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]))
  }

  function resetAll() {
    setQuestionText('')
    setAudioData([])
    setDomains([])
    setSeason('')
    setCropType('')
    setPreviewMeta(null)
    setRejection(null)
  }

  // ─── Step 1 → Step 2: classify the question text server-side ─────────────
  // Mirrors mobile `QuestionScreen.handlePreview`: the raw text is sent to
  // `/questions/preview`, which runs an LLM classifier + profile lookup and
  // returns suggested domain(s)/season/crop/location. If the backend's
  // duplicate check matches an existing question it's saved as REJECTED
  // immediately and we show the duplicate screen instead of advancing.
  async function handleContinue(e: React.FormEvent) {
    e.preventDefault()
    // Details were already suggested on a previous press, so this press is the final submit.
    if (previewMeta) { await handleFinalSubmit(e); return }
    if (!questionText.trim()) { toast.error(t('question.enterQuestion')); return }
    if (questionText.length > MAX_QUESTION_CHARS) { toast.error(t('question.textTooLong', { max: MAX_QUESTION_CHARS })); return }
    if (atLimit) { toast.error(t('question.errors.dailyLimitReached')); return }
    if (!user?.state || !user?.district) { toast.error(t('question.errors.locationMissing')); return }
    // Hard block: AI flagged as spam. Don't waste a server round-trip.
    if (blockedByAi) { toast.error(t('question.errors.rewriteSpam')); return }

    setPreviewLoading(true)
    try {
      const res = await questionApi.preview({
        questionText: questionText.trim(),
        mediaType: 'none',
        mediaUrls: [],
      })
      if (res.duplicate?.isDuplicate) {
        void attachAudioToDuplicate(res.duplicate.questionId)
        setDuplicate({
          matchedQuestion: res.duplicate.matchedQuestion ?? '',
          matchedAnswer: res.duplicate.matchedAnswer,
          similarityScore: res.duplicate.similarityScore,
          matchedUserName: res.duplicate.matchedUserName,
        })
        questionApi.getMyStats()
  .then((s) => setStats({
    remainingToday: (s as any).remainingToday ?? null,
    dailyLimit: (s as any).dailyLimit ?? null,
  }))
  .catch(() => { setStats({ remainingToday: 20, dailyLimit: 20 }) })
        return
      }
      const meta: PreviewMeta = {
        state: res.state ?? user.state,
        district: res.district ?? user.district,
        block: res.block ?? user.block ?? null,
        agroClimaticZone: res.agroClimaticZone ?? '',
        remainingToday: res.remainingToday ?? stats?.remainingToday ?? null,
        dailyLimit: res.dailyLimit ?? stats?.dailyLimit ?? null,
      }
      setPreviewMeta(meta)
      // Suggestions only fill what the user left empty; their own choices are never overwritten.
      const userFilledAll = domains.length > 0 && !!season && !!cropType.trim()
      if (!domains.length) setDomains(res.domains ?? [])
      if (!season) setSeason(res.season || '')
      if (!cropType.trim()) setCropType(res.cropType ?? '')
      if (!userFilledAll) {
        toast.info(t('ask.reviewSuggested'))
        return
      }
      if (user.isAnveshanUser && !submissionLocation) {
        setLocationModalOpen(true)
        return
      }
      await performSubmit(undefined, meta)
    } catch (err) {
      const rejected = parseQuestionRejected(err)
      if (rejected) {
        setRejection(rejected.category)
        return
      }
      toast.error(getErrorMessage(err, t('question.submitFailed')))
    } finally {
      setPreviewLoading(false)
    }
  }

  // ─── Step 2: final submit ──────────────────────────────────────────────────
//   async function handleFinalSubmit(e: React.FormEvent) {
//     e.preventDefault()
//     if (!previewMeta) return
//     if (!questionText.trim()) { toast.error(t('question.enterQuestion')); return }
//     if (!domains.length) { toast.error(t('question.errors.pickDomain')); return }
//     if (!season) { toast.error(t('question.errors.pickSeason')); return }
//     if (!cropType.trim()) { toast.error(t('question.errors.enterCrop')); return }

//     setSubmitting(true)
//     try {
//       // ─── Duplicate pre-check (mirrors the step-1 Continue button) ─────────
//       // Run `questionApi.preview` *before* actually submitting so the user sees
//       // the duplicate warning screen without us hitting `/questions` first.
//       // Behaviour is symmetric with `handleContinue`: if the backend flags a
//       // duplicate, the question is saved as REJECTED server-side (counts
//       // against the daily limit) and we show the duplicate screen instead
//       // of advancing to the success state.
//       const previewRes = await questionApi.preview({
//         questionText: questionText.trim(),
//         mediaType: 'none',
//         mediaUrls: [],
//       })
//       if (previewRes.duplicate?.isDuplicate) {
//         setDuplicate({
//           matchedQuestion: previewRes.duplicate.matchedQuestion ?? '',
//           matchedAnswer: previewRes.duplicate.matchedAnswer,
//           similarityScore: previewRes.duplicate.similarityScore,
//           matchedUserName: previewRes.duplicate.matchedUserName,
//         })
//         // Refresh stats — the duplicate rejection consumed one of today's slots.
//       questionApi.getMyStats()
//     .then((s) => setStats({
//       remainingToday: (s as any).remainingToday ?? null,
//       dailyLimit: (s as any).dailyLimit ?? null,
//     }))
//     .catch(() => undefined)
//   return
      
//       }

//       // ─── No duplicate → proceed with the actual submission ─────────────────
//       const res = await questionApi.submitQuestion({
//         questionText: questionText.trim(),
//         domains,
//         season,
//         cropType: cropType.trim(),
//         state: previewMeta.state,
//         district: previewMeta.district,
//         block: previewMeta.block ?? undefined,
//         agroClimaticZone: previewMeta.agroClimaticZone || undefined,
//         mediaType: 'none',
//       })
//       if (res.duplicate?.isDuplicate) {
//         // Defensive: if the user edited the question text on step 2 (very
//         // unusual) and it now matches something the preview pass didn't see
//         // (e.g. a race against a freshly-approved question), surface the
//         // warning screen the same way.
//         setDuplicate({
//           matchedQuestion: res.duplicate.matchedQuestion ?? '',
//           matchedAnswer: res.duplicate.matchedAnswer,
//           similarityScore: res.duplicate.similarityScore,
//           matchedUserName: res.duplicate.matchedUserName,
//         })
//         return
//       }
//       toast.success(res.message || 'Question submitted!')
//       clearQuestionDraft()
//       // Cache the submitted question so future drafts are checked against it
//       // for near-duplicates (Levenshtein similarity ≥ 0.82). The submit
//       // endpoint returns either `{ id: string, status, message }` (current
//       // shape) or `{ id, question: { id }, ... }` (newer variants) — handle
//       // both without throwing.
//       const newId: string | undefined =
//         (res as any)?.id ?? (res as any)?.question?.id ?? undefined
//       cacheQuestionForDuplicateDetection(questionText.trim(), newId)
//       setSubmitted(true)
//       setSubmitted(true)
// questionApi.getMyStats()
//   .then((s) => setStats({
//     remainingToday: (s as any).remainingToday ?? null,
//     dailyLimit: (s as any).dailyLimit ?? null,
//   }))
//   .catch(() => undefined)
//     } catch (err) {
//       const rejected = parseQuestionRejected(err)
//       if (rejected) {
//         setRejection(rejected.category)
//         return
//       }
//       toast.error(getErrorMessage(err, t('question.submitFailed')))
//     } finally {
//       setSubmitting(false)
//     }
//   }

async function handleFinalSubmit(e: React.FormEvent) {
  console.log("Inside final submit...")
  e.preventDefault()
  if (!previewMeta) { toast.error(t('publicAskPage.somethigWenWrong')); return}
  if (!questionText.trim()) { toast.error(t('question.enterQuestion')); return }
  if (!domains.length) { toast.error(t('question.errors.pickDomain')); return }
  if (!season) { toast.error(t('question.errors.pickSeason')); return }
  if (!cropType.trim()) { toast.error(t('question.errors.enterCrop')); return }

  // Anveshan users must supply their current location on every submission.
  // If we don't have it yet, open the capture modal and stop here — it will
  // call performSubmit() itself once the user confirms.
  if (user?.isAnveshanUser && !submissionLocation) {
    console.log("inside this..")
    setLocationModalOpen(true)
    return
  }

  await performSubmit()
}

async function performSubmit(locationOverride?: SubmissionLocation, metaOverride?: PreviewMeta) {
  const meta = metaOverride ?? previewMeta
  if (!meta) return
  const location = locationOverride ?? submissionLocation
  console.log("inside perform submit...")
  setSubmitting(true)
  try {
    const previewRes = await questionApi.preview({
      questionText: questionText.trim(),
      mediaType: 'none',
      mediaUrls: [],
    })
    if (previewRes.duplicate?.isDuplicate) {
      void attachAudioToDuplicate(previewRes.duplicate.questionId)
      setDuplicate({
        matchedQuestion: previewRes.duplicate.matchedQuestion ?? '',
        matchedAnswer: previewRes.duplicate.matchedAnswer,
        similarityScore: previewRes.duplicate.similarityScore,
        matchedUserName: previewRes.duplicate.matchedUserName,
      })
      questionApi.getMyStats()
        .then((s) => setStats({
          remainingToday: (s as any).remainingToday ?? null,
          dailyLimit: (s as any).dailyLimit ?? null,
        }))
        .catch(() => undefined)
      return
    }

    let finalAudioUrls: string[] | undefined
    if (audioData.length > 0) {
      try {
        const uploads = await Promise.all(
          audioData.map(data => storageApi.uploadAudio(data.blob, data.filename))
        )
        finalAudioUrls = uploads.map(u => u.url)
      } catch (uploadErr) {
        console.warn('[PublicAskPage] audio archival failed:', uploadErr)
      }
    }

    const res = await questionApi.submitQuestion({
      questionText: questionText.trim(),
      domains,
      season,
      cropType: cropType.trim(),
      state: meta.state,
      district: meta.district,
      block: meta.block ?? undefined,
      agroClimaticZone: meta.agroClimaticZone || undefined,
      mediaType: 'none',
      audioUrls: finalAudioUrls,
      submissionLocation: location ?? undefined,
    })
    if (res.duplicate?.isDuplicate) {
      setDuplicate({
        matchedQuestion: res.duplicate.matchedQuestion ?? '',
        matchedAnswer: res.duplicate.matchedAnswer,
        similarityScore: res.duplicate.similarityScore,
        matchedUserName: res.duplicate.matchedUserName,
      })
      return
    }
    toast.success(res.message || 'Question submitted!')
    clearQuestionDraft()
    const newId: string | undefined =
      (res as any)?.id ?? (res as any)?.question?.id ?? undefined
    cacheQuestionForDuplicateDetection(questionText.trim(), newId)
    setSubmitted(true)
    setSubmissionLocation(null) // reset — the next submission asks fresh, per requirement
    questionApi.getMyStats()
      .then((s) => setStats({
        remainingToday: (s as any).remainingToday ?? null,
        dailyLimit: (s as any).dailyLimit ?? null,
      }))
      .catch(() => undefined)
  } catch (err) {
    const rejected = parseQuestionRejected(err)
    if (rejected) {
      setRejection(rejected.category)
      return
    }
    toast.error(getErrorMessage(err, t('question.submitFailed')))
  } finally {
    setSubmitting(false)
  }
}


  // Outcome dialogs render alongside every step so the user's form stays
  // visible behind them instead of being replaced by a full-page state.
  const dialogs = (
    <>
      <QuestionRejectedDialog
        category={rejection}
        questionText={questionText}
        onOpenChange={(open) => { if (!open) setRejection(null) }}
      />
      <DuplicateFoundDialog
        duplicate={duplicate}
        onOpenChange={(open) => { if (!open) setDuplicate(null) }}
        onTryAnother={() => { setDuplicate(null); resetAll() }}
        onBackHome={() => { setDuplicate(null); navigate('/home') }}
      />
    </>
  )

  // ─── Crop / Weed / Pest / Disease tabs ─────────────────────────────────────
if (activeTab !== 'question') {
    if (!user?.isAnveshanUser) {
      // Guarded above via useEffect, but render nothing while the redirect settles
      return null
    }
    const typeLabel = t(`agriEntity.tabs.${activeTab}`, AGRI_ENTITY_TYPES.find((type) => type.value === activeTab)?.label ?? '')
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <AskHeader
          title={t('agriEntity.title', { type: typeLabel })}
          subtitle={t('agriEntity.subtitle')}
          onBack={() => navigate(-1)}
          onReport={() => navigate('/home/reports')}
          atLimit={false}
          {...milestoneHeaderProps}
        />
        {user?.isAnveshanUser && (
  <SubmissionTypeTabs value={activeTab} onChange={handleTabChange} />
)}
        <SubmissionTabPanel tab={activeTab} direction={tabDirection}>
          <AgriEntitySubmitForm key={activeTab} type={activeTab} typeLabel={typeLabel} />
        </SubmissionTabPanel>
        {milestoneModal}
      </div>
    )
  }

  // ─── Question + details (single page, per the Figma "Ask a question" frames) ─
  const isAnveshan = !!user?.isAnveshanUser
  // After a successful submit the page shows the confirmation in place of the form.
  if (submitted) {
    return (
      <div className="mx-auto max-w-6xl pb-24 md:pb-6">
        <QuestionSubmittedView
          questionText={questionText}
          tags={[cropType, ...domains, season].filter(Boolean)}
          onAskAnother={() => { setSubmitted(false); resetAll() }}
          onViewSubmissions={() => { setSubmitted(false); resetAll(); navigate('/home/questions') }}
          onClose={() => { setSubmitted(false); resetAll(); navigate('/home') }}
        />
        {dialogs}
        {milestoneModal}
      </div>
    )
  }
  const maxMinutes = DEFAULT_MAX_RECORDING_MS / 60_000
  const locationText = [user?.block, user?.district, user?.state].filter(Boolean).join(', ')
  const submitDisabled = previewLoading || submitting || atLimit || blockedByAi || !questionText.trim()
  const showLimit = !isAnveshan && stats?.remainingToday != null && stats?.dailyLimit != null
  const used = showLimit ? Math.max(0, (stats!.dailyLimit as number) - (stats!.remainingToday as number)) : 0
  const usedPercent = showLimit && stats!.dailyLimit ? Math.min(100, (used / (stats!.dailyLimit as number)) * 100) : 0
  const micCaption = micStatus && (micStatus.recording || micStatus.busy) ? micStatus.label : null

  const chipBase = 'inline-flex h-10 items-center gap-1.5 rounded-full border px-4 text-sm transition-colors'
  const submitLabel = blockedByAi ? t('question.notRelevant') : t('ask.submit')
  const submitIcon = previewLoading || submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />

  return (
    <div className="mx-auto max-w-6xl pb-24 md:pb-6">
      {isAnveshan ? (
        <div className="mb-4 space-y-4">
          <AskHeader
            step={1}
            title={t('question.askQuestion')}
            subtitle={t('question.expertWillRespond')}
            onBack={() => navigate(-1)}
            onReport={() => navigate('/home/reports')}
            remainingToday={stats?.remainingToday}
            dailyLimit={stats?.dailyLimit}
            atLimit={atLimit}
            {...milestoneHeaderProps}
          />
          <SubmissionTypeTabs value={activeTab} onChange={handleTabChange} />
        </div>
      ) : (
        // Mobile header: back arrow, title and the daily-limit chip (the shared header is hidden here on small screens).
        <div className="-mx-4 -mt-4 mb-4 flex h-14 items-center gap-3 border-b border-border-subtle bg-[#F6F5EF] px-4 sm:-mx-6 sm:-mt-6 sm:px-6 md:hidden dark:bg-background">
          <button type="button" onClick={() => navigate(-1)} aria-label={t('common.back')} className="-ml-1 flex h-9 w-9 items-center justify-center rounded-full text-foreground hover:bg-surface-variant">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className={cn('min-w-0 flex-1 truncate text-xl font-bold text-foreground', FONT_HEADING)}>{t('nav.askQuestion')}</h1>
          {showLimit && (
            <span className="shrink-0 rounded-full bg-[#E3EFE5] px-3 py-1 text-xs font-bold text-primary dark:bg-primary/20">
              {t('ask.leftToday', { remaining: stats!.remainingToday, limit: stats!.dailyLimit })}
            </span>
          )}
        </div>
      )}

      <SubmissionTabPanel tab="question" direction={tabDirection}>
        <form onSubmit={handleContinue} className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="space-y-5 md:rounded-2xl md:border md:border-border-subtle md:bg-card md:p-8">
            {atLimit && (
              <div role="status" className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50/80 px-4 py-3 text-sm text-rose-800 dark:border-rose-900/40 dark:bg-rose-950/30 dark:text-rose-300">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
                <span>{t('question.errors.dailyLimitReached')}</span>
              </div>
            )}

            {/* Voice card */}
            <div className="flex flex-col items-center gap-3 overflow-hidden rounded-2xl border border-border-subtle bg-card p-6 text-center md:flex-row md:gap-5 md:border-dashed md:border-primary/40 md:bg-[#F1F7F2] md:p-5 md:text-left dark:md:bg-primary/10">
              <MicButton
                variant="bare"
                bareButtonClassName="h-24 w-24 md:h-16 md:w-16"
                disabled={atLimit || blockedByAi}
                onStatusChange={setMicStatus}
                onTranscribed={(text, blob, filename) => {
                  // Keep the recording so it is archived with the question on submit.
                  if (blob) setAudioData((prev) => [...prev, { blob, filename: filename ?? 'recording.webm' }])
                  setQuestionText((prev) => {
                    const base = prev.trim()
                    return base ? `${base} ${text}` : text
                  })
                  requestAnimationFrame(() => document.getElementById('q')?.focus())
                }}
              />
              <div className="min-w-0 flex-1">
                <p className={cn('text-base font-bold text-foreground', FONT_HEADING)}>
                  <span className="md:hidden">{t('ask.tapToSpeak')}</span>
                  <span className="hidden md:inline">{t('ask.speakTitle')}</span>
                </p>
                <p aria-live="polite" className="mt-0.5 text-sm text-text-secondary">
                  {micCaption ?? (
                    <>
                      <span className="md:hidden">{t('ask.upToMinutes', { minutes: maxMinutes })}</span>
                      <span className="hidden md:inline">{t('ask.speakHint', { minutes: maxMinutes })}</span>
                    </>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLanguageOpen(true)}
                aria-label={t('auth.selectLanguage')}
                className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full border border-border-subtle bg-card px-4 text-sm text-foreground transition-colors hover:bg-surface-variant"
              >
                <Globe className="h-4 w-4 text-text-secondary" />
                {nativeName}
                <ChevronDown className="h-3.5 w-3.5 text-text-secondary" />
              </button>
            </div>

            <div className="flex items-center gap-3 text-[13px] text-text-secondary">
              <span className="h-px flex-1 bg-border-subtle" />
              {t('ask.orTypeIt')}
              <span className="h-px flex-1 bg-border-subtle" />
            </div>

            {/* Question text */}
            <div>
              <label htmlFor="q" className="text-sm font-bold text-foreground">{t('ask.yourQuestion')}</label>
              <Textarea
                id="q"
                aria-describedby="q-hint q-count"
                required
                placeholder={t('question.questionExample')}
                value={questionText}
                onChange={(e) => setQuestionText(e.target.value)}
                rows={6}
                maxLength={MAX_QUESTION_CHARS}
                className="mt-2 min-h-[132px] resize-none rounded-xl bg-card text-[15px] leading-relaxed md:min-h-[152px]"
              />
              <div className="mt-2 flex items-start justify-between gap-4 text-[13px] text-text-secondary">
                <p id="q-hint">{t('ask.specificHint')}</p>
                <span
                  id="q-count"
                  className={cn('shrink-0 tabular-nums', questionText.length > MAX_QUESTION_CHARS - 50 && 'font-semibold text-amber-600')}
                >
                  {questionText.length} / {MAX_QUESTION_CHARS}
                </span>
              </div>
            </div>

            {/* Details */}
            <div className="md:border-t md:border-border-subtle md:pt-6">
              <h2 className={cn('text-lg font-bold text-foreground', FONT_HEADING)}>{t('ask.addDetails')}</h2>
              <p className="text-[13px] text-text-secondary md:text-sm">{t('ask.addDetailsHint')}</p>

              <div className="mt-5 grid gap-5 md:grid-cols-[1fr_1fr]">
                {/* Crop */}
                <div className="order-1">
                  <p className="mb-2 text-sm font-bold text-foreground">{t('ask.crop')}</p>
                  <button
                    id="crop"
                    type="button"
                    onClick={() => setCropPickerOpen(true)}
                    className="flex h-14 w-full items-center gap-3 rounded-xl border border-border-subtle bg-card px-4 text-left text-[15px] transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#E3EFE5] text-primary max-md:flex md:bg-transparent dark:bg-primary/20">
                      <Leaf className="h-4 w-4" />
                    </span>
                    <span className={cn('min-w-0 flex-1 truncate', cropType ? 'text-foreground' : 'text-text-tertiary')}>
                      {cropType || t('question.pickCrop')}
                    </span>
                    <span className="text-sm font-bold text-primary md:hidden">{t('ask.change')}</span>
                    <ChevronDown className="hidden h-4 w-4 text-text-secondary md:block" />
                  </button>
                </div>

                {/* Domain */}
                <div className="order-2 md:order-3 md:col-span-2">
                  <p className="mb-2 text-sm font-bold text-foreground">
                    {t('ask.domain')} <span className="font-normal text-text-secondary">· {t('ask.selectOneOrMore')}</span>
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {DOMAINS.map((d) => {
                      const selected = domains.includes(d.value)
                      return (
                        <button
                          key={d.value}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => toggleDomain(d.value)}
                          className={cn(
                            chipBase,
                            selected
                              ? 'border-primary bg-[#E3EFE5] font-medium text-primary dark:bg-primary/20'
                              : 'border-border-subtle bg-card text-foreground hover:border-primary/40',
                          )}
                        >
                          {selected && <Check className="h-3.5 w-3.5" />}
                          {d.label}
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Season */}
                <div className="order-3 md:order-2">
                  <p className="mb-2 text-sm font-bold text-foreground">{t('ask.season')}</p>
                  <div className="grid grid-cols-3 gap-2">
                    {SEASONS.map((sn) => {
                      const selected = season === sn.value
                      return (
                        <button
                          key={sn.value}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => setSeason(sn.value)}
                          className={cn(
                            'min-h-[52px] rounded-xl border px-2 text-sm transition-colors md:min-h-[52px]',
                            selected
                              ? 'border-primary bg-primary font-medium text-primary-foreground'
                              : 'border-border-subtle bg-card text-foreground hover:border-primary/40',
                          )}
                        >
                          {sn.label}
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Location (read-only, from the profile) */}
                <div className="order-4 md:col-span-2">
                  <p className="mb-2 text-sm font-bold text-foreground md:hidden">{t('ask.location')}</p>
                  <div className="flex items-center gap-3 rounded-xl bg-[#EFEDE4] px-4 py-3 dark:bg-surface-variant">
                    <MapPin className="h-4 w-4 shrink-0 text-text-secondary" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px] font-bold text-foreground">{locationText || '—'}</p>
                      <p className="text-[13px] text-text-secondary">
                        <span className="md:hidden">{t('ask.locationShort')}</span>
                        <span className="hidden md:inline">{t('ask.locationFromProfile')}</span>
                      </p>
                    </div>
                    <Lock className="h-4 w-4 shrink-0 text-text-secondary" />
                  </div>
                </div>
              </div>
            </div>

            {/* Mobile note */}
            <div className="flex items-start gap-2.5 rounded-xl bg-[#FFF6DD] px-4 py-3 text-[13px] text-[#6E4700] md:hidden dark:bg-amber-950/30 dark:text-amber-300">
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{t('ask.noEditAi')}</span>
            </div>

            {/* Desktop footer */}
            <div className="hidden items-center justify-between gap-4 border-t border-border-subtle pt-6 md:flex">
              <p className="flex items-center gap-2 text-[13px] text-[#6E4700] dark:text-amber-300">
                <Info className="h-4 w-4 shrink-0" />
                {t('ask.noEdit')}
              </p>
              <div className="flex items-center gap-3">
                <Button type="button" variant="outline" onClick={() => navigate(-1)} className="h-12 rounded-xl px-6 text-[15px] font-bold">
                  {t('common.cancel')}
                </Button>
                <Button type="submit" disabled={submitDisabled} className="h-12 gap-2 rounded-xl px-6 text-[15px] font-bold">
                  {submitIcon}
                  {submitLabel}
                </Button>
              </div>
            </div>
          </div>

          {/* Side panels (desktop) */}
          <aside className="hidden space-y-4 lg:block">
            {showLimit && (
              <div className="rounded-2xl bg-[#0B3B27] p-6 text-[#F1F5EE]">
                <p className="text-sm text-[#C4D6CA]">{t('ask.todaysLimit')}</p>
                <p className="mt-3 flex items-baseline gap-2">
                  <span className={cn('text-[44px] font-bold leading-none', FONT_HEADING)}>{stats!.remainingToday}</span>
                  <span className="text-[15px] text-[#C4D6CA]">{t('ask.ofLeft', { limit: stats!.dailyLimit })}</span>
                </p>
                <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/15">
                  <div className="h-full rounded-full bg-[#F2B544] transition-all duration-700" style={{ width: `${usedPercent}%` }} />
                </div>
                <p className="mt-3 text-sm text-[#C4D6CA]">{t('ask.resetsAtMidnight')}</p>
              </div>
            )}
            <div className="rounded-2xl border border-border-subtle bg-card p-6">
              <h3 className={cn('text-lg font-bold leading-snug text-foreground', FONT_HEADING)}>{t('ask.tipsTitle')}</h3>
              <ul className="mt-4 space-y-3 text-[15px] text-text-secondary">
                <li>{t('ask.tip1')}</li>
                <li>{t('ask.tip2')}</li>
                <li>{t('ask.tip3')}</li>
                <li>{t('ask.tip4')}</li>
              </ul>
            </div>
          </aside>

          {/* Mobile fixed submit bar */}
          <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border-subtle bg-white p-4 md:hidden dark:bg-surface">
            <Button type="submit" disabled={submitDisabled} className="h-12 w-full gap-2 rounded-xl text-base font-bold">
              {submitIcon}
              {submitLabel}
            </Button>
          </div>
        </form>
      </SubmissionTabPanel>

      <CropPickerModal
        open={cropPickerOpen}
        onOpenChange={setCropPickerOpen}
        selected={cropType ? [cropType] : []}
        onSelectionChange={(picked) => setCropType(picked[0] ?? '')}
        mode="single"
        title={t('question.cropType')}
        crops={crops}
      />
      <LocationCaptureModal
        open={locationModalOpen}
        onOpenChange={setLocationModalOpen}
        onConfirm={(loc) => {
          setSubmissionLocation(loc)
          setLocationModalOpen(false)
          performSubmit(loc) // pass directly — avoids waiting on the next render's state
        }}
      />
      <LanguageSwitcher open={languageOpen} onClose={() => setLanguageOpen(false)} />
      {dialogs}
      {milestoneModal}
    </div>
  )
}
