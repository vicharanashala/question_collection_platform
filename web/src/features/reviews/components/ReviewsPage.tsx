import { useState, useEffect, useRef, useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import { curatorApi, questionApi, getErrorMessage } from '@/services/api'
import {
  InlineSelectPill,
  TagPill,
  StatusPill,
  formatWaitHours,
  formatLocationShort,
  formatCategoryLabel,
  formatShortDate,
  languageName,
  hasAudioMedia,
  getAudioUrls,
  getImageUrls,
} from '@/components/admin/AdminUi'
import { TranslatableText } from '@/shared/components/TranslatableText'
import { cn, formatNumber } from '@/lib/utils'
import { Clock, Play, Pause, Copy } from 'lucide-react'
import { toast } from 'sonner'
import type { Question } from '@/types'

type ReviewAction = 'approve' | 'reject' | 'hold'

const QUICK_REASONS: Record<ReviewAction, string[]> = {
  reject: [
    'Not agriculture related',
    'Too vague',
    'Spam or abusive',
    'Personal information',
    'Market price query',
  ],
  approve: [
    'Clear crop context',
    'Actionable farming query',
    'Relevant to community',
    'Well-formed question',
  ],
  hold: [
    'Needs expert review',
    'Unclear crop variety',
    'Ambiguous symptoms',
    'Region-specific check',
  ],
}

const WAVEFORM_BARS = [
  14, 24, 18, 30, 12, 26, 20, 34, 16, 28, 22, 32, 14, 24, 18, 26, 30, 16, 22, 14, 28, 20, 18, 24, 12, 22, 16, 20,
]

function formatSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00'
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

function formatDomain(domain?: string): string {
  if (!domain) return '—'
  return domain.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

// ─── Inline Audio Player (matches AnnaDatha Figma design) ─────────────────────

function ReviewAudioPlayer({ src }: { src: string }) {
  const audioRef = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [current, setCurrent] = useState(0)
  const [duration, setDuration] = useState(0)

  useEffect(() => {
    setPlaying(false)
    setCurrent(0)
    setDuration(0)
  }, [src])

  const toggle = () => {
    const el = audioRef.current
    if (!el) return
    if (playing) {
      el.pause()
      setPlaying(false)
    } else {
      el.play().then(() => setPlaying(true)).catch(() => toast.error('Could not play audio'))
    }
  }

  const progress = duration > 0 ? current / duration : 0

  return (
    <div className="flex items-center gap-4 rounded-[12px] bg-[#F4F3EC] px-4 py-3">
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
        onTimeUpdate={(e) => setCurrent(e.currentTarget.currentTime)}
        onEnded={() => setPlaying(false)}
      />
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? 'Pause voice question' : 'Play voice question'}
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#00552F] text-white transition-colors hover:bg-[#004425]"
      >
        {playing ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
      </button>
      <div className="flex flex-1 items-center gap-[3px] h-9 overflow-hidden">
        {WAVEFORM_BARS.map((h, i) => {
          const active = i / WAVEFORM_BARS.length <= progress
          return (
            <span
              key={i}
              style={{ height: `${h}px` }}
              className={cn(
                'w-[3px] flex-1 max-w-[4px] rounded-full transition-colors',
                active ? 'bg-[#00552F]' : 'bg-[#C9D3CC]',
              )}
            />
          )
        })}
      </div>
      <span className="shrink-0 text-[12px] font-medium text-[#55605A] tabular-nums">
        {formatSeconds(current)} / {formatSeconds(duration)}
      </span>
    </div>
  )
}

// ─── Main 3-Column Review Queue ───────────────────────────────────────────────

interface DuplicateMatch {
  isDuplicate: boolean
  matchedQuestion?: string
  matchedAnswer?: string | null
  similarityScore?: number | null
  matchedUserName?: string | null
  matchedCrop?: string | null
  matchedStatus?: string | null
  matchedReviewedAt?: string | null
  matchedReviewerName?: string | null
}

export function ReviewsPage() {
  const [searchParams] = useSearchParams()
  const statusParam = searchParams.get('status') || ''
  const sortOrderParam = searchParams.get('sortOrder') || ''

  const [questions, setQuestions] = useState<Question[]>([])
  const [total, setTotal] = useState(0)
  const [oldestPendingHours, setOldestPendingHours] = useState(0)
  const [loading, setLoading] = useState(true)
  const [actionLoading, setActionLoading] = useState(false)

  // Filters
  const [domainFilter, setDomainFilter] = useState('')
  const [languageFilter, setLanguageFilter] = useState('')
  const [userTypeFilter, setUserTypeFilter] = useState('')
  const [filterOptions, setFilterOptions] = useState<{
    crops: string[]
    domains: string[]
    languages: string[]
  }>({ crops: [], domains: [], languages: [] })

  // Active item & decision panel
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [decision, setDecision] = useState<ReviewAction>('reject')
  const [selectedChip, setSelectedChip] = useState('')
  const [note, setNote] = useState('')
  const [selectedLang, setSelectedLang] = useState('')

  // Duplicate check state for selected item
  const [dupLoading, setDupLoading] = useState(false)
  const [duplicate, setDuplicate] = useState<DuplicateMatch | null>(null)
  const [dismissedDupIds, setDismissedDupIds] = useState<Set<string>>(new Set())

  const selectedIndex = questions.findIndex((q) => q.id === selectedId)
  const selectedQuestion = selectedIndex >= 0 ? questions[selectedIndex] : questions[0] ?? null

  useEffect(() => {
    questionApi
      .getFilterOptions()
      .then(setFilterOptions)
      .catch(() => { /* ignore */ })
  }, [])

  const loadQueue = useCallback(() => {
    setLoading(true)
    curatorApi
      .getReviewQueue({
        page: 1,
        limit: 40,
        status: statusParam ? [statusParam] : undefined,
        sortOrder: sortOrderParam || undefined,
        domain: domainFilter || undefined,
        language: languageFilter || undefined,
        userType: userTypeFilter || undefined,
      })
      .then((res) => {
        setQuestions(res.items as Question[])
        setTotal(res.total)
        setOldestPendingHours(res.oldestPendingHours ?? 0)
        setSelectedId((prev) => {
          if (prev && res.items.some((q) => q.id === prev)) return prev
          return res.items[0]?.id ?? null
        })
      })
      .catch((e) => toast.error(getErrorMessage(e, 'Failed to load review queue')))
      .finally(() => setLoading(false))
  }, [domainFilter, languageFilter, userTypeFilter, statusParam, sortOrderParam])

  useEffect(() => {
    loadQueue()
  }, [loadQueue])

  // Auto check duplicate for the currently active question
  useEffect(() => {
    if (!selectedQuestion) {
      setDuplicate(null)
      return
    }
    if (dismissedDupIds.has(selectedQuestion.id)) {
      setDuplicate(null)
      return
    }
    let cancelled = false
    setDupLoading(true)
    setDuplicate(null)
    curatorApi
      .checkDuplicate(selectedQuestion.id)
      .then((res) => {
        if (!cancelled && res.isDuplicate) setDuplicate(res)
      })
      .catch(() => { /* non-fatal */ })
      .finally(() => {
        if (!cancelled) setDupLoading(false)
      })
    return () => { cancelled = true }
  }, [selectedQuestion?.id, dismissedDupIds])

  const advanceToNext = useCallback(
    (removedId?: string) => {
      setNote('')
      setSelectedChip('')
      setSelectedLang('')
      setQuestions((prev) => {
        const list = removedId ? prev.filter((q) => q.id !== removedId) : prev
        if (list.length === 0) {
          setSelectedId(null)
          return list
        }
        if (removedId) {
          const oldIdx = prev.findIndex((q) => q.id === removedId)
          const next = list[Math.min(oldIdx, list.length - 1)]
          setSelectedId(next?.id ?? null)
        } else {
          const curIdx = list.findIndex((q) => q.id === selectedQuestion?.id)
          const next = list[(curIdx + 1) % list.length]
          setSelectedId(next?.id ?? null)
        }
        return list
      })
      if (removedId) setTotal((t) => Math.max(0, t - 1))
    },
    [selectedQuestion?.id],
  )

  const submitDecision = useCallback(
    async (actionOverride?: ReviewAction, reasonOverride?: string) => {
      if (!selectedQuestion || actionLoading) return
      const act = actionOverride ?? decision
      const finalReason = (reasonOverride ?? note.trim() ?? selectedChip).trim()

      if (act === 'reject' && !finalReason) {
        toast.error('Please pick a rejection reason or add a note')
        return
      }
      if (act === 'hold' && !finalReason) {
        toast.error('Please pick a hold reason or add a note')
        return
      }

      setActionLoading(true)
      try {
        const res = await curatorApi.reviewQuestion(selectedQuestion.id, {
          action: act,
          reason: finalReason || 'Approved by reviewer',
          ...(act === 'hold' ? { heldReason: finalReason } : {}),
        })
        if (act === 'approve') {
          toast.success(
            res?.rewardCredited != null
              ? `Approved — ₹${res.rewardCredited} credited`
              : 'Question approved',
          )
        } else if (act === 'reject') {
          toast.success('Question rejected')
        } else {
          toast.success('Question placed on hold')
        }
        advanceToNext(selectedQuestion.id)
      } catch (e) {
        toast.error(getErrorMessage(e, `Failed to ${act} question`))
      } finally {
        setActionLoading(false)
      }
    },
    [selectedQuestion, actionLoading, decision, note, selectedChip, advanceToNext],
  )

  const handleRejectAsDuplicate = useCallback(() => {
    if (!selectedQuestion) return
    submitDecision('reject', 'Duplicate of an existing approved question in the knowledge base')
  }, [selectedQuestion, submitDecision])

  // Keyboard shortcuts: A approve, R reject, H hold, D reject as duplicate
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return
      }
      if (e.metaKey || e.ctrlKey || e.altKey || !selectedQuestion) return
      const key = e.key.toLowerCase()
      if (key === 'a') {
        e.preventDefault()
        setDecision('approve')
        setSelectedChip('')
      } else if (key === 'r') {
        e.preventDefault()
        setDecision('reject')
        setSelectedChip('')
      } else if (key === 'h') {
        e.preventDefault()
        setDecision('hold')
        setSelectedChip('')
      } else if (key === 'd' && duplicate?.isDuplicate) {
        e.preventDefault()
        handleRejectAsDuplicate()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [selectedQuestion, duplicate, handleRejectAsDuplicate])

  const audioUrls = selectedQuestion ? getAudioUrls(selectedQuestion) : []
  const imageUrls = selectedQuestion ? getImageUrls(selectedQuestion) : []
  const queueBusy = total > 20 || oldestPendingHours >= 12

  return (
    <div className="space-y-4">
      {/* Top Filters + Queue Status Pill */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <InlineSelectPill
            prefix="Domain"
            value={domainFilter}
            onChange={setDomainFilter}
            ariaLabel="Filter queue by domain"
            options={[
              { value: '', label: 'All' },
              ...filterOptions.domains.map((d) => ({ value: d, label: formatDomain(d) })),
            ]}
          />
          <InlineSelectPill
            prefix="Language"
            value={languageFilter}
            onChange={setLanguageFilter}
            ariaLabel="Filter queue by language"
            options={[
              { value: '', label: 'All' },
              ...filterOptions.languages.map((l) => ({ value: l, label: languageName(l) })),
            ]}
          />
          <InlineSelectPill
            prefix="Type"
            value={userTypeFilter}
            onChange={setUserTypeFilter}
            ariaLabel="Filter queue by user type"
            options={[
              { value: '', label: 'All users' },
              { value: 'regular', label: 'Regular' },
              { value: 'anveshan', label: 'Anveshan' },
            ]}
          />
        </div>

        <div
          className={cn(
            'inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold',
            queueBusy
              ? 'bg-[#FDF3DC] text-[#6E4700]'
              : 'bg-[#E6F4EC] text-[#00552F]',
          )}
        >
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          <span>
            {total === 0
              ? 'Queue is clear · 0 waiting'
              : `${queueBusy ? 'Queue is busy' : 'Queue is manageable'} · ${formatNumber(total)} waiting${
                  oldestPendingHours > 0 ? ` · oldest ${oldestPendingHours}h` : ''
                }`}
          </span>
        </div>
      </div>

      {/* Main 3-Column Workspace */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[248px_minmax(0,1fr)_300px]">
          <div className="space-y-2.5">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-24 animate-pulse rounded-[14px] bg-white border border-[#DCE4DD]" />
            ))}
          </div>
          <div className="h-[420px] animate-pulse rounded-[16px] bg-white border border-[#DCE4DD]" />
          <div className="h-[420px] animate-pulse rounded-[16px] bg-white border border-[#DCE4DD]" />
        </div>
      ) : !selectedQuestion ? (
        <div className="rounded-[16px] border border-[#DCE4DD] bg-white px-6 py-20 text-center">
          <p className="font-heading text-[18px] font-bold text-[#14201A]">No questions in queue</p>
          <p className="mt-1 text-[13.5px] text-[#6B746E]">
            All matching questions have been reviewed. Try clearing filters or check back later.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[248px_minmax(0,1fr)_300px]">
          {/* Column 1: Queue List */}
          <div className="max-h-[calc(100vh-200px)] space-y-2.5 overflow-y-auto pr-1">
            {questions.map((q) => {
              const active = q.id === selectedQuestion.id
              const voice = hasAudioMedia(q)
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(q.id)
                    setSelectedLang('')
                    setSelectedChip('')
                    setNote('')
                  }}
                  className={cn(
                    'w-full rounded-[13px] border p-3.5 text-left transition-all',
                    active
                      ? 'border-[#00552F] bg-[#EAF2EC]'
                      : 'border-[#E2E7E1] bg-white hover:border-[#C4D6CA]',
                  )}
                >
                  <p className="line-clamp-2 text-[13px] font-medium leading-snug text-[#14201A]">
                    {q.questionText}
                  </p>
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    {q.cropType && (
                      <TagPill className="capitalize text-[11px] px-1.5 py-0.5 bg-white/80">
                        {q.cropType}
                      </TagPill>
                    )}
                    {voice && (
                      <TagPill className="text-[11px] px-1.5 py-0.5 bg-white/80">
                        Voice
                      </TagPill>
                    )}
                    {q.isAnveshan && (
                      <TagPill className="text-[11px] px-1.5 py-0.5 bg-[#E6F4EC] text-[#00552F]">
                        Anveshan
                      </TagPill>
                    )}
                  </div>
                  <p className="mt-2 truncate text-[11.5px] text-[#6B746E]">
                    {q.user?.name || 'User'} · {formatWaitHours(q.submittedAt)}
                  </p>
                </button>
              )
            })}
          </div>

          {/* Column 2: Active Question + Possible Duplicate */}
          <div className="space-y-4">
            {/* Active Question Card */}
            <div className="rounded-[16px] border border-[#DCE4DD] bg-white p-6">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#6B746E]">
                  Question you are reviewing · {(selectedIndex >= 0 ? selectedIndex : 0) + 1} of {formatNumber(total)}
                </p>
                {hasAudioMedia(selectedQuestion) && (
                  <TagPill className="text-[11.5px]">Voice question</TagPill>
                )}
              </div>

              <div className="font-heading text-[20px] sm:text-[22px] font-bold leading-[1.35] text-[#14201A]">
                <TranslatableText
                  text={selectedQuestion.questionText}
                  selectedLang={selectedLang}
                  onLangChange={setSelectedLang}
                  sourceLanguage={selectedQuestion.language ?? 'en'}
                  inline
                />
              </div>

              {audioUrls.length > 0 && (
                <div className="mt-5">
                  <ReviewAudioPlayer src={audioUrls[0]} />
                </div>
              )}

              {/* Metadata Grid */}
              <div className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-[#EEF1EC] pt-5 sm:grid-cols-3">
                <div>
                  <p className="text-[12px] text-[#6B746E]">Crop</p>
                  <p className="mt-0.5 text-[14px] font-bold text-[#14201A] capitalize">
                    {selectedQuestion.cropType || '—'}
                  </p>
                </div>
                <div>
                  <p className="text-[12px] text-[#6B746E]">Domain</p>
                  <p className="mt-0.5 text-[14px] font-bold text-[#14201A]">
                    {formatDomain(selectedQuestion.domains?.[0])}
                  </p>
                </div>
                <div>
                  <p className="text-[12px] text-[#6B746E]">Season</p>
                  <p className="mt-0.5 text-[14px] font-bold text-[#14201A] capitalize">
                    {selectedQuestion.season || '—'}
                  </p>
                </div>
                <div>
                  <p className="text-[12px] text-[#6B746E]">Language</p>
                  <p className="mt-0.5 text-[14px] font-bold text-[#14201A]">
                    {languageName(selectedQuestion.language)}
                  </p>
                </div>
                <div>
                  <p className="text-[12px] text-[#6B746E]">District</p>
                  <p className="mt-0.5 text-[14px] font-bold text-[#14201A]">
                    {formatLocationShort(selectedQuestion.district, selectedQuestion.state)}
                  </p>
                </div>
                <div>
                  <p className="text-[12px] text-[#6B746E]">User</p>
                  <p className="mt-0.5 text-[14px] font-bold text-[#14201A]">
                    {selectedQuestion.user?.name || '—'}
                    {selectedQuestion.user?.category
                      ? ` · ${formatCategoryLabel(selectedQuestion.user.category)}`
                      : ''}
                  </p>
                </div>
              </div>

              {/* Attached Images */}
              {imageUrls.length > 0 && (
                <div className="mt-5 flex flex-wrap gap-3">
                  {imageUrls.map((url, idx) => (
                    <a
                      key={url}
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group relative block h-24 w-28 overflow-hidden rounded-[10px] border border-[#DCE4DD] bg-[#E8ECE6]"
                    >
                      <img
                        src={url}
                        alt={`Attachment ${idx + 1}`}
                        className="h-full w-full object-cover transition-opacity group-hover:opacity-90"
                      />
                    </a>
                  ))}
                </div>
              )}
            </div>

            {/* Possible Duplicate Card */}
            {dupLoading && (
              <div className="rounded-[16px] border border-[#E6EBE5] bg-white px-5 py-4 text-[13px] text-[#6B746E]">
                Checking knowledge base for similar questions…
              </div>
            )}

            {duplicate?.isDuplicate && (
              <div className="rounded-[16px] border border-[#E9D39A] bg-white p-5">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h3 className="font-heading text-[15px] font-bold text-[#14201A]">
                    Possible duplicate found
                  </h3>
                  {duplicate.similarityScore != null && (
                    <span className="text-[12.5px] font-bold text-[#8A5A00]">
                      Similarity {Math.round(duplicate.similarityScore * 100)}%
                    </span>
                  )}
                </div>

                <div className="rounded-[12px] border border-[#F0E2BA] bg-[#FDF8EA] p-4">
                  <p className="text-[14px] font-medium leading-snug text-[#14201A]">
                    {duplicate.matchedQuestion}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px] text-[#6B746E]">
                    {duplicate.matchedCrop && (
                      <TagPill className="bg-white capitalize">{duplicate.matchedCrop}</TagPill>
                    )}
                    <StatusPill variant="approved" label="Approved" />
                    <span>
                      {duplicate.matchedReviewedAt
                        ? `Approved ${formatShortDate(duplicate.matchedReviewedAt)}`
                        : 'Approved'}
                      {duplicate.matchedReviewerName ? ` by ${duplicate.matchedReviewerName}` : ''}
                    </span>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleRejectAsDuplicate}
                    disabled={actionLoading}
                    className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-[#DCE4DD] bg-white px-3.5 text-[13px] font-semibold text-[#14201A] transition-colors hover:bg-[#FCEAE8] hover:border-[#F2C7C4] hover:text-[#A3221B] disabled:opacity-50"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Reject as duplicate
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDismissedDupIds((prev) => new Set(prev).add(selectedQuestion.id))
                    }
                    className="inline-flex h-9 items-center rounded-[10px] border border-[#DCE4DD] bg-white px-3.5 text-[13px] font-semibold text-[#14201A] transition-colors hover:bg-[#F1F5EE]"
                  >
                    Not a duplicate
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Column 3: Your Decision Panel */}
          <div className="rounded-[16px] border border-[#DCE4DD] bg-white p-5 lg:sticky lg:top-0">
            <h3 className="font-heading text-[16px] font-bold text-[#14201A] mb-3.5">
              Your decision
            </h3>

            {/* 3-way segmented decision buttons */}
            <div className="grid grid-cols-3 gap-2 mb-5">
              {(['approve', 'reject', 'hold'] as ReviewAction[]).map((act) => {
                const active = decision === act
                return (
                  <button
                    key={act}
                    type="button"
                    onClick={() => {
                      setDecision(act)
                      setSelectedChip('')
                    }}
                    className={cn(
                      'h-9 rounded-[10px] border text-[13px] font-semibold capitalize transition-colors',
                      !active && 'border-[#DCE4DD] bg-white text-[#14201A] hover:bg-[#F8F7F2]',
                      active && act === 'approve' && 'border-[#00552F] bg-[#E6F4EC] text-[#00552F]',
                      active && act === 'reject' && 'border-[#A3221B] bg-[#FCEAE8] text-[#A3221B]',
                      active && act === 'hold' && 'border-[#C98A09] bg-[#FDF3DC] text-[#6E4700]',
                    )}
                  >
                    {act}
                  </button>
                )
              })}
            </div>

            {/* Quick reasons */}
            <p className="mb-2 text-[12px] font-semibold text-[#14201A]">
              {decision === 'approve'
                ? 'Approval reason'
                : decision === 'hold'
                  ? 'Hold reason'
                  : 'Rejection reason'}{' '}
              <span className="font-normal text-[#6B746E]">(click to use)</span>
            </p>
            <div className="flex flex-wrap gap-1.5 mb-5">
              {QUICK_REASONS[decision].map((chip) => {
                const active = selectedChip === chip
                return (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => {
                      setSelectedChip(chip)
                      setNote(chip)
                    }}
                    className={cn(
                      'rounded-full border px-2.5 py-1 text-[12px] font-medium transition-colors',
                      !active && 'border-[#DCE4DD] bg-white text-[#3F4943] hover:bg-[#F1F5EE]',
                      active && decision === 'approve' && 'border-[#00552F] bg-[#E6F4EC] text-[#00552F]',
                      active && decision === 'reject' && 'border-[#A3221B] bg-[#FCEAE8] text-[#A3221B]',
                      active && decision === 'hold' && 'border-[#C98A09] bg-[#FDF3DC] text-[#6E4700]',
                    )}
                  >
                    {chip}
                  </button>
                )
              })}
            </div>

            {/* Note textarea */}
            <label
              htmlFor="review-decision-note"
              className="mb-1.5 block text-[12px] font-semibold text-[#14201A]"
            >
              Note to user <span className="font-normal text-[#6B746E]">(or write your own)</span>
            </label>
            <textarea
              id="review-decision-note"
              rows={4}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={
                decision === 'approve'
                  ? 'Optional feedback for the user…'
                  : decision === 'hold'
                    ? 'Explain what needs verification…'
                    : 'Tell the user why this question was rejected…'
              }
              className="mb-4 w-full resize-none rounded-[10px] border border-[#DCE4DD] bg-white px-3 py-2.5 text-[13px] text-[#14201A] placeholder:text-[#8B958F] focus:border-[#00552F] focus:outline-none focus:ring-1 focus:ring-[#00552F]"
            />

            {/* Primary CTA */}
            <button
              type="button"
              onClick={() => submitDecision()}
              disabled={actionLoading}
              className={cn(
                'h-10 w-full rounded-[10px] text-[13.5px] font-semibold text-white transition-colors disabled:opacity-60',
                decision === 'approve' && 'bg-[#00552F] hover:bg-[#004425]',
                decision === 'reject' && 'bg-[#A3221B] hover:bg-[#8A1C16]',
                decision === 'hold' && 'bg-[#B9770E] hover:bg-[#9C640B]',
              )}
            >
              {actionLoading
                ? 'Submitting…'
                : decision === 'approve'
                  ? 'Approve question'
                  : decision === 'hold'
                    ? 'Hold question'
                    : 'Reject question'}
            </button>

            <button
              type="button"
              onClick={() => advanceToNext()}
              disabled={actionLoading || questions.length <= 1}
              className="mt-2.5 h-10 w-full rounded-[10px] border border-[#DCE4DD] bg-white text-[13.5px] font-semibold text-[#14201A] transition-colors hover:bg-[#F1F5EE] disabled:opacity-50"
            >
              Skip for now
            </button>

            <p className="mt-3.5 text-center text-[11.5px] leading-relaxed text-[#6B746E]">
              Shortcuts: A approve · R reject · H hold · D duplicate
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
