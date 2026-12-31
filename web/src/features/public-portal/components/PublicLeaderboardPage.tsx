/**
 * Public Leaderboard page — laid out per Figma "Leaderboard – Web 1":
 * "Top farmers" podium, a "Your rank" card, and an "All participants" table.
 *
 * The API only returns name, rank and approved-question count, so the design's
 * district / rewards columns and the month toggle are left out.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Search, Loader2 } from 'lucide-react'
import { leaderboardApi, getErrorMessage } from '@/services/api'
import { Button } from '@/components/atoms/button'
import { cn } from '@/lib/utils'
import { useAuth } from '@/stores/AuthContext'
import { toast } from 'sonner'
import type { LeaderboardEntry } from '@/types'

const FONT_HEADING = "font-['Plus_Jakarta_Sans',system-ui,sans-serif]"
const FETCH_LIMIT = 100
const PAGE_SIZE = 7

function initials(name?: string): string {
  if (!name) return '?'
  const parts = name.trim().split(/\s+/)
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '?'
}

const BADGE: Record<number, string> = { 1: 'bg-[#F2B544] text-[#2B1D00]', 2: 'bg-[#C9CCC5] text-[#14201A]', 3: 'bg-[#D9A06A] text-[#2B1100]' }

function PodiumSlot({ entry, rank, avatar, base }: { entry?: LeaderboardEntry; rank: 1 | 2 | 3; avatar: string; base: string }) {
  const { t } = useTranslation()
  if (!entry) return <div className="flex-1" />
  return (
    <div className="flex min-w-0 flex-1 flex-col items-center justify-end">
      <div className="relative">
        <span className={cn('flex items-center justify-center rounded-full border-[3px] bg-[#F1F5EE] font-bold text-[#0B3B27]', rank === 1 ? 'border-[#F2B544]' : 'border-[#D9D4C2]', avatar, FONT_HEADING)}>
          {initials(entry.name)}
        </span>
        <span className={cn('absolute -bottom-2 left-1/2 flex h-5 w-5 -translate-x-1/2 items-center justify-center rounded-full text-[11px] font-bold', BADGE[rank])}>{rank}</span>
      </div>
      <p className={cn('mt-4 max-w-full truncate text-base font-bold text-white', FONT_HEADING)}>{entry.name}</p>
      <p className="text-xs text-[#C4D6CA]">{t('pagesUi.approvedCount', { count: entry.totalQuestions })}</p>
      <div className={cn('mt-3 w-full rounded-t-xl bg-white/10', base)} />
    </div>
  )
}

export function PublicLeaderboardPage(): ReactNode {
  const { t } = useTranslation()
  const [entries, setEntries] = useState<LeaderboardEntry[]>([])
  const [userRank, setUserRank] = useState<number | null>(null)
  const [userApproved, setUserApproved] = useState(0)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [mobileCount, setMobileCount] = useState(5)
  const { user } = useAuth()

  useEffect(() => {
    let alive = true
    leaderboardApi
      .getLeaderboard({ limit: FETCH_LIMIT, offset: 0 })
      .then((res) => {
        if (!alive) return
        setEntries(res.entries ?? [])
        setUserRank(res.userRank)
        setUserApproved(res.userTotalQuestions ?? 0)
        setTotal(res.total ?? 0)
      })
      .catch((e) => toast.error(getErrorMessage(e, t('leaderboard.loadError'))))
      .finally(() => alive && setLoading(false))
    return () => { alive = false }
  }, [t])

  const top3 = entries.slice(0, 3)
  const rest = useMemo(() => {
    const list = entries.slice(3)
    const q = query.trim().toLowerCase()
    return q ? list.filter((e) => e.name.toLowerCase().includes(q)) : list
  }, [entries, query])
  const pages = Math.max(1, Math.ceil(rest.length / PAGE_SIZE))
  const pageItems = rest.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
  const from = rest.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1
  const to = Math.min(page * PAGE_SIZE, rest.length)

  if (loading) {
    return <div className="flex items-center justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Phone layout: full-width podium, your row, then the list */}
      <div className="md:hidden">
        <section className="-mx-4 -mt-4 bg-[#0B3B27] px-4 pt-2 text-[#F1F5EE] sm:-mx-6 sm:-mt-6 sm:px-6">
          {top3.length === 0 ? (
            <p className="py-12 text-center text-sm text-[#C4D6CA]">{t('leaderboard.emptyTitle')}</p>
          ) : (
            <div className="flex items-end gap-3">
              <PodiumSlot entry={top3[1]} rank={2} avatar="h-16 w-16 text-lg" base="h-16" />
              <PodiumSlot entry={top3[0]} rank={1} avatar="h-20 w-20 text-xl" base="h-24" />
              <PodiumSlot entry={top3[2]} rank={3} avatar="h-16 w-16 text-lg" base="h-11" />
            </div>
          )}
        </section>

        {userRank != null && (
          <div className="mt-4 flex items-center gap-3 rounded-xl border-2 border-primary bg-[#E3EFE5] px-3 py-3 dark:bg-primary/15">
            <span className="w-10 text-sm font-bold text-text-secondary">#{userRank}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-bold text-foreground">{user?.name || t('pagesUi.you')}</span>
              <span className="block text-xs text-text-secondary">{t('pagesUi.approvedCount', { count: userApproved })}</span>
            </span>
            <span className="rounded bg-primary px-1.5 py-0.5 text-[10px] font-bold text-white">{t('pagesUi.you')}</span>
          </div>
        )}

        <div className="flex items-center justify-between gap-3 px-1 pb-2 pt-5 text-xs text-text-secondary">
          <span className="font-bold uppercase tracking-wide">{t('pagesUi.allParticipants')}</span>
          {total > 0 && <span>{t('pagesUi.competing', { count: total })}</span>}
        </div>
        <ul className="overflow-hidden rounded-2xl border border-border-subtle bg-card">
          {entries.slice(3, 3 + mobileCount).map((e) => (
            <li key={e.userId} className={cn('flex items-center gap-3 border-t border-border-subtle px-4 py-3 first:border-t-0', e.isCurrentUser && 'bg-[#E3EFE5] dark:bg-primary/15')}>
              <span className="w-9 text-sm font-bold text-text-secondary">#{e.rank}</span>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#EFEDE4] text-xs font-bold text-foreground dark:bg-surface-variant">{initials(e.name)}</span>
              <span className="min-w-0 flex-1 truncate text-[15px] font-bold text-foreground">{e.name}</span>
              <span className="text-[15px] font-bold tabular-nums text-foreground">{e.totalQuestions}</span>
            </li>
          ))}
        </ul>
        {entries.length > 3 + mobileCount && (
          <Button variant="outline" onClick={() => setMobileCount((n) => n + 5)} className="mt-4 h-12 w-full rounded-xl font-bold">{t('notifications.loadMore')}</Button>
        )}
      </div>

      <div className="hidden gap-5 md:grid lg:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
        <section className="overflow-hidden rounded-2xl bg-[#0B3B27] px-6 pt-6 text-[#F1F5EE]">
          <h2 className={cn('text-xl font-bold', FONT_HEADING)}>{t('pagesUi.topFarmers')}</h2>
          {top3.length === 0 ? (
            <p className="py-16 text-center text-sm text-[#C4D6CA]">{t('leaderboard.emptyTitle')}</p>
          ) : (
            <div className="mt-6 flex items-end gap-4">
              <PodiumSlot entry={top3[1]} rank={2} avatar="h-[72px] w-[72px] text-xl" base="h-20" />
              <PodiumSlot entry={top3[0]} rank={1} avatar="h-[88px] w-[88px] text-2xl" base="h-32" />
              <PodiumSlot entry={top3[2]} rank={3} avatar="h-[72px] w-[72px] text-xl" base="h-14" />
            </div>
          )}
        </section>

        <section className="flex flex-col rounded-2xl border-2 border-primary bg-card p-6">
          <p className="text-sm font-bold text-text-secondary">{t('pagesUi.yourRank')}</p>
          <p className="mt-3 flex items-baseline gap-2">
            <span className={cn('text-[52px] font-bold leading-none text-primary', FONT_HEADING)}>{userRank == null ? '—' : `#${userRank}`}</span>
            {total > 0 && <span className="text-sm text-text-secondary">{t('pagesUi.ofTotal', { count: total })}</span>}
          </p>
          <div className="mt-5">
            <p className="text-xs text-text-secondary">{t('pagesUi.approved')}</p>
            <p className={cn('text-xl font-bold text-foreground', FONT_HEADING)}>{userApproved}</p>
          </div>
        </section>
      </div>

      <section className="overflow-hidden rounded-2xl border border-border-subtle bg-card max-md:hidden">
        <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <h2 className={cn('text-xl font-bold text-foreground', FONT_HEADING)}>{t('pagesUi.allParticipants')}</h2>
          <label className="relative block w-full sm:w-80">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary" />
            <input
              value={query}
              onChange={(e) => { setQuery(e.target.value); setPage(1) }}
              placeholder={t('pagesUi.searchFarmers')}
              className="h-11 w-full rounded-xl border border-border bg-card pl-10 pr-3 text-sm text-foreground outline-none focus:border-primary"
            />
          </label>
        </div>

        <div className="hidden grid-cols-[80px_1fr_120px] gap-4 border-y border-border-subtle bg-[#F6F5EF]/60 px-5 py-3 text-xs font-bold uppercase tracking-wide text-text-secondary sm:grid dark:bg-surface-variant/40">
          <span>{t('pagesUi.colRank')}</span>
          <span>{t('pagesUi.colFarmer')}</span>
          <span className="text-right">{t('pagesUi.colApproved')}</span>
        </div>
        {pageItems.length === 0 ? (
          <p className="border-t border-border-subtle py-10 text-center text-sm text-text-secondary">{t('leaderboard.emptyTitle')}</p>
        ) : (
          <ul>
            {pageItems.map((e) => (
              <li
                key={e.userId}
                className={cn(
                  'grid grid-cols-[48px_1fr_auto] items-center gap-4 border-t border-border-subtle px-5 py-3.5 sm:grid-cols-[80px_1fr_120px]',
                  e.isCurrentUser && 'bg-[#E3EFE5] dark:bg-primary/15',
                )}
              >
                <span className="text-sm font-bold text-text-secondary">#{e.rank}</span>
                <span className="flex min-w-0 items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#EFEDE4] text-xs font-bold text-foreground dark:bg-surface-variant">{initials(e.name)}</span>
                  <span className="truncate text-[15px] font-bold text-foreground">{e.name}</span>
                  {e.isCurrentUser && <span className="shrink-0 rounded bg-primary px-1.5 py-0.5 text-[10px] font-bold text-white">{t('pagesUi.you')}</span>}
                </span>
                <span className="text-right text-[15px] font-bold tabular-nums text-foreground">{e.totalQuestions}</span>
              </li>
            ))}
          </ul>
        )}

        <div className="flex items-center justify-between gap-3 border-t border-border-subtle px-5 py-4">
          <span className="text-sm text-text-secondary">
            {rest.length > 0 ? t('walletUi.showing', { start: from, end: to, total: rest.length }) : ''}
          </span>
          <div className="flex gap-2">
            <Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)} className="h-10 rounded-xl px-4 font-bold">{t('walletUi.previous')}</Button>
            <Button variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)} className="h-10 rounded-xl px-4 font-bold">{t('walletUi.nextPage')}</Button>
          </div>
        </div>
      </section>
    </div>
  )
}

export default PublicLeaderboardPage
