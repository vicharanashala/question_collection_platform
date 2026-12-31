import { useState, useEffect, useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import { agriEntityApi, getErrorMessage } from '@/services/api'
import { useDebouncedValue } from '@/hooks/ui/useDebouncedValue'
import {
  StatusPill,
  TagPill,
  InlineSelectPill,
  AdminPagination,
  formatLocationShort,
} from '@/components/admin/AdminUi'
import { AgriEntityDetailModal } from '@/features/agri-entities/components/AgriEntityDetailModal'
import { cn, formatNumber } from '@/lib/utils'
import { Search, Download } from 'lucide-react'
import { toast } from 'sonner'
import type { AgriEntityStatus, AgriEntitySubmission, AgriEntityType } from '@/types'

type TypeTab = '' | AgriEntityType

const TYPE_LABEL: Record<string, string> = {
  crop: 'Crop',
  weed: 'Weed',
  pest: 'Pest',
  disease: 'Disease',
}

const STATUS_OPTIONS = [
  { value: '', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
]

function entityStatusPill(status: string) {
  if (status === 'approved') return <StatusPill variant="approved" label="Approved" />
  if (status === 'rejected') return <StatusPill variant="rejected" label="Rejected" />
  return <StatusPill variant="pending" label="Pending review" />
}

export function AgriEntitiesPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const initialTab = (searchParams.get('tab') ?? '') as TypeTab

  const [typeTab, setTypeTab] = useState<TypeTab>(
    ['crop', 'weed', 'pest', 'disease'].includes(initialTab) ? initialTab : '',
  )
  const [statusFilter, setStatusFilter] = useState<'' | AgriEntityStatus>('')
  const [search, setSearch] = useState('')
  const [items, setItems] = useState<AgriEntitySubmission[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState(false)
  const [selected, setSelected] = useState<AgriEntitySubmission | null>(null)
  const [counts, setCounts] = useState({ all: 0, crop: 0, weed: 0, pest: 0, disease: 0 })

  const limit = 8
  const debouncedSearch = useDebouncedValue(search, 300)

  const loadCounts = useCallback(() => {
    agriEntityApi
      .getAllCounts({ status: statusFilter || undefined })
      .then(setCounts)
      .catch(() => { /* ignore */ })
  }, [statusFilter])

  useEffect(() => {
    loadCounts()
  }, [loadCounts])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    agriEntityApi
      .listAll({
        page,
        limit,
        type: typeTab || undefined,
        status: statusFilter || undefined,
      })
      .then((res) => {
        if (!cancelled) {
          setItems(res.items)
          setTotal(res.total)
        }
      })
      .catch((e) => {
        if (!cancelled) toast.error(getErrorMessage(e, 'Failed to load agri entities'))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [page, typeTab, statusFilter])

  const filteredItems = debouncedSearch.trim()
    ? items.filter((item) => {
        const q = debouncedSearch.toLowerCase()
        return (
          item.localName?.toLowerCase().includes(q) ||
          item.englishName?.toLowerCase().includes(q) ||
          item.botanicalName?.toLowerCase().includes(q) ||
          item.submitter?.name?.toLowerCase().includes(q)
        )
      })
    : items

  const totalPages = Math.max(1, Math.ceil(total / limit))

  const handleTab = (next: TypeTab) => {
    setTypeTab(next)
    setPage(1)
    if (next) setSearchParams({ tab: next }, { replace: true })
    else setSearchParams({}, { replace: true })
  }

  const handleExport = async () => {
    setExporting(true)
    try {
      await agriEntityApi.exportAnveshan({
        type: typeTab || undefined,
        status: statusFilter || undefined,
      })
      toast.success('Export downloaded')
    } catch (e) {
      toast.error(getErrorMessage(e, 'Export failed'))
    } finally {
      setExporting(false)
    }
  }

  const tabs: { key: TypeTab; label: string; count: number }[] = [
    { key: '', label: 'All', count: counts.all },
    { key: 'crop', label: 'Crops', count: counts.crop },
    { key: 'weed', label: 'Weeds', count: counts.weed },
    { key: 'pest', label: 'Pests', count: counts.pest },
    { key: 'disease', label: 'Diseases', count: counts.disease },
  ]

  return (
    <div className="space-y-5">
      {/* Top Toolbar: Segmented tabs + Search / Status / Export */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center rounded-[11px] bg-[#ECEBE3] p-1 gap-0.5">
          {tabs.map((tab) => (
            <button
              key={tab.key || 'all'}
              type="button"
              onClick={() => handleTab(tab.key)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-[8px] px-3.5 py-1.5 text-[13px] transition-all',
                typeTab === tab.key
                  ? 'bg-white font-semibold text-[#14201A] shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                  : 'font-medium text-[#55605A] hover:text-[#14201A]',
              )}
            >
              <span>{tab.label}</span>
              <span
                className={cn(
                  'tabular-nums text-[12px]',
                  typeTab === tab.key ? 'font-bold text-[#14201A]' : 'font-normal text-[#6B746E]',
                )}
              >
                {formatNumber(tab.count)}
              </span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative w-full min-w-[200px] sm:w-[250px]">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B746E]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Local, English or botanical name"
              className="h-9 w-full rounded-[10px] border border-[#DCE4DD] bg-white pl-9 pr-3 text-[13px] text-[#14201A] placeholder:text-[#8B958F] focus:border-[#00552F] focus:outline-none focus:ring-1 focus:ring-[#00552F]"
            />
          </div>

          <InlineSelectPill
            prefix="Status"
            value={statusFilter}
            onChange={(v) => { setStatusFilter(v as '' | AgriEntityStatus); setPage(1) }}
            options={STATUS_OPTIONS}
            ariaLabel="Filter by status"
          />

          <button
            type="button"
            onClick={handleExport}
            disabled={exporting || total === 0}
            className="inline-flex h-9 items-center gap-2 rounded-[10px] border border-[#DCE4DD] bg-white px-3.5 text-[13px] font-semibold text-[#14201A] transition-colors hover:bg-[#F1F5EE] disabled:opacity-50"
          >
            <Download className="h-4 w-4 text-[#3F4943]" />
            {exporting ? 'Exporting…' : 'Export'}
          </button>
        </div>
      </div>

      {/* 4-column Field Photo Card Grid */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: limit }).map((_, idx) => (
            <div key={idx} className="h-[268px] animate-pulse rounded-[14px] border border-[#DCE4DD] bg-white" />
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-6 py-16 text-center text-[13.5px] text-[#6B746E]">
          No agri entity records found for the selected filters.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {filteredItems.map((item) => {
            const photo = item.imageUrls?.[0]
            const location = formatLocationShort(
              item.submissionLocation?.district,
              item.submissionLocation?.state,
            )
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelected(item)}
                className="group flex flex-col overflow-hidden rounded-[14px] border border-[#DCE4DD] bg-white text-left transition-all hover:border-[#00552F]/50 hover:shadow-sm"
              >
                {/* Field photo */}
                <div className="relative flex h-[140px] w-full items-center justify-center overflow-hidden bg-[#E5EAE4]">
                  {photo ? (
                    <img
                      src={photo}
                      alt={item.localName || item.englishName}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      loading="lazy"
                    />
                  ) : (
                    <span className="text-[12px] font-medium text-[#6B746E]">Field photo</span>
                  )}
                </div>

                {/* Body */}
                <div className="flex flex-1 flex-col p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <TagPill className="text-[11px]">{TYPE_LABEL[item.type] ?? item.type}</TagPill>
                    {entityStatusPill(item.status)}
                  </div>

                  <p className="font-heading mt-2.5 truncate text-[16px] font-bold text-[#14201A]">
                    {item.localName || item.englishName || 'Untitled'}
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-[12px] text-[#55605A]">
                    {[item.englishName, item.botanicalName].filter(Boolean).join(' · ') || '—'}
                  </p>

                  <div className="mt-auto flex items-center justify-between gap-2 border-t border-[#EEF1EC] pt-2.5 mt-3 text-[11.5px] text-[#6B746E]">
                    <span className="truncate">
                      {item.submitter?.name || 'User'}
                      {location !== '—' ? ` · ${location}` : ''}
                    </span>
                    <span className="shrink-0 tabular-nums">
                      {item.imageUrls?.length ?? 0} photo{(item.imageUrls?.length ?? 0) === 1 ? '' : 's'}
                    </span>
                  </div>
                </div>
              </button>
            )
          })}
        </div>
      )}

      {/* Pagination */}
      {total > limit && (
        <div className="overflow-hidden rounded-[14px] border border-[#DCE4DD] bg-white">
          <AdminPagination
            page={page}
            totalPages={totalPages}
            total={total}
            limit={limit}
            onPageChange={setPage}
          />
        </div>
      )}

      {selected && (
        <AgriEntityDetailModal
          entity={selected}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  )
}
