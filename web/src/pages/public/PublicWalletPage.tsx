/**
 * Public Wallet Page — mirrors mobile/src/screens/Wallet/WalletScreen.tsx
 *
 * Shows the authenticated public user's wallet:
 *  • Available Balance hero card with min-withdrawal pill
 *  • 3-stat grid (Earned / Withdrawn / Pending)
 *  • "Earn ₹X more to unlock withdrawals" info banner
 *  • Transaction History with type/source/status filter pills
 *  • Transaction detail dialog
 *  • Empty state
 */
import { useState, useEffect, useCallback, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { walletApi, questionApi, getErrorMessage } from '@/api/client'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ArrowDown, ArrowUp, Building2, Info, Loader2, Receipt, Smartphone, X } from 'lucide-react'
import { cn, formatINRFull } from '@/lib/utils'
import { toast } from 'sonner'
import { REWARD_TIERS } from '@/constants/public'
import type { Transaction, PaymentDetail } from '@/types'

// ─── Filter types ────────────────────────────────────────────────────────────

type TxSource = 'all' | 'reward' | 'withdrawal' | 'refund' | 'adjustment'

const TX_STATUS_COLORS: Record<string, string> = {
  pending:   'bg-warning text-white',
  completed: 'bg-success text-white',
  failed:    'bg-destructive text-white',
  reversed:  'bg-muted text-muted-foreground',
  rejected:  'bg-destructive text-white',
}

function txSourceLabel(t: (key: string) => string, source: string): string {
  switch (source) {
    case 'reward':     return t('wallet.sourceReward')
    case 'withdrawal': return t('wallet.sourceWithdrawal')
    case 'refund':     return t('wallet.sourceRefund')
    case 'adjustment': return t('wallet.sourceAdjustment')
    default:           return source
  }
}

function txStatusLabel(t: (key: string) => string, status: string): string {
  switch (status) {
    case 'completed': return t('wallet.statusCompleted')
    case 'pending':   return t('wallet.statusPending')
    case 'failed':    return t('wallet.statusFailed')
    case 'reversed':  return t('wallet.statusReversed')
    default:          return status
  }
}

const TX_TYPE_COLORS: Record<string, string> = {
  credit: 'text-success',
  debit:  'text-destructive',
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit', hour12: true,
    })
  } catch {
    return '—'
  }
}

// ─── Transaction detail dialog ───────────────────────────────────────────────

interface TxDetailProps {
  tx: Transaction | null
  open: boolean
  onClose: () => void
}
function TxDetailDialog({ tx, open, onClose }: TxDetailProps) {
  const { t } = useTranslation()
  if (!tx) return null
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="p-5 sm:p-6">
        <DialogHeader>
          <DialogTitle>{t('wallet.txDetail')}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <div className="rounded-md border border-border-subtle bg-muted/30 p-3 text-center">
            <p className="text-[11px] sm:text-[11px] sm:text-xs uppercase tracking-wider text-text-tertiary">{t('wallet.withdrawal.amount')}</p>
            <p className={cn('mt-1 text-xl sm:text-2xl font-extrabold tabular-nums', TX_TYPE_COLORS[tx.type] ?? 'text-foreground')}>
              {tx.type === 'credit' ? '+' : '−'}₹{formatINRFull(Number(tx.amount))}
            </p>
            {tx.balanceAfter != null && (
              <p className="mt-1 text-[11px] tabular-nums text-text-tertiary">
                {t('wallet.txBalanceAfter')}: ₹{formatINRFull(Number(tx.balanceAfter))}
              </p>
            )}
          </div>
          <Row label={t('wallet.txType')} value={<span className="capitalize">{tx.type === 'credit' ? t('wallet.credit') : t('wallet.debit')}</span>} />
          <Row label={t('wallet.txSource')} value={txSourceLabel(t, tx.source)} />
          <Row label={t('submissions.status')} value={
            <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider', TX_STATUS_COLORS[tx.status] ?? 'bg-muted text-muted-foreground')}>
              {tx.status}
            </span>
          } />
          {tx.description && <Row label={t('wallet.txDescription')} value={tx.description} />}
          {tx.referenceId && <Row label={t('publicWalletPage.reference')} value={<span className="font-mono text-[11px] sm:text-[11px] sm:text-xs">{tx.referenceId}</span>} />}
          {tx.rejectionReason && <Row label={t('wallet.rejectionReason')} value={<span className="text-destructive">{tx.rejectionReason}</span>} />}
          <Row label={t('wallet.txDate')} value={formatDateTime(tx.createdAt)} />
        </div>
      </DialogContent>
    </Dialog>
  )
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="grid grid-cols-3 gap-2 text-xs sm:text-xs sm:text-sm">
      <span className="text-text-tertiary">{label}</span>
      <div className="col-span-2 font-medium text-foreground">{value}</div>
    </div>
  )
}

const FONT_HEADING = "font-['Plus_Jakarta_Sans',system-ui,sans-serif]"
const PAGE_SIZE = 8
const SOURCE_FILTERS: { key: TxSource; labelKey: string }[] = [
  { key: 'all', labelKey: 'wallet.filterAll' },
  { key: 'reward', labelKey: 'walletUi.rewards' },
  { key: 'withdrawal', labelKey: 'walletUi.withdrawals' },
  { key: 'adjustment', labelKey: 'walletUi.adjustments' },
]
const TX_PILL: Record<string, string> = {
  completed: 'bg-[#DCEFE0] text-[#00552F] dark:bg-emerald-950/40 dark:text-emerald-300',
  pending: 'bg-[#FFF1C9] text-[#6E4700] dark:bg-amber-950/40 dark:text-amber-300',
  failed: 'bg-[#FCE4E1] text-[#8A1C13] dark:bg-rose-950/40 dark:text-rose-300',
  reversed: 'bg-[#EFEDE4] text-[#3F4943] dark:bg-surface-variant dark:text-text-secondary',
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
  } catch {
    return ''
  }
}

// ─── Main page ───────────────────────────────────────────────────────────────

export function PublicWalletPage() {
  const { t } = useTranslation()
  const [balance, setBalance] = useState<number | null>(null)
  const [minWithdrawal, setMinWithdrawal] = useState<number>(50)
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [loading, setLoading] = useState(true)
  const [approved, setApproved] = useState(0)
  const [payoutMethods, setPayoutMethods] = useState<PaymentDetail[]>([])
  // Totals and the list come from the latest 100 transactions; the table pages through them locally.
  const fetchLimit = 100

  const [filterSource, setFilterSource] = useState<TxSource>('all')
  const [page, setPage] = useState(1)
  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null)

  const fetchData = useCallback(async () => {
    try {
      const [balRes, cfgRes, txRes, statsRes, detailsRes] = await Promise.allSettled([
        walletApi.getBalance(),
        walletApi.getWalletConfig(),
        walletApi.getTransactions({ page: 1, limit: fetchLimit }),
        questionApi.getMyStats(),
        walletApi.getPaymentDetails(),
      ])
      if (balRes.status === 'fulfilled') setBalance(Number(balRes.value.balance ?? 0))
      if (cfgRes.status === 'fulfilled') setMinWithdrawal(Number(cfgRes.value.minWithdrawalAmount ?? 50))
      if (txRes.status === 'fulfilled') setTransactions(txRes.value.transactions ?? [])
      if (statsRes.status === 'fulfilled') setApproved(Number((statsRes.value as { totalApproved?: number }).totalApproved ?? 0))
      if (detailsRes.status === 'fulfilled') setPayoutMethods(detailsRes.value)
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to load wallet data.'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetchData() }, [fetchData])

  const filtered = useMemo(
    () => transactions.filter((tx) => filterSource === 'all' || tx.source === filterSource || (filterSource === 'adjustment' && tx.source === 'refund')),
    [transactions, filterSource],
  )
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const pageItems = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
  const showFrom = filtered.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1
  const showTo = Math.min(page * PAGE_SIZE, filtered.length)

  // Totals over the loaded transactions.
  const totalEarned = useMemo(() =>
    transactions
      .filter((tx) => tx.type === 'credit' && tx.status === 'completed' && tx.source === 'reward')
      .reduce((sum, tx) => sum + Number(tx.amount), 0),
    [transactions])
  const totalWithdrawn = useMemo(() =>
    transactions
      .filter((tx) => tx.source === 'withdrawal' && tx.status === 'completed')
      .reduce((sum, tx) => sum + Number(tx.amount), 0),
    [transactions])

  const belowMin = (balance ?? 0) < minWithdrawal
  const tierIdx = (() => {
    for (let i = REWARD_TIERS.length - 1; i >= 0; i--) if (approved >= REWARD_TIERS[i].min) return i
    return 0
  })()
  const tierNames = [t('home.bronze'), t('home.silver'), t('home.gold')]
  const primaryMethod = payoutMethods.find((d) => d.status === 'verified') ?? payoutMethods[0]

  // ── Withdraw modal ──
  const [withdrawOpen, setWithdrawOpen] = useState(false)
  const [withdrawAmount, setWithdrawAmount] = useState('')
  const [withdrawing, setWithdrawing] = useState(false)
  const [selectedPaymentDetailId, setSelectedPaymentDetailId] = useState<string | null>(null)
  const [loadingDetails, setLoadingDetails] = useState(false)
  const [payoutError, setPayoutError] = useState('')

  const parsedAmount = parseFloat(withdrawAmount)
  const isValidAmount = !isNaN(parsedAmount) && parsedAmount >= minWithdrawal && parsedAmount <= (balance ?? 0)

  function resetWithdrawForm() {
    setWithdrawAmount('')
    setPayoutError('')
    setSelectedPaymentDetailId(null)
  }

  async function loadPaymentDetails() {
    setLoadingDetails(true)
    try {
      const items = await walletApi.getPaymentDetails()
      setPayoutMethods(items)
      setSelectedPaymentDetailId(items.find((d) => d.status === 'verified')?.id ?? null)
    } catch {
      toast.error(t('wallet.loadPaymentDetailsError'))
    } finally {
      setLoadingDetails(false)
    }
  }

  function openWithdraw() {
    if (belowMin) {
      toast.error(t('wallet.minWithdrawalError', { amount: minWithdrawal }))
      return
    }
    resetWithdrawForm()
    setWithdrawOpen(true)
    loadPaymentDetails()
  }

  async function handleWithdraw() {
    const selected = payoutMethods.find((d) => d.id === selectedPaymentDetailId)
    if (!selected) {
      setPayoutError(t('wallet.paymentMethodRequired'))
      return
    }
    if (selected.status !== 'verified') {
      setPayoutError(t('wallet.paymentMethodNotVerified'))
      return
    }
    setWithdrawing(true)
    try {
      await walletApi.withdraw({ amount: parsedAmount, paymentDetailId: selected.id })
      toast.success(t('wallet.success'))
      setWithdrawOpen(false)
      resetWithdrawForm()
      fetchData()
    } catch (err) {
      setPayoutError(getErrorMessage(err, t('wallet.failed')))
    } finally {
      setWithdrawing(false)
    }
  }

  if (loading && balance === null) {
    return (
      <div className="mx-auto flex max-w-6xl items-center justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    )
  }

  const quickAmounts = Array.from(
    new Set([minWithdrawal, minWithdrawal * 2].filter((a) => a <= (balance ?? 0))),
  )
  const money = (n: number) => `₹${formatINRFull(n)}`
  const chipClass = (active: boolean) => cn(
    'h-10 rounded-xl border text-sm font-bold transition-colors',
    active ? 'border-primary bg-[#E3EFE5] text-primary dark:bg-primary/20' : 'border-border-subtle bg-card text-foreground hover:border-primary/40',
  )

  return (
    <>
      <div className="mx-auto max-w-6xl space-y-5">
        {/* Mobile title (the shared header shows it from md up) */}
        <div className="md:hidden">
          <h1 className={cn('text-2xl font-bold text-foreground', FONT_HEADING)}>{t('wallet.title')}</h1>
          <p className="mt-0.5 text-[13px] text-text-secondary">{t('walletUi.subtitle')}</p>
        </div>

        <div className="flex items-start gap-3 rounded-xl border border-warning/30 bg-warning/10 p-4 text-warning">
          <Info className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <h3 className="text-sm font-bold">{t('wallet.comingSoonTitle')}</h3>
            <p className="mt-1 text-xs opacity-90">{t('wallet.comingSoonDesc')}</p>
          </div>
        </div>

        {/* ── Balance + payout + tiers ── */}
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
          <div className="relative overflow-hidden rounded-2xl bg-[#0B3B27] p-6 text-[#F1F5EE] sm:p-7">
            <svg aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-32 w-full opacity-[0.12]" viewBox="0 0 640 160" preserveAspectRatio="none" fill="none">
              <path d="M0 150C160 70 320 70 640 150" stroke="#CFE3D4" strokeWidth="2" />
              <path d="M0 110C160 30 320 30 640 110" stroke="#CFE3D4" strokeWidth="2" />
            </svg>
            <div className="relative">
              <p className="text-sm text-[#C4D6CA]">{t('wallet.availableBalance')}</p>
              <p className={cn('mt-2 text-[44px] font-bold leading-none tabular-nums', FONT_HEADING)}>{money(balance ?? 0)}</p>
              <div className="mt-5 flex gap-8">
                <div>
                  <p className="text-xs text-[#C4D6CA]">{t('walletUi.totalEarned')}</p>
                  <p className="mt-0.5 text-base font-bold tabular-nums">{money(totalEarned)}</p>
                </div>
                <div>
                  <p className="text-xs text-[#C4D6CA]">{t('wallet.withdrawn')}</p>
                  <p className="mt-0.5 text-base font-bold tabular-nums">{money(totalWithdrawn)}</p>
                </div>
              </div>
              <div className="mt-6 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={openWithdraw}
                  className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#F2B544] px-5 text-[15px] font-bold text-[#2B1D00] transition-colors hover:bg-[#f5c262] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
                >
                  <ArrowUp className="h-4 w-4" />
                  {t('walletUi.withdrawMoney')}
                </button>
                <span className="text-[13px] text-[#C4D6CA]">{t('walletUi.minimum', { amount: money(minWithdrawal) })}</span>
              </div>
            </div>
          </div>

          <div className="space-y-5">
            <div className="flex items-center gap-3 rounded-2xl border border-border-subtle bg-card p-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#E3EFE5] text-primary dark:bg-primary/20">
                {primaryMethod?.payoutMethod === 'bank_transfer' ? <Building2 className="h-5 w-5" /> : <Smartphone className="h-5 w-5" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs text-text-secondary">{t('wallet.payoutMethod')}</p>
                <p className="truncate text-[15px] font-bold text-foreground">
                  {primaryMethod
                    ? primaryMethod.payoutMethod === 'upi'
                      ? `UPI · ${primaryMethod.displayValue}`
                      : `${primaryMethod.bankName ?? 'Bank'} · ${primaryMethod.displayValue}`
                    : t('paymentMethods.emptyTitle')}
                </p>
              </div>
              {primaryMethod?.status === 'verified' && (
                <span className="hidden items-center gap-1 rounded-full bg-[#DCEFE0] px-2.5 py-1 text-xs font-bold text-[#00552F] sm:inline-flex dark:bg-emerald-950/40 dark:text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-current" />
                  {t('walletUi.verified')}
                </span>
              )}
              <Link to="/home/payment-methods" className="shrink-0 text-sm font-bold text-primary hover:underline">
                {primaryMethod ? t('walletUi.manage') : t('walletUi.add')}
              </Link>
            </div>

            <div className="rounded-2xl border border-border-subtle bg-card p-5">
              <h2 className={cn('text-lg font-bold text-foreground', FONT_HEADING)}>{t('walletUi.rewardTier')}</h2>
              <div className="mt-4 grid grid-cols-3 gap-3">
                {REWARD_TIERS.map((tier, i) => {
                  const current = i === tierIdx
                  const caption = i < tierIdx ? t('walletUi.completed') : current ? t('walletUi.youreHere') : t('walletUi.next')
                  return (
                    <div
                      key={tier.min}
                      className={cn(
                        'rounded-xl border p-3',
                        current ? 'border-primary bg-[#E3EFE5] dark:bg-primary/15' : 'border-border-subtle bg-card',
                      )}
                    >
                      <p className={cn('text-[10px] font-bold uppercase tracking-wide', current ? 'text-primary' : 'text-text-secondary')}>{caption}</p>
                      <p className="mt-1 text-sm font-bold text-foreground">{tierNames[i]}</p>
                      <p className="mt-1.5 text-foreground">
                        <span className={cn('text-xl font-bold', FONT_HEADING)}>₹{tier.reward}</span>
                        <span className="text-[11px] text-text-secondary"> {t('walletUi.perQuestion')}</span>
                      </p>
                      <p className="mt-1 text-[11px] text-text-secondary">{t('walletUi.approvedRange', { min: tier.min, max: tier.max })}</p>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        </div>

        {/* ── Transactions ── */}
        <div className="overflow-hidden rounded-2xl border border-border-subtle bg-card">
          <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
            <h2 className={cn('text-lg font-bold text-foreground', FONT_HEADING)}>{t('walletUi.transactions')}</h2>
            <div className="-mx-1 flex gap-2 overflow-x-auto px-1">
              {SOURCE_FILTERS.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => { setFilterSource(f.key); setPage(1) }}
                  className={cn(
                    'h-9 shrink-0 rounded-full border px-4 text-sm font-bold transition-colors',
                    filterSource === f.key
                      ? 'border-[#14201A] bg-[#14201A] text-white dark:border-foreground dark:bg-foreground dark:text-background'
                      : 'border-border-subtle bg-card text-foreground hover:border-primary/40',
                  )}
                >
                  {t(f.labelKey)}
                </button>
              ))}
            </div>
          </div>

          {pageItems.length === 0 ? (
            <div className="border-t border-border-subtle py-12 text-center">
              <Receipt className="mx-auto h-10 w-10 text-text-tertiary/60" strokeWidth={1.5} />
              <p className="mt-3 text-sm font-bold text-foreground">{t('wallet.noTransactions')}</p>
              <p className="mt-1 text-xs text-text-secondary">{t('wallet.noTransactionsDesc')}</p>
            </div>
          ) : (
            <>
              <div className="hidden grid-cols-[1.1fr_2.3fr_1.1fr_1.1fr_1fr] gap-4 border-y border-border-subtle bg-[#F6F5EF]/60 px-5 py-3 text-xs font-bold uppercase tracking-wide text-text-secondary md:grid dark:bg-surface-variant/40">
                <span>{t('walletUi.colType')}</span>
                <span>{t('walletUi.colDetails')}</span>
                <span>{t('walletUi.colDate')}</span>
                <span>{t('walletUi.colStatus')}</span>
                <span className="text-right">{t('walletUi.colAmount')}</span>
              </div>
              <ul className="divide-y divide-border-subtle border-t border-border-subtle md:border-t-0">
                {pageItems.map((tx) => {
                  const credit = tx.type === 'credit'
                  const amount = `${credit ? '+' : '−'}₹${formatINRFull(Number(tx.amount))}`
                  const pill = (
                    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold', TX_PILL[tx.status] ?? TX_PILL.reversed)}>
                      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
                      {txStatusLabel(t, tx.status)}
                    </span>
                  )
                  return (
                    <li key={tx.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedTx(tx)}
                        className="grid w-full grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1 px-4 py-4 text-left transition-colors hover:bg-surface-variant/40 md:grid-cols-[1.1fr_2.3fr_1.1fr_1.1fr_1fr] md:gap-4 md:px-5"
                      >
                        <span className="flex items-center gap-3">
                          <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', credit ? 'bg-[#E3EFE5] text-primary dark:bg-primary/20' : 'bg-[#EFEDE4] text-foreground dark:bg-surface-variant')}>
                            {credit ? <ArrowDown className="h-4 w-4" /> : <ArrowUp className="h-4 w-4" />}
                          </span>
                          <span className="hidden text-[15px] font-bold text-foreground md:inline">{txSourceLabel(t, tx.source)}</span>
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-[15px] font-bold text-foreground md:hidden">{txSourceLabel(t, tx.source)}</span>
                          <span className="block truncate text-[13px] text-text-secondary md:text-sm">{tx.description ?? '—'}</span>
                          <span className="mt-1 block text-xs text-text-tertiary md:hidden">{formatDate(tx.createdAt)}</span>
                        </span>
                        <span className="hidden text-sm text-text-secondary md:block">{formatDate(tx.createdAt)}</span>
                        <span className="hidden md:block">{pill}</span>
                        <span className="text-right">
                          <span className={cn('block text-[15px] font-bold tabular-nums', credit ? 'text-primary' : 'text-foreground')}>{amount}</span>
                          <span className="mt-1 inline-block md:hidden">{pill}</span>
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
              <div className="flex items-center justify-between gap-3 border-t border-border-subtle px-5 py-4">
                <span className="text-sm text-text-secondary">{t('walletUi.showing', { start: showFrom, end: showTo, total: filtered.length })}</span>
                <div className="flex items-center gap-2">
                  <Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)} className="h-10 rounded-xl px-4 font-bold">{t('walletUi.previous')}</Button>
                  <Button variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)} className="h-10 rounded-xl px-4 font-bold">{t('walletUi.nextPage')}</Button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      <TxDetailDialog tx={selectedTx} open={selectedTx !== null} onClose={() => setSelectedTx(null)} />

      {/* ── Withdraw money ── */}
      <Dialog open={withdrawOpen} onOpenChange={(v) => !v && !withdrawing && setWithdrawOpen(false)}>
        <DialogContent hideCloseButton className="max-w-[420px] rounded-2xl p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <DialogTitle className={cn('text-xl font-bold text-foreground', FONT_HEADING)}>{t('walletUi.withdrawMoney')}</DialogTitle>
              <p className="mt-1 text-xs text-text-secondary">
                {t('walletUi.availableMin', { balance: money(balance ?? 0), min: money(minWithdrawal) })}
              </p>
            </div>
            <button
              type="button"
              onClick={() => !withdrawing && setWithdrawOpen(false)}
              aria-label={t('common.close')}
              className="rounded-full p-1.5 text-foreground hover:bg-surface-variant"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="mt-4 space-y-4">
            <div>
              <label htmlFor="wd-amount" className="text-xs font-bold text-foreground">{t('walletUi.amount')}</label>
              <div className="mt-1.5 flex h-14 items-center gap-1 rounded-xl border-2 border-primary/60 bg-[#E3EFE5]/60 px-3 focus-within:border-primary dark:bg-primary/10">
                <span className={cn('text-2xl font-bold text-foreground', FONT_HEADING)}>₹</span>
                <input
                  id="wd-amount"
                  type="text"
                  inputMode="decimal"
                  placeholder={String(minWithdrawal)}
                  value={withdrawAmount}
                  onChange={(e) => setWithdrawAmount(e.target.value.replace(/[^0-9.]/g, ''))}
                  maxLength={8}
                  autoFocus
                  className={cn('h-full w-full border-0 bg-transparent p-0 text-2xl font-bold text-foreground outline-none focus:outline-none focus:ring-0', FONT_HEADING)}
                />
              </div>
              {!isValidAmount && withdrawAmount.length > 0 && (
                <p className="mt-1.5 text-xs font-medium text-destructive">
                  {!isNaN(parsedAmount) && parsedAmount > (balance ?? 0)
                    ? t('wallet.exceedBalance')
                    : t('wallet.minWithdrawalError', { amount: minWithdrawal.toLocaleString('en-IN') })}
                </p>
              )}
              <div className="mt-3 grid grid-cols-3 gap-2">
                {quickAmounts.map((a) => (
                  <button key={a} type="button" onClick={() => setWithdrawAmount(String(a))} className={chipClass(parsedAmount === a)}>
                    ₹{a}
                  </button>
                ))}
                {(balance ?? 0) > 0 && (
                  <button type="button" onClick={() => setWithdrawAmount(String(balance ?? 0))} className={chipClass(parsedAmount === (balance ?? 0))}>
                    {t('walletUi.all', { amount: money(balance ?? 0) })}
                  </button>
                )}
              </div>
            </div>

            <div>
              <p className="text-xs font-bold text-foreground">{t('walletUi.payTo')}</p>
              {loadingDetails ? (
                <div className="flex justify-center py-4"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>
              ) : payoutMethods.length === 0 ? (
                <div className="mt-2 rounded-xl border border-warning/30 bg-warning/10 p-3 text-center">
                  <p className="text-sm font-bold text-warning">{t('paymentMethods.emptyTitle')}</p>
                  <Link to="/home/payment-methods" className="mt-1 inline-block text-xs font-semibold text-primary underline" onClick={() => setWithdrawOpen(false)}>
                    {t('profile.paymentMethods')}
                  </Link>
                </div>
              ) : (
                <div className="mt-2 space-y-2">
                  {payoutMethods.map((detail) => {
                    const verified = detail.status === 'verified'
                    const selected = selectedPaymentDetailId === detail.id
                    return (
                      <button
                        key={detail.id}
                        type="button"
                        disabled={!verified}
                        onClick={() => { setSelectedPaymentDetailId(detail.id); setPayoutError('') }}
                        className={cn(
                          'flex w-full items-center gap-3 rounded-xl border p-3 text-left transition-colors',
                          selected ? 'border-2 border-primary bg-[#E3EFE5]/60 dark:bg-primary/10' : 'border-border-subtle bg-card',
                          !verified && 'cursor-not-allowed opacity-70',
                        )}
                      >
                        <span className={cn('flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2', selected ? 'border-primary' : 'border-border')}>
                          {selected && <span className="h-2.5 w-2.5 rounded-full bg-primary" />}
                        </span>
                        {detail.payoutMethod === 'upi' ? <Smartphone className="h-4 w-4 shrink-0 text-text-secondary" /> : <Building2 className="h-4 w-4 shrink-0 text-text-secondary" />}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-bold text-foreground">
                            {detail.payoutMethod === 'upi' ? 'UPI' : detail.bankName ?? 'Bank'}
                          </span>
                          <span className="block truncate text-xs text-text-secondary">
                            {detail.payoutMethod === 'upi' ? detail.displayValue : `A/c ${detail.displayValue}`}
                          </span>
                        </span>
                        <span className={cn(
                          'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold',
                          verified ? 'bg-[#DCEFE0] text-[#00552F] dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-[#FFF1C9] text-[#6E4700] dark:bg-amber-950/40 dark:text-amber-300',
                        )}>
                          <span className="h-1.5 w-1.5 rounded-full bg-current" />
                          {verified ? t('walletUi.verified') : t('walletUi.verificationPending')}
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>

            {payoutError && <p className="text-xs font-medium text-destructive">{payoutError}</p>}
          </div>

          <div className="mt-5 flex justify-end gap-3">
            <Button variant="outline" disabled={withdrawing} onClick={() => setWithdrawOpen(false)} className="h-11 rounded-xl px-5 font-bold">
              {t('wallet.cancel')}
            </Button>
            <Button disabled={!isValidAmount || !selectedPaymentDetailId || withdrawing} onClick={handleWithdraw} className="h-11 rounded-xl px-5 font-bold">
              {withdrawing ? <Loader2 className="h-4 w-4 animate-spin" /> : t('walletUi.withdrawAmount', { amount: isValidAmount ? money(parsedAmount) : '' }).trim()}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}

export default PublicWalletPage
