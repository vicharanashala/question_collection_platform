import { useState, useEffect } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { adminApi, lgdApi, getErrorMessage, type LgdState, type UserStats } from '@/services/api'
import { useAuth } from '@/stores/AuthContext'
import { useDebouncedValue } from '@/hooks/ui/useDebouncedValue'
import {
  StatusPill,
  TagPill,
  InlineSelectPill,
  AdminPagination,
  relativeTimeShort,
  formatShortDate,
  formatLocationShort,
  formatCategoryLabel,
} from '@/components/admin/AdminUi'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/atoms/dropdown-menu'
import { ExportMenu } from '@/shared/components/ExportMenu'
import { exportDate, type ExportColumn } from '@/lib/exportData'
import { AddUserDialog } from '@/features/users/components/AddUserDialog'
import { cn, formatNumber } from '@/lib/utils'
import {
  Search,
  Plus,
  MoreHorizontal,
  ArrowUp,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  ChevronsUpDown,
} from 'lucide-react'
import { toast } from 'sonner'
import type { User as UserType } from '@/types'

const CATEGORY_OPTIONS = [
  { value: '', label: 'All categories' },
  { value: 'farmer', label: 'Farmer' },
  { value: 'fpo', label: 'FPO member' },
  { value: 'student', label: 'Student' },
  { value: 'volunteer', label: 'Volunteer' },
  { value: 'ngo', label: 'NGO partner' },
]

const ROLE_OPTIONS = [
  { value: '', label: 'All roles' },
  { value: 'user', label: 'Users' },
  { value: 'curator', label: 'Curators' },
  { value: 'finance', label: 'Finance' },
  { value: 'distributor', label: 'Distributors' },
  { value: 'admin', label: 'Admins' },
  { value: 'super_admin', label: 'Super admins' },
]

const STATUS_OPTIONS = [
  { value: '', label: 'All' },
  { value: 'verified', label: 'Active' },
  { value: 'pending', label: 'Pending' },
  { value: 'suspended', label: 'Suspended' },
  { value: 'banned', label: 'Banned' },
  { value: 'rejected', label: 'Rejected' },
]

const USER_EXPORT_COLUMNS: ExportColumn<UserType>[] = [
  { header: 'Name', value: (u) => u.name },
  { header: 'Username', value: (u) => u.username },
  { header: 'Mobile', value: (u) => u.mobileNumber },
  { header: 'Role', value: (u) => u.role },
  { header: 'Tester', value: (u) => (u.isTester ? 'TRUE' : 'FALSE') },
  { header: 'Category', value: (u) => u.category },
  { header: 'Status', value: (u) => u.verificationStatus },
  { header: 'State', value: (u) => u.state },
  { header: 'District', value: (u) => u.district },
  { header: 'Approved Questions', value: (u) => u.approvedQuestionCount ?? 0 },
  { header: 'Joined', value: (u) => exportDate(u.createdAt) },
  { header: 'Last Login', value: (u) => exportDate(u.lastLoginAt, true) },
  { header: 'Logged In', value: (u) => (u.isActive ? 'Yes' : 'No') },
]

type UserSortKey = 'name' | 'role' | 'verificationStatus' | 'state' | 'createdAt' | 'lastLoginAt' | 'approvedQuestions'

function userInitials(u: UserType): string {
  const src = (u.name || u.username || u.mobileNumber || 'U').trim()
  const parts = src.split(/\s+/)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
}

function userStatusPill(u: UserType) {
  if (u.isDeleted) return <StatusPill variant="duplicate" label="Deleted" />
  if (u.isTester) return <StatusPill variant="tester" label="Tester" />
  if (u.verificationStatus === 'verified') return <StatusPill variant="active" label="Active" />
  if (u.verificationStatus === 'pending' || u.verificationStatus === 'manual_review') {
    return <StatusPill variant="pending" label="Pending" />
  }
  if (u.verificationStatus === 'suspended') return <StatusPill variant="suspended" label="Suspended" />
  if (u.verificationStatus === 'banned') return <StatusPill variant="banned" label="Banned" />
  if (u.verificationStatus === 'rejected') return <StatusPill variant="rejected" label="Rejected" />
  return <StatusPill variant="neutral" label={u.verificationStatus} />
}

function KpiCard({
  label,
  value,
  growth,
}: {
  label: string
  value?: number
  growth?: number
}) {
  return (
    <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
      <p className="text-[13px] text-[#55605A]">{label}</p>
      <p className="font-heading mt-1.5 text-[28px] font-bold leading-[1.15] tracking-[-0.02em] text-[#14201A] tabular-nums">
        {value === undefined ? '—' : formatNumber(value)}
      </p>
      {growth !== undefined && growth !== 0 && (
        <p
          className={cn(
            'mt-2 inline-flex items-center gap-0.5 text-[12px] font-semibold',
            growth > 0 ? 'text-[#00552F]' : 'text-[#A3221B]',
          )}
        >
          <ArrowUp className={cn('h-3 w-3', growth < 0 && 'rotate-180')} aria-hidden="true" />
          {Math.abs(growth)}%
        </p>
      )}
    </div>
  )
}

function SortTh({
  label,
  sortKey,
  activeKey,
  order,
  onSort,
  align = 'left',
}: {
  label: string
  sortKey: UserSortKey
  activeKey: UserSortKey
  order: 'ASC' | 'DESC'
  onSort: (key: UserSortKey) => void
  align?: 'left' | 'right'
}) {
  const active = activeKey === sortKey
  const Icon = !active ? ChevronsUpDown : order === 'ASC' ? ChevronUp : ChevronDown
  return (
    <th
      className={cn(
        'whitespace-nowrap px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]',
        align === 'right' ? 'text-right' : 'text-left',
      )}
      aria-sort={active ? (order === 'ASC' ? 'ascending' : 'descending') : 'none'}
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={cn(
          'inline-flex items-center gap-1 uppercase transition-colors hover:text-[#14201A]',
          active && 'text-[#14201A]',
        )}
      >
        {label}
        <Icon className={cn('h-3 w-3', !active && 'opacity-40')} aria-hidden="true" />
      </button>
    </th>
  )
}

export function UsersPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { user: currentUser } = useAuth()

  const [users, setUsers] = useState<UserType[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState(searchParams.get('status') ?? '')
  const [stateFilter, setStateFilter] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [testerFilter, setTesterFilter] = useState('')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [moreFiltersOpen, setMoreFiltersOpen] = useState(false)
  const [sortBy, setSortBy] = useState<UserSortKey>('createdAt')
  const [sortOrder, setSortOrder] = useState<'ASC' | 'DESC'>('DESC')
  const [states, setStates] = useState<LgdState[]>([])
  const [stats, setStats] = useState<UserStats | null>(null)
  const [loading, setLoading] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)

  const limit = 8
  const debouncedSearch = useDebouncedValue(search, 350)
  const isSuperAdmin = currentUser?.role === 'super_admin'

  useEffect(() => {
    lgdApi
      .getStates()
      .then((res) => setStates(res.states))
      .catch(() => { /* ignore */ })
  }, [])

  useEffect(() => {
    let cancelled = false
    adminApi
      .getUserStats({ fromDate: fromDate || undefined, toDate: toDate || undefined })
      .then((res) => { if (!cancelled) setStats(res) })
      .catch(() => { /* non-fatal */ })
    return () => { cancelled = true }
  }, [fromDate, toDate, refreshKey])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    adminApi
      .getUsers({
        page,
        limit,
        search: debouncedSearch || undefined,
        status: statusFilter || undefined,
        role: roleFilter || undefined,
        category: categoryFilter || undefined,
        state: stateFilter || undefined,
        tester: testerFilter || undefined,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        excludeId: currentUser?.id,
        sortBy,
        sortOrder,
      })
      .then((res) => {
        if (!cancelled) {
          setUsers(res.items)
          setTotal(res.total)
        }
      })
      .catch((e) => {
        if (!cancelled) toast.error(getErrorMessage(e, 'Failed to load users'))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [
    page,
    debouncedSearch,
    statusFilter,
    roleFilter,
    categoryFilter,
    stateFilter,
    testerFilter,
    fromDate,
    toDate,
    sortBy,
    sortOrder,
    currentUser?.id,
    refreshKey,
  ])

  const totalPages = Math.max(1, Math.ceil(total / limit))

  const handleSort = (key: UserSortKey) => {
    if (key === sortBy) {
      setSortOrder((o) => (o === 'ASC' ? 'DESC' : 'ASC'))
    } else {
      setSortBy(key)
      setSortOrder(key === 'name' || key === 'state' ? 'ASC' : 'DESC')
    }
    setPage(1)
  }

  const handleQuickVerify = async (u: UserType) => {
    try {
      await adminApi.verifyUser(u.id)
      toast.success(`${u.name || 'User'} verified`)
      setRefreshKey((k) => k + 1)
    } catch (e) {
      toast.error(getErrorMessage(e, 'Failed to verify user'))
    }
  }

  const handleQuickReinstate = async (u: UserType) => {
    try {
      await adminApi.unsuspendUser(u.id)
      toast.success(`${u.name || 'User'} reinstated`)
      setRefreshKey((k) => k + 1)
    } catch (e) {
      toast.error(getErrorMessage(e, 'Failed to reinstate user'))
    }
  }

  const userLink = (u: UserType) =>
    u.isAnveshanUser ? `/users/${u.id}/anveshan` : `/users/${u.id}`

  return (
    <div className="space-y-5">
      {/* 4 KPI cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Total users"
          value={stats?.total}
          growth={stats?.totalGrowthPercent}
        />
        <KpiCard
          label="Active today"
          value={stats?.activeToday}
          growth={stats?.activeTodayGrowthPercent}
        />
        <KpiCard
          label="Awaiting verification"
          value={stats?.awaitingVerification}
        />
        <KpiCard
          label="Suspended or banned"
          value={stats?.suspendedOrBanned}
        />
      </div>

      {/* Main table card */}
      <div className="overflow-hidden rounded-[14px] border border-[#DCE4DD] bg-white">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-2.5 px-5 py-4">
          <div className="relative w-full min-w-[210px] sm:w-[260px]">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B746E]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1) }}
              placeholder="Search by name or mobile..."
              className="h-9 w-full rounded-[10px] border border-[#DCE4DD] bg-white pl-9 pr-3 text-[13px] text-[#14201A] placeholder:text-[#8B958F] focus:border-[#00552F] focus:outline-none focus:ring-1 focus:ring-[#00552F]"
            />
          </div>

          <InlineSelectPill
            prefix="Role"
            value={roleFilter}
            onChange={(v) => { setRoleFilter(v); setPage(1) }}
            options={ROLE_OPTIONS}
            ariaLabel="Filter by role"
          />

          <InlineSelectPill
            prefix="Status"
            value={statusFilter}
            onChange={(v) => { setStatusFilter(v); setPage(1) }}
            options={STATUS_OPTIONS}
            ariaLabel="Filter by status"
          />

          <InlineSelectPill
            prefix="State"
            value={stateFilter}
            onChange={(v) => { setStateFilter(v); setPage(1) }}
            options={[
              { value: '', label: 'All states' },
              ...states.map((s) => ({ value: s.name, label: s.name })),
            ]}
            ariaLabel="Filter by state"
          />

          <button
            type="button"
            onClick={() => setMoreFiltersOpen((o) => !o)}
            className={cn(
              'inline-flex h-9 items-center gap-1.5 rounded-[10px] border px-3 text-[13px] font-medium transition-colors',
              moreFiltersOpen || categoryFilter || testerFilter || fromDate || toDate
                ? 'border-[#00552F] bg-[#E6F4EC] text-[#00552F]'
                : 'border-[#DCE4DD] bg-white text-[#55605A] hover:bg-[#F1F5EE]',
            )}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            More
          </button>

          <div className="ml-auto flex items-center gap-2">
            <ExportMenu
              name="users"
              columns={USER_EXPORT_COLUMNS}
              disabled={total === 0}
              fetchPage={(p, l) =>
                adminApi.getUsers({
                  page: p,
                  limit: l,
                  search: debouncedSearch || undefined,
                  status: statusFilter || undefined,
                  role: roleFilter || undefined,
                  category: categoryFilter || undefined,
                  state: stateFilter || undefined,
                  tester: testerFilter || undefined,
                  fromDate: fromDate || undefined,
                  toDate: toDate || undefined,
                  excludeId: currentUser?.id,
                })
              }
            />
            {isSuperAdmin && (
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#00552F] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#004425]"
              >
                <Plus className="h-4 w-4" />
                Add user
              </button>
            )}
          </div>
        </div>

        {/* Optional expandable secondary filters */}
        {moreFiltersOpen && (
          <div className="grid grid-cols-1 gap-3 border-t border-[#EEF1EC] bg-[#FAFBF9] px-5 py-3.5 sm:grid-cols-4">
            <InlineSelectPill
              prefix="Category"
              value={categoryFilter}
              onChange={(v) => { setCategoryFilter(v); setPage(1) }}
              options={CATEGORY_OPTIONS}
              ariaLabel="Filter by category"
              className="w-full justify-between"
            />
            <InlineSelectPill
              prefix="Accounts"
              value={testerFilter}
              onChange={(v) => { setTesterFilter(v); setPage(1) }}
              options={[
                { value: '', label: 'All accounts' },
                { value: 'only', label: 'Testers only' },
                { value: 'exclude', label: 'Exclude testers' },
              ]}
              ariaLabel="Filter by tester flag"
              className="w-full justify-between"
            />
            <input
              type="date"
              value={fromDate}
              onChange={(e) => { setFromDate(e.target.value); setPage(1) }}
              aria-label="Joined from"
              className="h-9 rounded-[10px] border border-[#DCE4DD] bg-white px-3 text-[13px] text-[#14201A]"
            />
            <input
              type="date"
              value={toDate}
              onChange={(e) => { setToDate(e.target.value); setPage(1) }}
              aria-label="Joined to"
              className="h-9 rounded-[10px] border border-[#DCE4DD] bg-white px-3 text-[13px] text-[#14201A]"
            />
          </div>
        )}

        {/* Table */}
        <div className="overflow-x-auto border-t border-[#EEF1EC]">
          <table className="w-full border-collapse text-[13.5px]">
            <thead>
              <tr className="border-b border-[#E6EBE5] bg-white">
                <th className="w-10 px-4 py-3 text-center text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">
                  <span className="sr-only">Online</span>
                </th>
                <SortTh label="User" sortKey="name" activeKey={sortBy} order={sortOrder} onSort={handleSort} />
                <th className="whitespace-nowrap px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">
                  Category
                </th>
                <SortTh label="Location" sortKey="state" activeKey={sortBy} order={sortOrder} onSort={handleSort} />
                <SortTh label="Status" sortKey="verificationStatus" activeKey={sortBy} order={sortOrder} onSort={handleSort} />
                <SortTh label="Joined" sortKey="createdAt" activeKey={sortBy} order={sortOrder} onSort={handleSort} />
                <SortTh label="Last login" sortKey="lastLoginAt" activeKey={sortBy} order={sortOrder} onSort={handleSort} />
                <SortTh label="Approved qs" sortKey="approvedQuestions" activeKey={sortBy} order={sortOrder} onSort={handleSort} align="right" />
                <th className="whitespace-nowrap px-4 py-3 text-right text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF1EC]">
              {loading ? (
                Array.from({ length: limit }).map((_, idx) => (
                  <tr key={idx}>
                    {Array.from({ length: 9 }).map((__, col) => (
                      <td key={col} className="px-4 py-3.5">
                        <div className="h-4 w-20 animate-pulse rounded bg-[#EDF1EB]" />
                      </td>
                    ))}
                  </tr>
                ))
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-14 text-center text-[13.5px] text-[#6B746E]">
                    No users match your filters.
                  </td>
                </tr>
              ) : (
                users.map((u) => {
                  const locked = u.verificationStatus === 'suspended' || u.verificationStatus === 'banned'
                  return (
                    <tr
                      key={u.id}
                      onClick={() => navigate(userLink(u))}
                      className={cn(
                        'cursor-pointer transition-colors hover:bg-[#FAFBF9]',
                        u.isDeleted && 'opacity-60',
                      )}
                    >
                      <td className="px-4 py-3.5 text-center" title={u.isActive ? 'Online now' : 'Offline'}>
                        <span
                          className={cn(
                            'inline-block h-2 w-2 rounded-full',
                            u.isActive ? 'bg-[#0B7A46]' : 'bg-[#CBD2CE]',
                          )}
                          aria-label={u.isActive ? 'Online' : 'Offline'}
                        />
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F1F5EE] text-[12px] font-bold text-[#14201A]">
                            {userInitials(u)}
                          </div>
                          <div className="min-w-0">
                            <p className={cn('truncate font-semibold text-[#14201A]', u.isDeleted && 'line-through')}>
                              {u.name || '—'}
                            </p>
                            <p className="truncate text-[12px] text-[#6B746E]">
                              {u.mobileNumber || '—'}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        {u.role !== 'user' ? (
                          <TagPill className="capitalize">{u.role.replace(/_/g, ' ')}</TagPill>
                        ) : (
                          <TagPill>{formatCategoryLabel(u.category)}</TagPill>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-[#3F4943]">
                        {formatLocationShort(u.district, u.state)}
                      </td>
                      <td className="px-4 py-3.5">{userStatusPill(u)}</td>
                      <td className="px-4 py-3.5 text-[#3F4943] whitespace-nowrap">
                        {formatShortDate(u.createdAt)}
                      </td>
                      <td className="px-4 py-3.5 text-[#3F4943] whitespace-nowrap">
                        {relativeTimeShort(u.lastLoginAt)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-bold text-[#14201A] tabular-nums">
                        {formatNumber(u.approvedQuestionCount ?? 0)}
                      </td>
                      <td
                        className="px-4 py-3.5 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          <Link
                            to={userLink(u)}
                            className="inline-flex h-8 items-center rounded-lg border border-[#DCE4DD] bg-white px-3 text-[12.5px] font-semibold text-[#14201A] transition-colors hover:bg-[#F1F5EE]"
                          >
                            View
                          </Link>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <button
                                type="button"
                                aria-label="More actions"
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#DCE4DD] bg-white text-[#55605A] transition-colors hover:bg-[#F1F5EE] hover:text-[#14201A]"
                              >
                                <MoreHorizontal className="h-4 w-4" />
                              </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-44">
                              <DropdownMenuItem onClick={() => navigate(userLink(u))}>
                                View profile
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => navigate(`/wallets?userId=${u.id}`)}>
                                View wallet
                              </DropdownMenuItem>
                              {isSuperAdmin && !u.isDeleted && u.verificationStatus === 'pending' && (
                                <>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem onClick={() => handleQuickVerify(u)}>
                                    Verify user
                                  </DropdownMenuItem>
                                </>
                              )}
                              {isSuperAdmin && !u.isDeleted && locked && (
                                <>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem onClick={() => handleQuickReinstate(u)}>
                                    Reinstate user
                                  </DropdownMenuItem>
                                </>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>

        <AdminPagination
          page={page}
          totalPages={totalPages}
          total={total}
          limit={limit}
          onPageChange={setPage}
        />
      </div>

      <AddUserDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={() => {
          toast.success('User created successfully')
          setPage(1)
          setRefreshKey((k) => k + 1)
        }}
      />
    </div>
  )
}
