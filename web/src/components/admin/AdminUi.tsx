import { cn } from '@/lib/utils'
import { ChevronDown } from 'lucide-react'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from '@/components/atoms/select'

// ─── Status pill (exact AnnaDatha Figma design) ───────────────────────────────

export type AdminPillVariant =
  | 'active'
  | 'verified'
  | 'approved'
  | 'pending'
  | 'held'
  | 'suspended'
  | 'banned'
  | 'rejected'
  | 'duplicate'
  | 'tester'
  | 'neutral'

const PILL_STYLES: Record<AdminPillVariant, { wrap: string; dot: string; label: string }> = {
  active: {
    wrap: 'bg-[#E6F4EC] text-[#00552F]',
    dot: 'bg-[#00552F]',
    label: 'Active',
  },
  verified: {
    wrap: 'bg-[#E6F4EC] text-[#00552F]',
    dot: 'bg-[#00552F]',
    label: 'Active',
  },
  approved: {
    wrap: 'bg-[#E6F4EC] text-[#00552F]',
    dot: 'bg-[#00552F]',
    label: 'Approved',
  },
  pending: {
    wrap: 'bg-[#FDF3DC] text-[#6E4700]',
    dot: 'bg-[#C98A09]',
    label: 'Pending review',
  },
  held: {
    wrap: 'bg-[#EBF2FA] text-[#2A4A6B]',
    dot: 'bg-[#2A4A6B]',
    label: 'On hold',
  },
  suspended: {
    wrap: 'bg-[#FDF3DC] text-[#6E4700]',
    dot: 'bg-[#C98A09]',
    label: 'Suspended',
  },
  banned: {
    wrap: 'bg-[#FCEAE8] text-[#A3221B]',
    dot: 'bg-[#A3221B]',
    label: 'Banned',
  },
  rejected: {
    wrap: 'bg-[#FCEAE8] text-[#A3221B]',
    dot: 'bg-[#A3221B]',
    label: 'Rejected',
  },
  duplicate: {
    wrap: 'bg-[#EFECE6] text-[#4A524D]',
    dot: 'bg-[#6B746E]',
    label: 'Duplicate',
  },
  tester: {
    wrap: 'bg-[#F3EBF8] text-[#5B2F7A]',
    dot: 'bg-[#7A3FA3]',
    label: 'Tester',
  },
  neutral: {
    wrap: 'bg-[#F1F5EE] text-[#3F4943]',
    dot: 'bg-[#6B746E]',
    label: '—',
  },
}

export function StatusPill({
  variant,
  label,
  className,
}: {
  variant: AdminPillVariant | string
  label?: string
  className?: string
}) {
  const key = (variant in PILL_STYLES ? variant : 'neutral') as AdminPillVariant
  const s = PILL_STYLES[key]
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-semibold leading-[1.3]',
        s.wrap,
        className,
      )}
    >
      <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', s.dot)} aria-hidden="true" />
      {label ?? s.label}
    </span>
  )
}

export function TagPill({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center whitespace-nowrap rounded-md bg-[#F1F5EE] px-2 py-0.5 text-[12px] font-medium text-[#3F4943]',
        className,
      )}
    >
      {children}
    </span>
  )
}

// ─── Inline labeled select pill ("Role: Users ▾", "Crop: All ▾") ──────────────

const ALL_SENTINEL = '__all__'

export function InlineSelectPill({
  prefix,
  value,
  onChange,
  options,
  ariaLabel,
  className,
}: {
  prefix: string
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string }[]
  ariaLabel: string
  className?: string
}) {
  const selectedLabel = options.find((o) => o.value === value)?.label ?? options[0]?.label ?? 'All'
  return (
    <Select
      value={value || ALL_SENTINEL}
      onValueChange={(v) => onChange(v === ALL_SENTINEL ? '' : v)}
    >
      <SelectTrigger
        aria-label={ariaLabel}
        className={cn(
          'h-9 w-auto min-w-[116px] gap-1.5 rounded-[10px] border border-[#DCE4DD] bg-white px-3 text-[13px] text-[#55605A] shadow-none hover:border-[#C4D6CA] focus:ring-1 focus:ring-[#00552F] [&>svg]:hidden',
          className,
        )}
      >
        <span className="flex items-center gap-1 whitespace-nowrap">
          <span className="font-normal text-[#6B746E]">{prefix}:</span>
          <span className="font-semibold text-[#14201A]">{selectedLabel}</span>
          <ChevronDown className="ml-0.5 h-3.5 w-3.5 text-[#6B746E]" aria-hidden="true" />
        </span>
      </SelectTrigger>
      <SelectContent className="max-h-72">
        {options.map((o) => (
          <SelectItem key={o.value || ALL_SENTINEL} value={o.value || ALL_SENTINEL}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

// ─── Pagination bar (exact AnnaDatha Figma design) ────────────────────────────

export function AdminPagination({
  page,
  totalPages,
  total,
  limit,
  onPageChange,
}: {
  page: number
  totalPages: number
  total: number
  limit: number
  onPageChange: (page: number) => void
}) {
  const safeTotalPages = Math.max(1, totalPages)
  const start = total === 0 ? 0 : (page - 1) * limit + 1
  const end = Math.min(page * limit, total)

  const pageNumbers: (number | 'ellipsis')[] = []
  if (safeTotalPages <= 5) {
    for (let i = 1; i <= safeTotalPages; i++) pageNumbers.push(i)
  } else {
    pageNumbers.push(1)
    if (page > 3) pageNumbers.push('ellipsis')
    const lo = Math.max(2, page - 1)
    const hi = Math.min(safeTotalPages - 1, page + 1)
    for (let i = lo; i <= hi; i++) pageNumbers.push(i)
    if (page < safeTotalPages - 2) pageNumbers.push('ellipsis')
    pageNumbers.push(safeTotalPages)
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E6EBE5] px-5 py-3.5">
      <p className="text-[13px] text-[#55605A]">
        Showing {start.toLocaleString()}–{end.toLocaleString()} of {total.toLocaleString()}
      </p>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onPageChange(Math.max(1, page - 1))}
          disabled={page <= 1}
          className="h-8 rounded-lg border border-[#DCE4DD] bg-white px-3 text-[13px] font-medium text-[#14201A] transition-colors hover:bg-[#F1F5EE] disabled:cursor-not-allowed disabled:text-[#9AA39D] disabled:hover:bg-white"
        >
          Previous
        </button>
        {pageNumbers.map((p, idx) =>
          p === 'ellipsis' ? (
            <span key={`e-${idx}`} className="px-1.5 text-[13px] text-[#6B746E]">
              …
            </span>
          ) : (
            <button
              key={p}
              type="button"
              onClick={() => onPageChange(p)}
              aria-current={p === page ? 'page' : undefined}
              className={cn(
                'h-8 min-w-[32px] rounded-lg px-2 text-[13px] font-semibold transition-colors',
                p === page
                  ? 'bg-[#00552F] text-white'
                  : 'border border-[#DCE4DD] bg-white text-[#14201A] hover:bg-[#F1F5EE]',
              )}
            >
              {p.toLocaleString()}
            </button>
          ),
        )}
        <button
          type="button"
          onClick={() => onPageChange(Math.min(safeTotalPages, page + 1))}
          disabled={page >= safeTotalPages}
          className="h-8 rounded-lg border border-[#DCE4DD] bg-white px-3 text-[13px] font-semibold text-[#14201A] transition-colors hover:bg-[#F1F5EE] disabled:cursor-not-allowed disabled:font-medium disabled:text-[#9AA39D] disabled:hover:bg-white"
        >
          Next
        </button>
      </div>
    </div>
  )
}

// ─── Formatting helpers ───────────────────────────────────────────────────────

export function relativeTimeShort(iso?: string | null): string {
  if (!iso) return 'Never'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  const diffMs = Date.now() - d.getTime()
  const mins = Math.floor(diffMs / 60_000)
  if (mins < 1) return 'Just now'
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  const days = Math.floor(hrs / 24)
  if (days === 1) return 'Yesterday'
  if (days < 7) return `${days}d ago`
  const weeks = Math.floor(days / 7)
  if (weeks < 5) return `${weeks}w ago`
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function formatShortDate(iso?: string | null): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function formatWaitHours(iso?: string | null): string {
  if (!iso) return ''
  const hrs = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 3_600_000))
  if (hrs < 1) {
    const mins = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000))
    return `${mins}m`
  }
  if (hrs < 48) return `${hrs}h`
  return `${Math.floor(hrs / 24)}d`
}

const LANGUAGE_LABELS: Record<string, string> = {
  en: 'English',
  hi: 'Hindi',
  mr: 'Marathi',
  te: 'Telugu',
  ta: 'Tamil',
  kn: 'Kannada',
  ml: 'Malayalam',
  pa: 'Punjabi',
  gu: 'Gujarati',
  bn: 'Bengali',
  or: 'Odia',
  as: 'Assamese',
  ur: 'Urdu',
}

export function languageName(code?: string | null): string {
  if (!code) return '—'
  const norm = code.trim().toLowerCase()
  return LANGUAGE_LABELS[norm] ?? code.charAt(0).toUpperCase() + code.slice(1)
}

const STATE_ABBR: Record<string, string> = {
  'andhra pradesh': 'AP',
  'arunachal pradesh': 'AR',
  assam: 'AS',
  bihar: 'BR',
  chhattisgarh: 'CG',
  goa: 'GA',
  gujarat: 'GJ',
  haryana: 'HR',
  'himachal pradesh': 'HP',
  jharkhand: 'JH',
  karnataka: 'KA',
  kerala: 'KL',
  'madhya pradesh': 'MP',
  maharashtra: 'MH',
  manipur: 'MN',
  meghalaya: 'ML',
  mizoram: 'MZ',
  nagaland: 'NL',
  odisha: 'OD',
  punjab: 'PB',
  rajasthan: 'RJ',
  sikkim: 'SK',
  'tamil nadu': 'TN',
  telangana: 'TS',
  tripura: 'TR',
  'uttar pradesh': 'UP',
  uttarakhand: 'UK',
  'west bengal': 'WB',
  delhi: 'DL',
}

export function formatLocationShort(district?: string | null, state?: string | null): string {
  const abbr = state ? (STATE_ABBR[state.trim().toLowerCase()] ?? state) : ''
  return [district, abbr].filter(Boolean).join(', ') || '—'
}

export function formatCategoryLabel(category?: string | null): string {
  const map: Record<string, string> = {
    farmer: 'Farmer',
    fpo: 'FPO member',
    student: 'Student',
    volunteer: 'Volunteer',
    ngo: 'NGO partner',
    anveshan_user: 'Anveshan',
  }
  if (!category) return '—'
  return map[category.toLowerCase()] ?? category.replace(/_/g, ' ')
}

export function hasAudioMedia(q: { mediaType?: string; mediaUrls?: string[] | null; audioUrls?: string[] | null }): boolean {
  if (q.audioUrls && q.audioUrls.length > 0) return true
  if (q.mediaType === 'audio') return true
  return (q.mediaUrls ?? []).some((u) => /\.(mp3|m4a|aac|ogg|wav|flac|aiff|webm)(\?|$)/i.test(u))
}

export function getAudioUrls(q: { mediaUrls?: string[] | null; audioUrls?: string[] | null }): string[] {
  const fromAudio = q.audioUrls ?? []
  const fromMedia = (q.mediaUrls ?? []).filter((u) => /\.(mp3|m4a|aac|ogg|wav|flac|aiff|webm)(\?|$)/i.test(u))
  return [...new Set([...fromAudio, ...fromMedia])]
}

export function getImageUrls(q: { mediaUrls?: string[] | null }): string[] {
  return (q.mediaUrls ?? []).filter((u) => !/\.(mp3|m4a|aac|ogg|wav|flac|aiff|webm|mp4|mov|avi|m4v)(\?|$)/i.test(u))
}
