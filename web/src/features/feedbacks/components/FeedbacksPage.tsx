import { useState, useEffect, useCallback } from 'react'
import { feedbackApi, getErrorMessage } from '@/services/api'
import { InlineSelectPill, AdminPagination, relativeTimeShort } from '@/components/admin/AdminUi'
import { ExportMenu } from '@/shared/components/ExportMenu'
import { cn, formatNumber } from '@/lib/utils'
import { Star } from 'lucide-react'
import { exportDateTime, type ExportColumn } from '@/lib/exportData'
import type { AppFeedbackItem, AppFeedbackListResponse } from '@/types'

const STAR_VALUES = [5, 4, 3, 2, 1] as const
const PAGE_SIZE = 10

const FEEDBACK_EXPORT_COLUMNS: ExportColumn<AppFeedbackItem>[] = [
  { header: 'Id', value: (u) => u.id },
  { header: 'Name', value: (u) => u.user?.name },
  { header: 'Comment', value: (u) => u.comment },
  { header: 'Rating', value: (u) => u.rating },
  { header: 'Input Method', value: (u) => u.inputMethod },
  { header: 'Date Added', value: (u) => exportDateTime(u.createdAt) },
]

function initials(name?: string | null): string {
  const src = (name || 'U').trim()
  const parts = src.split(/\s+/)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
}

function Stars({ value }: { value: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((s) => (
        <Star
          key={s}
          className={cn(
            'h-3.5 w-3.5',
            s <= Math.round(value) ? 'fill-[#E4A216] text-[#E4A216]' : 'fill-transparent text-[#D6DDD7]',
          )}
        />
      ))}
    </span>
  )
}

export function FeedbacksPage() {
  const [data, setData] = useState<AppFeedbackListResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [page, setPage] = useState(1)
  const [ratingFilter, setRatingFilter] = useState('')
  const [inputFilter, setInputFilter] = useState('')

  const load = useCallback(() => {
    setLoading(true)
    setError('')
    feedbackApi
      .listAnveshanFeedback({
        page,
        limit: PAGE_SIZE,
        rating: ratingFilter ? Number(ratingFilter) : undefined,
        inputMethod: (inputFilter || undefined) as 'text' | 'voice' | undefined,
      })
      .then(setData)
      .catch((e) => setError(getErrorMessage(e, 'Failed to load feedback')))
      .finally(() => setLoading(false))
  }, [page, ratingFilter, inputFilter])

  useEffect(() => {
    load()
  }, [load])

  const summary = data?.summary
  const totalResp = summary?.total ?? 0
  const lowCount = (summary?.distribution[1] ?? 0) + (summary?.distribution[2] ?? 0)
  const lowPct = totalResp > 0 ? Math.round((lowCount / totalResp) * 100) : 0
  const voiceCount = (data?.items ?? []).filter((i) => i.inputMethod === 'voice').length
  const maxBar = Math.max(1, ...STAR_VALUES.map((v) => summary?.distribution[v] ?? 0))

  return (
    <div className="space-y-5">
      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
          <p className="text-[13px] text-[#55605A]">Average rating</p>
          <p className="font-heading mt-1.5 text-[28px] font-bold text-[#14201A] tabular-nums">
            {summary?.averageRating != null ? `${summary.averageRating.toFixed(1)} / 5` : '—'}
          </p>
          <p className="mt-1.5 text-[12px] text-[#6B746E]">
            from {formatNumber(totalResp)} responses
          </p>
        </div>
        <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
          <p className="text-[13px] text-[#55605A]">Total responses</p>
          <p className="font-heading mt-1.5 text-[28px] font-bold text-[#14201A] tabular-nums">
            {formatNumber(totalResp)}
          </p>
          <p className="mt-1.5 text-[12px] font-semibold text-[#00552F]">All time</p>
        </div>
        <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
          <p className="text-[13px] text-[#55605A]">Low ratings (1–2★)</p>
          <p className="font-heading mt-1.5 text-[28px] font-bold text-[#14201A] tabular-nums">
            {formatNumber(lowCount)}
          </p>
          <p className="mt-1.5 text-[12px] text-[#6B746E]">{lowPct}% of responses</p>
        </div>
        <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
          <p className="text-[13px] text-[#55605A]">Voice on this page</p>
          <p className="font-heading mt-1.5 text-[28px] font-bold text-[#14201A] tabular-nums">
            {voiceCount}
          </p>
          <p className="mt-1.5 text-[12px] text-[#6B746E]">spoken feedback</p>
        </div>
      </div>

      {/* Main 2-column Split */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[310px_minmax(0,1fr)]">
        {/* Left: Rating distribution */}
        <div className="rounded-[14px] border border-[#DCE4DD] bg-white p-5">
          <h3 className="font-heading text-[15px] font-bold text-[#14201A] mb-4">
            Rating distribution
          </h3>
          <div className="space-y-3">
            {STAR_VALUES.map((star) => {
              const count = summary?.distribution[star] ?? 0
              const pct = Math.max(count > 0 ? 4 : 0, Math.round((count / maxBar) * 100))
              const active = ratingFilter === String(star)
              return (
                <button
                  key={star}
                  type="button"
                  onClick={() => {
                    setRatingFilter(active ? '' : String(star))
                    setPage(1)
                  }}
                  className={cn(
                    'grid w-full grid-cols-[40px_1fr_44px] items-center gap-3 rounded-lg px-2 py-1.5 text-left transition-colors',
                    active ? 'bg-[#FDF3DC]' : 'hover:bg-[#FAFBF9]',
                  )}
                >
                  <span className="text-[13px] font-semibold text-[#14201A]">{star} ★</span>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#EDF1EB]">
                    <div
                      className="h-full rounded-full bg-[#E4A216] transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="text-right text-[13px] font-semibold text-[#14201A] tabular-nums">
                    {formatNumber(count)}
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Right: Latest feedback */}
        <div className="overflow-hidden rounded-[14px] border border-[#DCE4DD] bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
            <h3 className="font-heading text-[15px] font-bold text-[#14201A]">
              Latest feedback
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <InlineSelectPill
                prefix="Rating"
                value={ratingFilter}
                onChange={(v) => { setRatingFilter(v); setPage(1) }}
                ariaLabel="Filter by rating"
                options={[
                  { value: '', label: 'All' },
                  ...STAR_VALUES.map((s) => ({ value: String(s), label: `${s} ★` })),
                ]}
              />
              <InlineSelectPill
                prefix="Input"
                value={inputFilter}
                onChange={(v) => { setInputFilter(v); setPage(1) }}
                ariaLabel="Filter by input method"
                options={[
                  { value: '', label: 'All' },
                  { value: 'voice', label: 'Voice' },
                  { value: 'text', label: 'Text' },
                ]}
              />
              <ExportMenu
                name="app_feedback"
                columns={FEEDBACK_EXPORT_COLUMNS}
                disabled={!data || data.total === 0}
                fetchPage={(p, l) =>
                  feedbackApi.listAnveshanFeedback({
                    page: p,
                    limit: l,
                    rating: ratingFilter ? Number(ratingFilter) : undefined,
                    inputMethod: (inputFilter || undefined) as 'text' | 'voice' | undefined,
                  })
                }
              />
            </div>
          </div>

          <div className="border-t border-[#EEF1EC] divide-y divide-[#EEF1EC]">
            {loading ? (
              <div className="space-y-3 p-5">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-16 animate-pulse rounded-lg bg-[#EDF1EB]" />
                ))}
              </div>
            ) : error ? (
              <p className="px-5 py-12 text-center text-[13px] text-[#A3221B]">{error}</p>
            ) : !data || data.items.length === 0 ? (
              <p className="px-5 py-12 text-center text-[13px] text-[#6B746E]">
                No feedback matches your filters.
              </p>
            ) : (
              data.items.map((item) => (
                <div key={item.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F1F5EE] text-[12px] font-bold text-[#14201A]">
                        {initials(item.user?.name)}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-[13.5px] font-semibold text-[#14201A]">
                          {item.user?.name || 'User'}
                        </p>
                        <p className="text-[12px] text-[#6B746E] capitalize">
                          {item.inputMethod || 'text'} · {relativeTimeShort(item.createdAt)}
                        </p>
                      </div>
                    </div>
                    <Stars value={item.rating} />
                  </div>
                  {item.comment && (
                    <p className="mt-2.5 pl-12 text-[13.5px] leading-relaxed text-[#3F4943]">
                      {item.comment}
                    </p>
                  )}
                </div>
              ))
            )}
          </div>

          {data && data.total > PAGE_SIZE && (
            <AdminPagination
              page={page}
              totalPages={Math.max(1, Math.ceil(data.total / PAGE_SIZE))}
              total={data.total}
              limit={PAGE_SIZE}
              onPageChange={setPage}
            />
          )}
        </div>
      </div>
    </div>
  )
}
