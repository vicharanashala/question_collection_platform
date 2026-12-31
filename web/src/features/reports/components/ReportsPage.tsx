import { useState, useEffect, useCallback } from 'react'
import { reportsApi, getErrorMessage } from '@/services/api'
import { StatusPill, TagPill, formatShortDate } from '@/components/admin/AdminUi'
import { cn, formatNumber } from '@/lib/utils'
import { Search, Check, Send } from 'lucide-react'
import { toast } from 'sonner'
import type { Report } from '@/types'

type StatusTab = 'open' | 'in_progress' | 'resolved'

const CATEGORY_LABELS: Record<string, string> = {
  bug: 'App bug',
  payout_issue: 'Wallet',
  question_issue: 'Questions',
  abuse: 'Abuse',
  feature_request: 'Feature',
  other: 'Other',
}

function initials(name?: string | null): string {
  const src = (name || 'U').trim()
  const parts = src.split(/\s+/)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
}

function reportStatusPill(status: string) {
  if (status === 'resolved' || status === 'closed') {
    return <StatusPill variant="approved" label="Resolved" />
  }
  if (status === 'in_progress') {
    return <StatusPill variant="pending" label="In progress" />
  }
  return <StatusPill variant="pending" label="Open" />
}

function shortDateTime(iso?: string | null): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) + ', ' +
    d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true })
}

export default function ReportsPage() {
  const [statusTab, setStatusTab] = useState<StatusTab>('open')
  const [counts, setCounts] = useState({ open: 0, in_progress: 0, resolved: 0, closed: 0 })
  const [items, setItems] = useState<Report[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [detail, setDetail] = useState<Report | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [replyText, setReplyText] = useState('')
  const [sending, setSending] = useState(false)
  const [updatingStatus, setUpdatingStatus] = useState(false)

  const loadCounts = useCallback(() => {
    reportsApi.getCounts().then(setCounts).catch(() => { /* ignore */ })
  }, [])

  const loadList = useCallback(() => {
    setLoading(true)
    reportsApi
      .list({ status: statusTab, page: 1, limit: 40 })
      .then((res) => {
        setItems(res.items)
        setSelectedId((prev) => {
          if (prev && res.items.some((r) => r.id === prev)) return prev
          return res.items[0]?.id ?? null
        })
      })
      .catch((e) => toast.error(getErrorMessage(e, 'Failed to load reports')))
      .finally(() => setLoading(false))
  }, [statusTab])

  useEffect(() => {
    loadCounts()
  }, [loadCounts])

  useEffect(() => {
    loadList()
  }, [loadList])

  useEffect(() => {
    if (!selectedId) {
      setDetail(null)
      return
    }
    let cancelled = false
    setDetailLoading(true)
    reportsApi
      .get(selectedId)
      .then((res) => { if (!cancelled) setDetail(res) })
      .catch(() => { if (!cancelled) setDetail(null) })
      .finally(() => { if (!cancelled) setDetailLoading(false) })
    return () => { cancelled = true }
  }, [selectedId])

  const filteredItems = search.trim()
    ? items.filter((r) => {
        const q = search.toLowerCase()
        return (
          r.title?.toLowerCase().includes(q) ||
          r.user?.name?.toLowerCase().includes(q) ||
          r.id?.toLowerCase().includes(q)
        )
      })
    : items

  const handleMarkResolved = async () => {
    if (!detail) return
    const nextStatus = detail.status === 'resolved' || detail.status === 'closed' ? 'open' : 'resolved'
    setUpdatingStatus(true)
    try {
      await reportsApi.updateStatus(detail.id, nextStatus)
      toast.success(nextStatus === 'resolved' ? 'Ticket marked resolved' : 'Ticket reopened')
      loadCounts()
      loadList()
      const refreshed = await reportsApi.get(detail.id)
      setDetail(refreshed)
    } catch (e) {
      toast.error(getErrorMessage(e, 'Failed to update status'))
    } finally {
      setUpdatingStatus(false)
    }
  }

  const handleSendReply = async () => {
    if (!detail || !replyText.trim()) return
    setSending(true)
    try {
      await reportsApi.addReply(detail.id, replyText.trim())
      setReplyText('')
      toast.success('Reply sent to user')
      const refreshed = await reportsApi.get(detail.id)
      setDetail(refreshed)
    } catch (e) {
      toast.error(getErrorMessage(e, 'Failed to send reply'))
    } finally {
      setSending(false)
    }
  }

  const tabs: { key: StatusTab; label: string; count: number }[] = [
    { key: 'open', label: 'Open', count: counts.open },
    { key: 'in_progress', label: 'In progress', count: counts.in_progress },
    { key: 'resolved', label: 'Resolved', count: counts.resolved },
  ]

  const isResolved = detail?.status === 'resolved' || detail?.status === 'closed'

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[348px_minmax(0,1fr)]">
      {/* Left Column: Status Tabs + Search + Ticket Cards */}
      <div className="space-y-3">
        <div className="inline-flex w-full items-center rounded-[11px] bg-[#ECEBE3] p-1 gap-0.5">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusTab(tab.key)}
              className={cn(
                'flex flex-1 items-center justify-center gap-1.5 rounded-[8px] px-2.5 py-1.5 text-[12.5px] transition-all',
                statusTab === tab.key
                  ? 'bg-white font-semibold text-[#14201A] shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                  : 'font-medium text-[#55605A] hover:text-[#14201A]',
              )}
            >
              <span>{tab.label}</span>
              <span className="text-[11.5px] tabular-nums text-[#6B746E]">
                {formatNumber(tab.count)}
              </span>
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B746E]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search reports"
            className="h-9 w-full rounded-[10px] border border-[#DCE4DD] bg-white pl-9 pr-3 text-[13px] text-[#14201A] placeholder:text-[#8B958F] focus:border-[#00552F] focus:outline-none focus:ring-1 focus:ring-[#00552F]"
          />
        </div>

        <div className="max-h-[calc(100vh-250px)] space-y-2.5 overflow-y-auto pr-0.5">
          {loading ? (
            Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-[88px] animate-pulse rounded-[13px] border border-[#DCE4DD] bg-white" />
            ))
          ) : filteredItems.length === 0 ? (
            <div className="rounded-[13px] border border-[#DCE4DD] bg-white px-4 py-10 text-center text-[13px] text-[#6B746E]">
              No {statusTab.replace('_', ' ')} reports.
            </div>
          ) : (
            filteredItems.map((r) => {
              const active = selectedId === r.id
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setSelectedId(r.id)}
                  className={cn(
                    'w-full rounded-[13px] border p-3.5 text-left transition-all',
                    active
                      ? 'border-[#00552F] bg-[#EAF2EC]'
                      : 'border-[#E2E7E1] bg-white hover:border-[#C4D6CA]',
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="line-clamp-2 text-[13.5px] font-bold text-[#14201A] leading-snug">
                      {r.title}
                    </p>
                    {reportStatusPill(r.status)}
                  </div>
                  <div className="mt-2.5 flex items-center gap-2 text-[11.5px] text-[#6B746E]">
                    <TagPill className="text-[11px] bg-white/80">
                      {CATEGORY_LABELS[r.category] ?? r.category}
                    </TagPill>
                    <span className="truncate">
                      {r.user?.name || 'User'} · #{r.id.slice(-4).toUpperCase()}
                    </span>
                  </div>
                </button>
              )
            })
          )}
        </div>
      </div>

      {/* Right Column: Ticket Detail & Reply Desk */}
      <div className="rounded-[16px] border border-[#DCE4DD] bg-white p-6">
        {detailLoading ? (
          <div className="h-[360px] animate-pulse rounded-xl bg-[#F4F6F3]" />
        ) : !detail ? (
          <p className="py-20 text-center text-[13.5px] text-[#6B746E]">
            Select a ticket from the left to view details and reply.
          </p>
        ) : (
          <div className="space-y-5">
            {/* Header row */}
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[12px] text-[#6B746E]">
                  #T-{detail.id.slice(-4).toUpperCase()} · {CATEGORY_LABELS[detail.category] ?? detail.category} · submitted {formatShortDate(detail.createdAt)}
                </p>
                <h2 className="font-heading mt-1 text-[20px] font-bold text-[#14201A]">
                  {detail.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={handleMarkResolved}
                disabled={updatingStatus}
                className={cn(
                  'inline-flex h-9 items-center gap-1.5 rounded-[10px] border px-3.5 text-[13px] font-semibold transition-colors disabled:opacity-50',
                  isResolved
                    ? 'border-[#DCE4DD] bg-white text-[#14201A] hover:bg-[#F1F5EE]'
                    : 'border-[#DCE4DD] bg-white text-[#14201A] hover:bg-[#E6F4EC] hover:border-[#00552F] hover:text-[#00552F]',
                )}
              >
                <Check className="h-4 w-4" />
                {isResolved ? 'Reopen ticket' : 'Mark resolved'}
              </button>
            </div>

            {/* Reporter strip */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] bg-[#F4F3EC] px-4 py-3">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-[12px] font-bold text-[#14201A]">
                  {initials(detail.user?.name)}
                </div>
                <div>
                  <p className="text-[13.5px] font-semibold text-[#14201A]">
                    {detail.user?.name || 'User'}
                  </p>
                  <p className="text-[12px] text-[#6B746E]">
                    {detail.user?.mobileNumber || '—'}
                  </p>
                </div>
              </div>
              {detail.relatedEntityId && (
                <p className="text-[12px] text-[#55605A]">
                  Ref: <span className="font-semibold text-[#00552F] capitalize">{detail.relatedEntityType} · #{detail.relatedEntityId.slice(-6)}</span>
                </p>
              )}
            </div>

            {/* Conversation Thread */}
            <div className="space-y-3">
              {/* Original report message */}
              <div className="flex items-start gap-3">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F2B544] text-[11px] font-bold text-[#2B1D00]">
                  {initials(detail.user?.name)}
                </div>
                <div className="flex-1 rounded-[12px] border border-[#E6EBE5] bg-[#FAFBF9] px-4 py-3">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-[13px] font-semibold text-[#14201A]">
                      {detail.user?.name || 'User'}
                    </span>
                    <span className="text-[11.5px] text-[#6B746E]">
                      {shortDateTime(detail.createdAt)}
                    </span>
                  </div>
                  <p className="text-[13.5px] leading-relaxed text-[#3F4943] whitespace-pre-wrap">
                    {detail.description}
                  </p>
                </div>
              </div>

              {/* Replies */}
              {(detail.replies ?? []).map((reply) => (
                <div key={reply.id} className="flex items-start gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0C3D28] text-[11px] font-bold text-white">
                    {initials(reply.admin?.name || 'AD')}
                  </div>
                  <div className="flex-1 rounded-[12px] border border-[#E6EBE5] bg-white px-4 py-3">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-[13px] font-semibold text-[#14201A]">
                        {reply.admin?.name || 'Support team'}
                      </span>
                      <span className="text-[11.5px] text-[#6B746E]">
                        {shortDateTime(reply.createdAt)}
                      </span>
                    </div>
                    <p className="text-[13.5px] leading-relaxed text-[#3F4943] whitespace-pre-wrap">
                      {reply.message}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            {/* Reply Composer */}
            <div className="border-t border-[#EEF1EC] pt-4">
              <label className="mb-1.5 block text-[12.5px] font-semibold text-[#14201A]">
                Reply to user
              </label>
              <textarea
                rows={3}
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder="Write a reply…"
                className="w-full resize-none rounded-[10px] border border-[#DCE4DD] bg-white px-3 py-2.5 text-[13.5px] text-[#14201A] placeholder:text-[#8B958F] focus:border-[#00552F] focus:outline-none focus:ring-1 focus:ring-[#00552F]"
              />
              <div className="mt-3 flex justify-end">
                <button
                  type="button"
                  onClick={handleSendReply}
                  disabled={sending || !replyText.trim()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#00552F] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#004425] disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  {sending ? 'Sending…' : 'Send reply'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
