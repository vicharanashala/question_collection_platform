import { useState, useEffect } from 'react'
import { Link, useParams, useNavigate, useSearchParams } from 'react-router-dom'
import { adminApi, getErrorMessage, cache } from '@/services/api'
import { useAuth } from '@/stores/AuthContext'
import {
  StatusPill,
  TagPill,
  relativeTimeShort,
  formatShortDate,
  formatLocationShort,
  formatCategoryLabel,
  languageName,
} from '@/components/admin/AdminUi'
import { ChangeRoleButton } from '@/components/user/ChangeRoleButton'
import { WalletAdjustModal } from '@/features/wallets/components/WalletAdjustModal'
import { Button } from '@/components/atoms/button'
import { UserDetailSkeleton } from '@/components/skeletons/skeleton'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/atoms/dialog'
import { Input } from '@/components/atoms/input'
import { Label } from '@/components/atoms/label'
import { Textarea } from '@/components/atoms/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/atoms/select'
import {
  ArrowLeft,
  Pencil,
  Pause,
  CheckCircle,
  XCircle,
  PlayCircle,
  LogOut,
  Trash2,
} from 'lucide-react'
import { toast } from 'sonner'
import { cn, formatNumber } from '@/lib/utils'
import type { User as UserType, UserDetailResponse } from '@/types'

const PROFILE_REJECTION_REASONS = [
  'Incomplete or inaccurate personal details',
  'Invalid or mismatched location details (State / District / Block / Village)',
  'Missing or invalid KVK / crop information',
  'Invalid or incomplete organization / college details',
  'Duplicate or suspicious account',
]

function userInitials(user: UserType): string {
  const src = (user.name || user.username || user.mobileNumber || 'U').trim()
  const parts = src.split(/\s+/)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
}

function profileStatusPill(user: UserType) {
  if (user.isDeleted) return <StatusPill variant="duplicate" label="Deleted" />
  if (user.verificationStatus === 'verified') return <StatusPill variant="active" label="Active" />
  if (user.verificationStatus === 'pending' || user.verificationStatus === 'manual_review') {
    return <StatusPill variant="pending" label="Pending" />
  }
  if (user.verificationStatus === 'suspended') return <StatusPill variant="suspended" label="Suspended" />
  if (user.verificationStatus === 'banned') return <StatusPill variant="banned" label="Banned" />
  if (user.verificationStatus === 'rejected') return <StatusPill variant="rejected" label="Rejected" />
  return <StatusPill variant="neutral" label={user.verificationStatus} />
}

function questionStatusPill(status: string) {
  if (status === 'approved' || status === 'moved_to_final') {
    return <StatusPill variant="approved" label="Approved" />
  }
  if (status === 'pending') return <StatusPill variant="pending" label="Pending review" />
  if (status === 'held') return <StatusPill variant="held" label="On hold" />
  if (status === 'rejected') return <StatusPill variant="rejected" label="Rejected" />
  return <StatusPill variant="neutral" label={status} />
}

function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-[#EEF1EC] py-2.5 last:border-b-0">
      <span className="text-[13px] text-[#6B746E] shrink-0">{label}</span>
      <span className="truncate text-right text-[13px] font-semibold text-[#14201A]">
        {value || '—'}
      </span>
    </div>
  )
}

export function UserDetailPage() {
  const { userId } = useParams<{ userId: string }>()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { user: currentUser } = useAuth()

  const isSuperAdmin = currentUser?.role === 'super_admin'
  const isAdminOrSuperAdmin = currentUser?.role === 'admin' || isSuperAdmin

  const [detail, setDetail] = useState<UserDetailResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [actionLoading, setActionLoading] = useState(false)

  // Session
  const [sessionDevice, setSessionDevice] = useState<string | null>(null)
  const [sessionActive, setSessionActive] = useState(false)

  // Edit profile dialog
  const [editOpen, setEditOpen] = useState(false)
  const [editForm, setEditForm] = useState({
    name: '',
    email: '',
    category: 'farmer',
    state: '',
    district: '',
    languagePreference: 'en',
    farmSize: '',
  })

  // Suspend / Ban dialog
  const [suspendOpen, setSuspendOpen] = useState(false)
  const [suspendAction, setSuspendAction] = useState<'suspend' | 'ban'>('suspend')
  const [suspendReason, setSuspendReason] = useState('')
  const [suspendUntil, setSuspendUntil] = useState('')

  // Reject profile dialog
  const [rejectOpen, setRejectOpen] = useState(false)
  const [rejectReason, setRejectReason] = useState(PROFILE_REJECTION_REASONS[0])
  const [rejectRemarks, setRejectRemarks] = useState('')

  // Delete dialog
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState('')

  // Wallet adjust modal
  const [adjustOpen, setAdjustOpen] = useState(false)

  async function refreshUser() {
    if (!userId) return
    cache.invalidate(`/admin/users/${userId}`)
    const res = await adminApi.getUserDetail(userId)
    setDetail(res)
  }

  useEffect(() => {
    if (!userId) return
    setLoading(true)
    refreshUser()
      .catch((e) => toast.error(getErrorMessage(e, 'Failed to load user')))
      .finally(() => setLoading(false))
    if (isSuperAdmin) {
      adminApi
        .getUserSession(userId)
        .then((s) => {
          setSessionActive(!!s?.isActive)
          setSessionDevice(s?.os || s?.device || s?.browser || null)
        })
        .catch(() => { /* ignore */ })
    }
  }, [userId, isSuperAdmin])

  useEffect(() => {
    if (detail?.user?.isAnveshanUser && !searchParams.has('classic')) {
      navigate(`/users/${detail.user.id}/anveshan`, { replace: true })
    }
  }, [detail?.user, searchParams, navigate])

  if (loading) return <UserDetailSkeleton />

  const user = detail?.user
  if (!user) {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-4">
        <p className="text-[#55605A]">User not found</p>
        <Button variant="outline" onClick={() => navigate('/users')}>
          <ArrowLeft className="h-4 w-4 mr-1.5" /> Back to users
        </Button>
      </div>
    )
  }

  const isDeleted = !!user.isDeleted
  const isSuspended = user.verificationStatus === 'suspended'
  const isBanned = user.verificationStatus === 'banned'
  const isLocked = isSuspended || isBanned
  const isPending = user.verificationStatus === 'pending' || user.verificationStatus === 'manual_review'

  const qStats = detail?.stats ?? {
    totalQuestions: detail?.questions.length ?? 0,
    approvedQuestions: detail?.questions.filter((q) => q.status === 'approved' || q.status === 'moved_to_final').length ?? 0,
    rejectedQuestions: detail?.questions.filter((q) => q.status === 'rejected').length ?? 0,
    pendingQuestions: detail?.questions.filter((q) => q.status === 'pending' || q.status === 'held').length ?? 0,
  }
  const wallet = detail?.wallet ?? {
    id: null,
    balance: 0,
    totalEarned: 0,
    totalWithdrawn: 0,
    payoutStatus: null,
    payoutMethod: null,
  }
  const tier = detail?.tier ?? {
    name: qStats.approvedQuestions >= 251 ? 'Gold' : qStats.approvedQuestions >= 26 ? 'Silver' : 'Bronze',
    rewardPerQuestion: qStats.approvedQuestions >= 251 ? 10 : qStats.approvedQuestions >= 26 ? 5 : 1,
  }
  const recentQuestions = (detail?.questions ?? []).slice(0, 4)
  const history = detail?.accountHistory ?? []

  const payoutLabel =
    wallet.payoutStatus === 'verified'
      ? `${wallet.payoutMethod === 'upi' ? 'UPI' : 'Bank'} verified`
      : wallet.payoutStatus
        ? `Payout ${wallet.payoutStatus}`
        : 'No payout method'

  function openEdit() {
    if (!user) return
    setEditForm({
      name: user.name ?? '',
      email: user.email ?? '',
      category: user.category ?? 'farmer',
      state: user.state ?? '',
      district: user.district ?? '',
      languagePreference: user.languagePreference ?? 'en',
      farmSize: user.farmSize ?? '',
    })
    setEditOpen(true)
  }

  async function handleSaveEdit() {
    if (!userId) return
    setActionLoading(true)
    try {
      const updated = await adminApi.updateUser(userId, {
        name: editForm.name || undefined,
        email: editForm.email || undefined,
        category: user?.role === 'user' ? editForm.category : undefined,
        state: editForm.state || undefined,
        district: editForm.district || undefined,
        languagePreference: editForm.languagePreference || undefined,
        farmSize: editForm.farmSize || undefined,
      })
      setDetail(updated)
      setEditOpen(false)
      toast.success('Profile updated')
    } catch (e) {
      toast.error(getErrorMessage(e, 'Failed to update profile'))
    } finally {
      setActionLoading(false)
    }
  }

  async function handleSuspendBan() {
    if (!userId || !suspendReason.trim()) {
      toast.error('Please provide a reason')
      return
    }
    setActionLoading(true)
    try {
      await adminApi.suspendUser(userId, {
        action: suspendAction,
        reason: suspendReason.trim(),
        suspendedUntil: suspendAction === 'suspend' && suspendUntil ? suspendUntil : undefined,
      })
      toast.success(suspendAction === 'ban' ? 'User banned' : 'User suspended')
      setSuspendOpen(false)
      setSuspendReason('')
      await refreshUser()
    } catch (e) {
      toast.error(getErrorMessage(e, `Failed to ${suspendAction}`))
    } finally {
      setActionLoading(false)
    }
  }

  async function handleReinstate() {
    if (!userId) return
    setActionLoading(true)
    try {
      await adminApi.unsuspendUser(userId)
      toast.success(isBanned ? 'User unbanned' : 'Suspension lifted')
      await refreshUser()
    } catch (e) {
      toast.error(getErrorMessage(e, 'Failed to reinstate'))
    } finally {
      setActionLoading(false)
    }
  }

  async function handleVerify() {
    if (!userId) return
    setActionLoading(true)
    try {
      await adminApi.verifyUser(userId)
      toast.success('User verified')
      await refreshUser()
    } catch (e) {
      toast.error(getErrorMessage(e, 'Failed to verify user'))
    } finally {
      setActionLoading(false)
    }
  }

  async function handleReject() {
    if (!userId) return
    const combined = rejectRemarks.trim() ? `${rejectReason} — ${rejectRemarks.trim()}` : rejectReason
    setActionLoading(true)
    try {
      await adminApi.rejectUser(userId, combined)
      toast.success('User profile rejected')
      setRejectOpen(false)
      setRejectRemarks('')
      await refreshUser()
    } catch (e) {
      toast.error(getErrorMessage(e, 'Failed to reject profile'))
    } finally {
      setActionLoading(false)
    }
  }

  async function handleRevokeSession() {
    if (!userId) return
    setActionLoading(true)
    try {
      await adminApi.revokeUserSession(userId)
      setSessionActive(false)
      toast.success('User logged out')
      await refreshUser()
    } catch (e) {
      toast.error(getErrorMessage(e, 'Failed to revoke session'))
    } finally {
      setActionLoading(false)
    }
  }

  async function handleDelete() {
    if (!userId) return
    setActionLoading(true)
    try {
      await adminApi.deleteUser(userId)
      toast.success('User deleted')
      setDeleteOpen(false)
      await refreshUser()
    } catch (e) {
      toast.error(getErrorMessage(e, 'Failed to delete user'))
    } finally {
      setActionLoading(false)
    }
  }

  const lastLoginDisplay = user.lastLoginAt
    ? `${relativeTimeShort(user.lastLoginAt)}${sessionDevice ? ` · ${sessionDevice}` : ''}`
    : 'Never'

  return (
    <div className="space-y-5">
      {/* Back link */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/users"
          className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[#00552F] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          All users
        </Link>
        {isSuperAdmin && !isDeleted && user.role !== 'super_admin' && (
          <div className="flex items-center gap-2">
            {sessionActive && (
              <button
                type="button"
                onClick={handleRevokeSession}
                disabled={actionLoading}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#DCE4DD] bg-white px-3 text-[12px] font-semibold text-[#55605A] hover:bg-[#F1F5EE]"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out session
              </button>
            )}
            <ChangeRoleButton
              userId={user.id}
              userName={user.name || user.mobileNumber}
              currentRole={user.role}
              onChanged={() => refreshUser()}
            />
            <button
              type="button"
              onClick={() => { setDeleteConfirm(''); setDeleteOpen(true) }}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#F2C7C4] bg-white px-3 text-[12px] font-semibold text-[#A3221B] hover:bg-[#FCEAE8]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
          </div>
        )}
      </div>

      {/* Main 2-column grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[340px_minmax(0,1fr)]">
        {/* Left Column: Profile + Wallet */}
        <div className="space-y-5">
          {/* Profile Card */}
          <div className="rounded-[16px] border border-[#DCE4DD] bg-white p-6">
            <div className="flex items-center gap-4 pb-5">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-[#0C3D28] font-heading text-[20px] font-bold text-[#F2B544]">
                {userInitials(user)}
              </div>
              <div className="min-w-0">
                <h2 className="font-heading truncate text-[19px] font-bold text-[#14201A]">
                  {user.name || 'Unnamed user'}
                </h2>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  {profileStatusPill(user)}
                  <TagPill>
                    {user.role !== 'user'
                      ? user.role.replace(/_/g, ' ')
                      : formatCategoryLabel(user.category)}
                  </TagPill>
                </div>
              </div>
            </div>

            <div className="mb-5">
              <InfoRow label="Mobile" value={user.mobileNumber} />
              <InfoRow label="Email" value={user.email || 'Not linked'} />
              <InfoRow label="Location" value={formatLocationShort(user.district, user.state)} />
              <InfoRow label="Joined" value={formatShortDate(user.createdAt)} />
              <InfoRow label="Last login" value={lastLoginDisplay} />
              <InfoRow label="Language" value={languageName(user.languagePreference)} />
              {user.farmSize && <InfoRow label="Farm size" value={user.farmSize} />}
              {!user.farmSize && user.organizationName && (
                <InfoRow label="Organisation" value={user.organizationName} />
              )}
              {!user.farmSize && !user.organizationName && user.collegeName && (
                <InfoRow label="College" value={user.collegeName} />
              )}
            </div>

            {isPending && isAdminOrSuperAdmin && !isDeleted && (
              <div className="mb-2.5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleVerify}
                  disabled={actionLoading}
                  className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-[10px] bg-[#00552F] text-[13px] font-semibold text-white hover:bg-[#004425] disabled:opacity-50"
                >
                  <CheckCircle className="h-4 w-4" />
                  Verify
                </button>
                <button
                  type="button"
                  onClick={() => setRejectOpen(true)}
                  disabled={actionLoading}
                  className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-[10px] border border-[#F2C7C4] bg-white text-[13px] font-semibold text-[#A3221B] hover:bg-[#FCEAE8] disabled:opacity-50"
                >
                  <XCircle className="h-4 w-4" />
                  Reject
                </button>
              </div>
            )}

            {!isDeleted && (
              <div className="flex items-center gap-2">
                {isAdminOrSuperAdmin && (
                  <button
                    type="button"
                    onClick={openEdit}
                    className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-[10px] border border-[#DCE4DD] bg-white px-3 text-[13px] font-semibold text-[#14201A] transition-colors hover:bg-[#F1F5EE]"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit
                  </button>
                )}
                {isSuperAdmin && user.role !== 'super_admin' && (
                  isLocked ? (
                    <button
                      type="button"
                      onClick={handleReinstate}
                      disabled={actionLoading}
                      className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-[10px] bg-[#00552F] px-3 text-[13px] font-semibold text-white hover:bg-[#004425] disabled:opacity-50"
                    >
                      <PlayCircle className="h-3.5 w-3.5" />
                      {isBanned ? 'Unban' : 'Unsuspend'}
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setSuspendAction('suspend')
                          setSuspendReason('')
                          setSuspendOpen(true)
                        }}
                        className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-[10px] border border-[#DCE4DD] bg-white px-3 text-[13px] font-semibold text-[#14201A] transition-colors hover:bg-[#F1F5EE]"
                      >
                        <Pause className="h-3.5 w-3.5" />
                        Suspend
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSuspendAction('ban')
                          setSuspendReason('')
                          setSuspendOpen(true)
                        }}
                        className="inline-flex h-9 items-center justify-center rounded-[10px] border border-[#F2C7C4] bg-white px-3.5 text-[13px] font-semibold text-[#A3221B] transition-colors hover:bg-[#FCEAE8]"
                      >
                        Ban
                      </button>
                    </>
                  )
                )}
              </div>
            )}
          </div>

          {/* Wallet Card */}
          <div className="rounded-[16px] border border-[#DCE4DD] bg-white p-6">
            <h3 className="font-heading text-[15px] font-bold text-[#14201A]">Wallet</h3>
            <p className="font-heading mt-2 text-[32px] font-bold leading-none tracking-[-0.02em] text-[#14201A] tabular-nums">
              ₹{wallet.balance.toFixed(2)}
            </p>
            <p className="mt-2.5 text-[12.5px] text-[#6B746E]">
              Earned ₹{formatNumber(wallet.totalEarned)} · Withdrawn ₹{formatNumber(wallet.totalWithdrawn)} · {payoutLabel}
            </p>
            <div className="mt-5 flex items-center gap-2.5">
              {isSuperAdmin && wallet.id && (
                <button
                  type="button"
                  onClick={() => setAdjustOpen(true)}
                  className="inline-flex h-9 flex-1 items-center justify-center rounded-[10px] border border-[#DCE4DD] bg-white px-3 text-[13px] font-semibold text-[#14201A] transition-colors hover:bg-[#F1F5EE]"
                >
                  Adjust balance
                </button>
              )}
              <Link
                to={`/wallets?userId=${user.id}`}
                className="inline-flex h-9 flex-1 items-center justify-center rounded-[10px] border border-[#DCE4DD] bg-white px-3 text-[13px] font-semibold text-[#14201A] transition-colors hover:bg-[#F1F5EE]"
              >
                View wallet
              </Link>
            </div>
          </div>
        </div>

        {/* Right Column: KPIs + Recent questions + Account history */}
        <div className="space-y-5">
          {/* 4 KPI cards */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
              <p className="text-[13px] text-[#55605A]">Questions</p>
              <p className="font-heading mt-1.5 text-[28px] font-bold leading-none text-[#14201A] tabular-nums">
                {formatNumber(qStats.totalQuestions)}
              </p>
            </div>
            <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
              <p className="text-[13px] text-[#55605A]">Approved</p>
              <p className="font-heading mt-1.5 text-[28px] font-bold leading-none text-[#14201A] tabular-nums">
                {formatNumber(qStats.approvedQuestions)}
              </p>
            </div>
            <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
              <p className="text-[13px] text-[#55605A]">Rejected</p>
              <p className="font-heading mt-1.5 text-[28px] font-bold leading-none text-[#14201A] tabular-nums">
                {formatNumber(qStats.rejectedQuestions)}
              </p>
            </div>
            <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
              <p className="text-[13px] text-[#55605A]">Tier</p>
              <p className="font-heading mt-1.5 text-[24px] font-bold leading-none text-[#14201A]">
                {tier.name}
              </p>
              <p className="mt-1.5 text-[12px] text-[#6B746E]">
                ₹{tier.rewardPerQuestion} / question
              </p>
            </div>
          </div>

          {/* Recent questions */}
          <div className="overflow-hidden rounded-[16px] border border-[#DCE4DD] bg-white">
            <div className="flex items-center justify-between px-5 py-4">
              <h3 className="font-heading text-[15px] font-bold text-[#14201A]">
                Recent questions
              </h3>
              <Link
                to={`/questions?userId=${user.id}`}
                className="text-[13px] font-semibold text-[#00552F] hover:underline"
              >
                View all {formatNumber(qStats.totalQuestions)}
              </Link>
            </div>
            <div className="overflow-x-auto border-t border-[#EEF1EC]">
              <table className="w-full border-collapse text-[13.5px]">
                <thead>
                  <tr className="border-b border-[#E6EBE5]">
                    <th className="px-5 py-2.5 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">
                      Question
                    </th>
                    <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">
                      Crop
                    </th>
                    <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">
                      Status
                    </th>
                    <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">
                      Submitted
                    </th>
                    <th className="px-5 py-2.5 text-right text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">
                      Reward
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF1EC]">
                  {recentQuestions.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-5 py-10 text-center text-[13px] text-[#6B746E]">
                        No questions submitted yet.
                      </td>
                    </tr>
                  ) : (
                    recentQuestions.map((q) => (
                      <tr key={q.id} className="hover:bg-[#FAFBF9]">
                        <td className="max-w-[300px] px-5 py-3.5 text-[#14201A]">
                          <p className="line-clamp-2 leading-snug">{q.questionText}</p>
                        </td>
                        <td className="px-4 py-3.5">
                          <TagPill className="capitalize">{q.cropType || '—'}</TagPill>
                        </td>
                        <td className="px-4 py-3.5">{questionStatusPill(q.status)}</td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-[#3F4943]">
                          {relativeTimeShort(q.submittedAt)}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 text-right font-semibold text-[#14201A] tabular-nums">
                          {q.rewardAmount != null && q.rewardAmount > 0
                            ? `+₹${q.rewardAmount}`
                            : '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Account history */}
          <div className="rounded-[16px] border border-[#DCE4DD] bg-white px-5 py-4">
            <h3 className="font-heading text-[15px] font-bold text-[#14201A] mb-3">
              Account history
            </h3>
            {history.length === 0 ? (
              <p className="py-6 text-center text-[13px] text-[#6B746E]">
                No account history recorded yet.
              </p>
            ) : (
              <div className="divide-y divide-[#EEF1EC]">
                {history.map((item, idx) => (
                  <div
                    key={`${item.date}-${idx}`}
                    className="grid grid-cols-[120px_1fr] items-baseline gap-4 py-3 text-[13.5px] first:pt-1 last:pb-1"
                  >
                    <span className="text-[#6B746E] tabular-nums">
                      {formatShortDate(item.date)}
                    </span>
                    <span className="text-[#14201A]">{item.description}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Edit Profile Dialog */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Edit user profile</DialogTitle>
            <DialogDescription>Update profile details for {user.name || user.mobileNumber}.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label htmlFor="edit-name">Full name</Label>
              <Input
                id="edit-name"
                value={editForm.name}
                onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="edit-email">Email</Label>
              <Input
                id="edit-email"
                type="email"
                value={editForm.email}
                onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="edit-district">District</Label>
                <Input
                  id="edit-district"
                  value={editForm.district}
                  onChange={(e) => setEditForm((f) => ({ ...f, district: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-state">State</Label>
                <Input
                  id="edit-state"
                  value={editForm.state}
                  onChange={(e) => setEditForm((f) => ({ ...f, state: e.target.value }))}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="edit-lang">Language</Label>
                <Select
                  value={editForm.languagePreference}
                  onValueChange={(v) => setEditForm((f) => ({ ...f, languagePreference: v }))}
                >
                  <SelectTrigger id="edit-lang"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {['en', 'hi', 'mr', 'te', 'ta', 'kn', 'ml', 'pa', 'gu', 'bn'].map((c) => (
                      <SelectItem key={c} value={c}>{languageName(c)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-farm">Farm size</Label>
                <Input
                  id="edit-farm"
                  value={editForm.farmSize}
                  placeholder="e.g. 4.5 acres"
                  onChange={(e) => setEditForm((f) => ({ ...f, farmSize: e.target.value }))}
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditOpen(false)}>Cancel</Button>
            <Button
              onClick={handleSaveEdit}
              disabled={actionLoading}
              className="bg-[#00552F] text-white hover:bg-[#004425]"
            >
              {actionLoading ? 'Saving…' : 'Save changes'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Suspend / Ban Dialog */}
      <Dialog open={suspendOpen} onOpenChange={setSuspendOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{suspendAction === 'ban' ? 'Ban user' : 'Suspend user'}</DialogTitle>
            <DialogDescription>
              {suspendAction === 'ban'
                ? 'Permanently block this account from logging in.'
                : 'Temporarily lock this account until reinstated.'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label htmlFor="suspend-reason">Reason</Label>
              <Textarea
                id="suspend-reason"
                rows={3}
                value={suspendReason}
                onChange={(e) => setSuspendReason(e.target.value)}
                placeholder="Provide a clear reason…"
              />
            </div>
            {suspendAction === 'suspend' && (
              <div className="space-y-1">
                <Label htmlFor="suspend-until">Suspend until (optional)</Label>
                <Input
                  id="suspend-until"
                  type="datetime-local"
                  value={suspendUntil}
                  onChange={(e) => setSuspendUntil(e.target.value)}
                />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSuspendOpen(false)}>Cancel</Button>
            <Button
              onClick={handleSuspendBan}
              disabled={actionLoading}
              className={cn(
                suspendAction === 'ban'
                  ? 'bg-[#A3221B] text-white hover:bg-[#8A1C16]'
                  : 'bg-[#00552F] text-white hover:bg-[#004425]',
              )}
            >
              {actionLoading ? 'Processing…' : suspendAction === 'ban' ? 'Confirm ban' : 'Confirm suspend'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reject Profile Dialog */}
      <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reject profile</DialogTitle>
            <DialogDescription>Select a reason to share with the user.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <Select value={rejectReason} onValueChange={setRejectReason}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {PROFILE_REJECTION_REASONS.map((r) => (
                  <SelectItem key={r} value={r}>{r}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Textarea
              rows={3}
              value={rejectRemarks}
              onChange={(e) => setRejectRemarks(e.target.value)}
              placeholder="Optional remarks…"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejectOpen(false)}>Cancel</Button>
            <Button
              onClick={handleReject}
              disabled={actionLoading}
              className="bg-[#A3221B] text-white hover:bg-[#8A1C16]"
            >
              Reject profile
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete User Dialog */}
      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete user</DialogTitle>
            <DialogDescription>
              Type <strong>DELETE</strong> to permanently anonymise this account.
            </DialogDescription>
          </DialogHeader>
          <Input
            value={deleteConfirm}
            onChange={(e) => setDeleteConfirm(e.target.value)}
            placeholder="DELETE"
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteOpen(false)}>Cancel</Button>
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={actionLoading || deleteConfirm !== 'DELETE'}
            >
              Delete user
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Wallet Adjust Modal */}
      <WalletAdjustModal
        open={adjustOpen && !!wallet.id}
        userId={user.id}
        userName={user.name || user.mobileNumber}
        currentBalance={wallet.balance}
        onClose={(newBalance) => {
          setAdjustOpen(false)
          if (newBalance !== undefined) refreshUser()
        }}
      />
    </div>
  )
}
