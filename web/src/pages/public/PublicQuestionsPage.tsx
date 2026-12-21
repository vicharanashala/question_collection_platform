import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/context/AuthContext'
import { questionApi, getErrorMessage } from '@/api/client'
import { Button } from '@/components/ui/button'
import { MessageCircleQuestion, MessageSquarePlus, Mic, Search } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { QuestionDetailModal } from '@/components/submissions/QuestionDetailModal'
import { SubmissionEmptyState, SubmissionListSkeleton } from '@/components/submissions/SubmissionListParts'
import { useRelativeTime } from '@/components/submissions/useRelativeTime'
import { SubmissionTypeTabs, parseSubmissionTab, type SubmissionTab } from '@/components/agri-entity/SubmissionTypeTabs'
import { AgriEntitySubmissionsList } from '@/components/agri-entity/AgriEntitySubmissionsList'
import { AGRI_ENTITY_TYPES } from '@/constants/public'
import type { Question } from '@/types'

const STATUS_TABS: { key: '' | 'pending' | 'approved' | 'rejected' | 'held' | 'moved_to_final'; labelKey: string }[] = [
  { key: '', labelKey: 'submissions.allStatus' },
  { key: 'pending', labelKey: 'submissions.pending' },
  { key: 'approved', labelKey: 'submissions.approved' },
  { key: 'rejected', labelKey: 'submissions.rejected' },
  { key: 'held', labelKey: 'submissions.held' },
  { key: 'moved_to_final', labelKey: 'submissions.published' },
]

const FONT_HEADING = "font-['Plus_Jakarta_Sans',system-ui,sans-serif]"

// Badge colours follow the Figma status pills.
const STATUS_STYLE: Record<string, string> = {
  pending: 'bg-[#FFF1C9] text-[#6E4700] dark:bg-amber-950/40 dark:text-amber-300',
  approved: 'bg-[#DCEFE0] text-[#00552F] dark:bg-emerald-950/40 dark:text-emerald-300',
  rejected: 'bg-[#FCE4E1] text-[#8A1C13] dark:bg-rose-950/40 dark:text-rose-300',
  held: 'bg-violet-100 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300',
  moved_to_final: 'bg-[#DCEFE0] text-[#00552F] dark:bg-emerald-950/40 dark:text-emerald-300',
  duplicate: 'bg-[#EFEDE4] text-[#3F4943] dark:bg-surface-variant dark:text-text-secondary',
}

function StatusPill({ status, label }: { status: string; label: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold', STATUS_STYLE[status] ?? STATUS_STYLE.pending)}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
      {label}
    </span>
  )
}

/** Map API status (pending/approved/rejected/held/moved_to_final) → i18n key. */
function statusLabelKey(s: string): string {
  switch (s) {
    case 'pending':         return 'submissions.pending'
    case 'approved':        return 'submissions.approved'
    case 'rejected':        return 'submissions.rejected'
    case 'held':            return 'submissions.held'
    case 'moved_to_final':  return 'submissions.published'
    case 'duplicate':       return 'mySubs.duplicate'
    default:                return 'submissions.pending'
  }
}

export function PublicQuestionsPage() {
  const navigate = useNavigate()
  const { t } = useTranslation()
  const { user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const showAgriTabs = user?.isAnveshanUser || ['admin', 'curator', 'super_admin'].includes(user?.role ?? '')
  const requestedTab = parseSubmissionTab(searchParams.get('tab'))
  const activeTab = showAgriTabs ? requestedTab : 'question'
  const typeLabel = activeTab === 'question'
    ? ''
    : t(`agriEntity.tabs.${activeTab}`, AGRI_ENTITY_TYPES.find((type) => type.value === activeTab)?.label ?? '')

  // Keeps the selected tab in the URL so it survives refresh and can be linked to.
  function handleTabChange(tab: SubmissionTab) {
    setSearchParams(tab === 'question' ? {} : { tab }, { replace: true })
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Title row. On md and above the shared header already shows the page title, so only the agri-entity submit button stays. */}
      <div className={cn('flex items-center justify-between gap-3', activeTab === 'question' && 'md:hidden')}>
        <div className="md:hidden">
          <h1 className={cn('text-2xl font-bold text-foreground', FONT_HEADING)}>{t('mySubs.title')}</h1>
          <p className="mt-0.5 text-[13px] text-text-secondary">{t('mySubs.subtitle')}</p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          {activeTab === 'question' ? (
            <Button onClick={() => navigate('/home/ask')} className="shrink-0 rounded-xl font-bold md:hidden" aria-label={t('nav.askQuestion')}>
              <MessageSquarePlus className="h-4 w-4 sm:hidden" />
              <span className="hidden sm:inline">{t('nav.askQuestion')}</span>
            </Button>
          ) : (
            <Button
              onClick={() => navigate(`/home/ask?tab=${activeTab}`)}
              className="shrink-0 rounded-xl font-bold"
              aria-label={t('agriEntity.submit', { type: typeLabel })}
            >
              <MessageSquarePlus className="h-4 w-4 sm:hidden" />
              <span className="hidden sm:inline">{t('agriEntity.submit', { type: typeLabel })}</span>
            </Button>
          )}
        </div>
      </div>

      <SubmissionTypeTabs value={activeTab} onChange={handleTabChange} />

      {activeTab === 'question' ? (
        <QuestionSubmissions />
      ) : (
        <AgriEntitySubmissionsList key={activeTab} type={activeTab} typeLabel={typeLabel} />
      )}
    </div>
  )
}

/** The signed-in user's questions, filterable by review status. */
function QuestionSubmissions() {
  const navigate = useNavigate()
  const { t } = useTranslation()
  const { user } = useAuth()
  // Anveshan users do not see review status (pending, approved, …), so the filter and badges are hidden.
  const hideStatus = !!user?.isAnveshanUser
  const formatDate = useRelativeTime()
  const [items, setItems] = useState<Question[]>([])
  const [loading, setLoading] = useState(true)
  const [status, setStatus] = useState<typeof STATUS_TABS[number]['key']>('')
  const [page, setPage] = useState(1)
  const limit = 20
  const [total, setTotal] = useState(0)
  const [query, setQuery] = useState('')
  const [counts, setCounts] = useState<Record<string, number>>({})
  // Selected question for the read-only detail dialog — null when closed.
  // Kept as `id` (not the full object) so the modal owns its own fetch / cache
  // and we never have to keep two copies of the question in sync.
  const [openQuestionId, setOpenQuestionId] = useState<string | null>(null)

  async function load() {
    setLoading(true)
    try {
      const res = await questionApi.listMyQuestions({ status: status || undefined, page, limit })
      setItems(res.items ?? [])
      setTotal(res.total ?? 0)
    } catch (err) {
      toast.error(getErrorMessage(err, t('submissions.loadError')))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [status, page])

  // Per-status totals for the filter chips (one lightweight request per status).
  useEffect(() => {
    if (hideStatus) return
    let alive = true
    Promise.allSettled(
      STATUS_TABS.map((s) => questionApi.listMyQuestions({ status: s.key || undefined, page: 1, limit: 1 })),
    ).then((results) => {
      if (!alive) return
      const next: Record<string, number> = {}
      results.forEach((r, i) => {
        if (r.status === 'fulfilled') next[STATUS_TABS[i].key] = r.value.total ?? 0
      })
      setCounts(next)
    })
    return () => { alive = false }
  }, [hideStatus])

  // The API has no text search, so this filters the questions on the current page.
  const needle = query.trim().toLowerCase()
  const visible = needle
    ? items.filter((q) =>
        [q.questionText, q.cropType, ...(q.domains ?? [])].some((v) => v?.toLowerCase().includes(needle)),
      )
    : items
  const pages = Math.max(1, Math.ceil(total / limit))
  const start = total === 0 ? 0 : (page - 1) * limit + 1
  const end = Math.min(page * limit, total)

  function statusKey(q: Question) {
    return q.duplicateFlag && q.status === 'rejected' ? 'duplicate' : q.status
  }

  function openRow(q: Question) {
    if (q.id) setOpenQuestionId(q.id)
  }

  return (
    <>
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        {!hideStatus ? (
          <div role="tablist" aria-label={t('submissions.allStatus')} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:px-6 md:mx-0 md:flex-wrap md:overflow-visible md:px-0 md:pb-0">
            {STATUS_TABS.map((s) => {
              const active = status === s.key
              const count = counts[s.key]
              return (
                <button
                  key={s.key || 'all'}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => { setStatus(s.key); setPage(1) }}
                  className={cn(
                    'inline-flex h-10 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-bold transition-colors',
                    active
                      ? 'border-[#14201A] bg-[#14201A] text-white dark:border-foreground dark:bg-foreground dark:text-background'
                      : 'border-border-subtle bg-card text-foreground hover:border-primary/40',
                  )}
                >
                  {s.key === '' ? t('mySubs.all') : t(s.labelKey)}
                  {count != null && <span className={cn('text-xs font-medium', active ? 'text-white/70 dark:text-background/70' : 'text-text-secondary')}>{count}</span>}
                </button>
              )
            })}
          </div>
        ) : <span />}
        <div className="relative md:w-[300px]">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('mySubs.search')}
            aria-label={t('mySubs.search')}
            className="h-11 w-full rounded-xl border border-border-subtle bg-card pl-10 pr-4 text-[15px] text-foreground placeholder:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          />
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border-subtle bg-card">
        {loading ? (
          <SubmissionListSkeleton />
        ) : visible.length === 0 ? (
          items.length === 0 ? (
            <SubmissionEmptyState
              icon={MessageCircleQuestion}
              title={t('common.noQuestionsFound')}
              description={t('submissions.emptyQuestionsHint')}
              actionLabel={t('common.askYourFirstQuestion')}
              onAction={() => navigate('/home/ask')}
            />
          ) : (
            <p className="py-12 text-center text-sm text-text-secondary">{t('mySubs.noMatches')}</p>
          )
        ) : (
          <>
            {/* Table header (md and above) */}
            <div className={cn(
              'hidden items-center gap-4 border-b border-border-subtle bg-[#F6F5EF]/60 px-5 py-3 text-xs font-bold uppercase tracking-wide text-text-secondary md:grid dark:bg-surface-variant/40',
              hideStatus ? 'md:grid-cols-[minmax(0,2.6fr)_1fr_1.3fr_1fr]' : 'md:grid-cols-[minmax(0,2.6fr)_1fr_1.3fr_1fr_1.2fr]',
            )}>
              <span>{t('mySubs.question')}</span>
              <span>{t('mySubs.crop')}</span>
              <span>{t('mySubs.domain')}</span>
              <span>{t('mySubs.submitted')}</span>
              {!hideStatus && <span>{t('mySubs.status')}</span>}
            </div>
            <ul className="divide-y divide-border-subtle">
              {visible.map((q) => {
                const key = statusKey(q)
                const isVoice = !!q.audioUrls?.length
                const reason = q.status === 'rejected' && q.rejectionReason ? q.rejectionReason : null
                const statusLabel = t(statusLabelKey(key))
                return (
                  <li key={q.id}>
                    <button
                      type="button"
                      onClick={() => openRow(q)}
                      className={cn(
                        'w-full px-4 py-4 text-left transition-colors hover:bg-surface-variant/40 focus-visible:bg-surface-variant/40 focus-visible:outline-none md:grid md:items-start md:gap-4 md:px-5',
                        hideStatus ? 'md:grid-cols-[minmax(0,2.6fr)_1fr_1.3fr_1fr]' : 'md:grid-cols-[minmax(0,2.6fr)_1fr_1.3fr_1fr_1.2fr]',
                      )}
                    >
                      <span className="block min-w-0">
                        <span className="line-clamp-2 text-[15px] leading-snug text-foreground">{q.questionText}</span>
                        {isVoice && (
                          <span className="mt-1.5 flex items-center gap-1.5 text-xs text-text-secondary">
                            <Mic className="h-3 w-3" aria-hidden="true" />
                            {t('mySubs.voice')}
                          </span>
                        )}
                        {reason && (
                          <span className="mt-1.5 block text-[13px] text-[#8A1C13] dark:text-rose-300">
                            <strong className="font-bold">{t('submissions.rejected')}:</strong> {reason}
                          </span>
                        )}
                        {/* Mobile meta row */}
                        <span className="mt-2 flex flex-wrap items-center gap-1.5 text-xs md:hidden">
                          {q.cropType && <span className="rounded-md bg-[#EFEDE4] px-2 py-0.5 text-[#3F4943] dark:bg-surface-variant dark:text-text-secondary">{q.cropType}</span>}
                          {q.domains?.[0] && <span className="max-w-[60%] truncate rounded-md bg-[#EFEDE4] px-2 py-0.5 text-[#3F4943] dark:bg-surface-variant dark:text-text-secondary">{q.domains[0]}</span>}
                          <span className="ml-auto text-text-tertiary">{formatDate(q.submittedAt)}</span>
                        </span>
                        {!hideStatus && <span className="mt-2 inline-flex md:hidden"><StatusPill status={key} label={statusLabel} /></span>}
                      </span>
                      <span className="hidden md:block">
                        {q.cropType && <span className="inline-block max-w-full truncate rounded-md bg-[#EFEDE4] px-2 py-1 text-xs text-[#3F4943] dark:bg-surface-variant dark:text-text-secondary">{q.cropType}</span>}
                      </span>
                      <span className="hidden md:block">
                        {q.domains?.[0] && <span className="inline-block max-w-full truncate rounded-md bg-[#EFEDE4] px-2 py-1 text-xs text-[#3F4943] dark:bg-surface-variant dark:text-text-secondary">{q.domains[0]}</span>}
                      </span>
                      <span className="hidden text-sm text-text-secondary md:block">{formatDate(q.submittedAt)}</span>
                      {!hideStatus && <span className="hidden md:block"><StatusPill status={key} label={statusLabel} /></span>}
                    </button>
                  </li>
                )
              })}
            </ul>
            <div className="flex items-center justify-between gap-3 border-t border-border-subtle px-4 py-4 md:px-5">
              <span className="text-sm text-text-secondary">{t('mySubs.showing', { start, end, total })}</span>
              <div className="flex items-center gap-2">
                <Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)} className="h-10 rounded-xl px-4 font-bold">
                  {t('mySubs.previous')}
                </Button>
                <Button variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)} className="h-10 rounded-xl px-4 font-bold">
                  {t('mySubs.next')}
                </Button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Read-only detail dialog — opens when a list row is clicked and closes
          when the user dismisses it (X button, Escape, or outside click). The
          dialog fetches its own question via `questionApi.getQuestion`. */}
      <QuestionDetailModal
        open={openQuestionId !== null}
        onOpenChange={(open) => { if (!open) setOpenQuestionId(null) }}
        questionId={openQuestionId}
      />
    </>
  )
}
