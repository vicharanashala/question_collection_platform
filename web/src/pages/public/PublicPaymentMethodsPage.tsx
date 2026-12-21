/**
 * Public Payment Methods Page — mirrors
 * mobile/src/screens/Wallet/PaymentDetailsScreen.tsx
 *
 * Layout matches the mobile screenshots:
 *   • Header: back arrow · "Payment Methods" · + (or X in add mode)
 *   • Teal info banner: "Payment methods are verified with a ₹1
 *     micro-transaction before use."
 *   • Empty state: wallet icon + "No payment methods" + helper text
 *   • Add Payment Method panel (toggle UPI / Bank Account) with the same
 *     fields and validation as mobile
 *
 * Web caveat: the native Razorpay SDK is required to complete the ₹1
 * micro-transaction verification. On submission we call the backend to
 * create the payment detail, then surface a clear notice that the user
 * must complete verification in the mobile app.
 */
import { useState, useEffect, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { walletApi, getErrorMessage } from '@/api/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import { Info, Building2, Loader2, AlertCircle, Smartphone, Trash2 } from 'lucide-react'
import type { ReactNode } from 'react'

// ─── Types & helpers ────────────────────────────────────────────────────────

type PaymentDetailStatus = 'pending' | 'in_progress' | 'verified' | 'failed'

interface PaymentDetail {
  id: string
  payoutMethod: 'upi' | 'bank_transfer'
  status: PaymentDetailStatus
  displayValue: string
  bankName: string | null
  ifsc: string | null
  accountHolderName: string | null
  verifiedAt: string | null
  createdAt: string
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  try {
    return new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
  } catch {
    return '—'
  }
}

// Validation regexes mirror mobile/src/screens/Wallet/PaymentDetailsScreen.tsx
const RE_UPI   = /^[a-zA-Z0-9.\-_]{2,50}@[a-zA-Z0-9]{2,15}$/
const RE_ACCT  = /^\d{9,18}$/
const RE_IFSC  = /^[A-Z]{4}0[A-Z0-9]{6}$/

// ─── Add Payment Method form ─────────────────────────────────────────────────

const FONT_HEADING = "font-['Plus_Jakarta_Sans',system-ui,sans-serif]"
// Adding / removing methods stays switched off while payments are "coming soon".
const ACTIONS_DISABLED = true

function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      <Label htmlFor={id} className="text-sm font-bold text-foreground">{label}</Label>
      <div className="mt-1.5">{children}</div>
      {hint && <p className="mt-1.5 text-xs text-text-secondary">{hint}</p>}
    </div>
  )
}

interface AddPaymentFormProps {
  onSuccess: () => void
}

function AddPaymentForm({ onSuccess }: AddPaymentFormProps) {
  const { t } = useTranslation()
  const [payoutMethod, setPayoutMethod] = useState<'upi' | 'bank_transfer'>('bank_transfer')
  const [upiId, setUpiId] = useState('')
  const [accountNumber, setAccountNumber] = useState('')
  const [confirmAccountNumber, setConfirmAccountNumber] = useState('')
  const [ifsc, setIfsc] = useState('')
  const [accountHolderName, setAccountHolderName] = useState('')
  const [bankName, setBankName] = useState('')
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  function reset() {
    setUpiId('')
    setAccountNumber('')
    setConfirmAccountNumber('')
    setIfsc('')
    setAccountHolderName('')
    setBankName('')
    setFormError('')
  }

  function validate(): boolean {
    if (payoutMethod === 'upi') {
      if (!upiId || !RE_UPI.test(upiId)) {
        setFormError(t('wallet.enterUpiId'))
        return false
      }
    } else {
      if (!accountNumber || !RE_ACCT.test(accountNumber)) {
        setFormError(t('paymentMethods.errors.invalidAccountNumber'))
        return false
      }
      if (accountNumber !== confirmAccountNumber) {
        setFormError(t('paymentMethods.errors.accountMismatch'))
        return false
      }
      if (!ifsc || !RE_IFSC.test(ifsc.toUpperCase())) {
        setFormError(t('paymentMethods.errors.invalidIfsc'))
        return false
      }
      if (!accountHolderName || accountHolderName.trim().length < 2) {
        setFormError(t('paymentMethods.errors.missingHolderName'))
        return false
      }
    }
    setFormError('')
    return true
  }

  async function handleSubmit() {
    if (!validate()) return
    setSubmitting(true)
    try {
      const data = payoutMethod === 'upi'
        ? { payoutMethod, upiId: upiId.trim() }
        : {
            payoutMethod,
            accountNumber: accountNumber.trim(),
            confirmAccountNumber: confirmAccountNumber.trim(),
            ifsc: ifsc.trim().toUpperCase(),
            accountHolderName: accountHolderName.trim(),
            bankName: bankName.trim() || undefined,
          }
      const res = await walletApi.addPaymentDetail(data)
      toast.success(res.message ?? t('paymentMethods.toastAdded'))
      reset()
      onSuccess()
    } catch (e) {
      setFormError(getErrorMessage(e, t('paymentMethods.toastAddError')))
    } finally {
      setSubmitting(false)
    }
  }

  const inputCls = 'h-12 rounded-xl border-border bg-card text-[15px]'
  const tabCls = (active: boolean) => cn(
    'h-10 flex-1 rounded-lg text-sm font-bold transition-colors',
    active ? 'bg-card text-foreground shadow-sm' : 'text-text-secondary hover:text-foreground',
  )

  return (
    <section className={cn('rounded-2xl border border-border-subtle bg-card p-6', ACTIONS_DISABLED && 'opacity-60')}>
      <h2 className={cn('text-xl font-bold text-foreground', FONT_HEADING)}>{t('paymentMethods.addFormTitle')}</h2>

      <div className="mt-4 flex gap-1 rounded-xl bg-[#EFEDE4] p-1 dark:bg-surface-variant">
        <button type="button" className={tabCls(payoutMethod === 'upi')} onClick={() => { setPayoutMethod('upi'); setFormError('') }}>
          {t('wallet.upiTab')}
        </button>
        <button type="button" className={tabCls(payoutMethod === 'bank_transfer')} onClick={() => { setPayoutMethod('bank_transfer'); setFormError('') }}>
          {t('wallet.bankTab')}
        </button>
      </div>

      <div className="mt-5 space-y-4">
        {payoutMethod === 'upi' ? (
          <Field id="pm-upi" label={t('wallet.withdrawal.upiId')}>
            <Input
              id="pm-upi"
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              placeholder={t('wallet.upiIdPlaceholder')}
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              className={inputCls}
              disabled={ACTIONS_DISABLED}
            />
          </Field>
        ) : (
          <>
            <Field id="pm-holder" label={t('wallet.accountHolderName')}>
              <Input id="pm-holder" value={accountHolderName} onChange={(e) => setAccountHolderName(e.target.value)} placeholder={t('paymentUi.holderPlaceholder')} className={inputCls} disabled={ACTIONS_DISABLED} />
            </Field>
            <Field id="pm-acct" label={t('wallet.accountNumber')}>
              <Input id="pm-acct" value={accountNumber} onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, ''))} placeholder={t('paymentUi.accountPlaceholder')} inputMode="numeric" className={inputCls} disabled={ACTIONS_DISABLED} />
            </Field>
            <Field id="pm-acct2" label={t('paymentUi.confirmAccount')}>
              <Input id="pm-acct2" value={confirmAccountNumber} onChange={(e) => setConfirmAccountNumber(e.target.value.replace(/\D/g, ''))} placeholder={t('paymentUi.reenterAccount')} inputMode="numeric" className={inputCls} disabled={ACTIONS_DISABLED} />
            </Field>
            <Field id="pm-ifsc" label={t('wallet.ifscCode')} hint={t('paymentUi.ifscHint')}>
              <Input id="pm-ifsc" value={ifsc} onChange={(e) => setIfsc(e.target.value.toUpperCase())} placeholder={t('paymentUi.ifscPlaceholder')} maxLength={11} autoCapitalize="characters" className={inputCls} disabled={ACTIONS_DISABLED} />
            </Field>
            <Field id="pm-bank" label={t('paymentUi.bankName')}>
              <Input id="pm-bank" value={bankName} onChange={(e) => setBankName(e.target.value)} placeholder={t('paymentUi.bankPlaceholder')} className={inputCls} disabled={ACTIONS_DISABLED} />
            </Field>
          </>
        )}
      </div>

      {formError && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <p>{formError}</p>
        </div>
      )}

      <div className="mt-6 flex justify-end">
        <Button onClick={handleSubmit} disabled={submitting || ACTIONS_DISABLED} className="h-12 rounded-xl px-8 text-[15px] font-bold">
          {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : t('paymentMethods.addAndVerifyShort')}
        </Button>
      </div>
    </section>
  )
}

// ─── Saved payment method row ────────────────────────────────────────────────

interface SavedItemProps {
  detail: PaymentDetail
  onDelete: (id: string) => void
}
function SavedItem({ detail, onDelete }: SavedItemProps) {
  const { t } = useTranslation()
  const isUpi = detail.payoutMethod === 'upi'
  const verified = detail.status === 'verified'
  const failed = detail.status === 'failed'
  const canDelete = detail.status !== 'in_progress'
  const pillCls = verified
    ? 'bg-[#DCEFE0] text-[#00552F] dark:bg-emerald-950/40 dark:text-emerald-300'
    : failed
      ? 'bg-[#FCE4E1] text-[#8A1C13] dark:bg-rose-950/40 dark:text-rose-300'
      : 'bg-[#FFF1C9] text-[#6E4700] dark:bg-amber-950/40 dark:text-amber-300'
  const pillLabel = verified ? t('status.verified') : failed ? t('paymentMethods.statusFailed') : t('paymentMethods.statusInProgress')
  const title = isUpi ? `UPI · ${detail.displayValue}` : (detail.bankName || t('wallet.withdrawal.bank'))
  const sub = verified && detail.verifiedAt
    ? `${t('paymentMethods.verifiedOn', { date: formatDate(detail.verifiedAt) })} · ${t('paymentUi.usedForWithdrawals')}`
    : isUpi
      ? t('paymentMethods.addedOn', { date: formatDate(detail.createdAt) })
      : `A/c ${detail.displayValue}${detail.ifsc ? ` · ${t('publicPaymentMethodsPage.ifsc', { ifsc: detail.ifsc })}` : ''}`

  return (
    <li className="py-4 first:pt-0 last:pb-0">
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#E3EFE5] text-primary dark:bg-primary/20">
          {isUpi ? <Smartphone className="h-5 w-5" /> : <Building2 className="h-5 w-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate text-base font-bold text-foreground">{title}</p>
            <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold', pillCls)}>
              <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
              {pillLabel}
            </span>
          </div>
          <p className="mt-1 truncate text-[13px] text-text-secondary">{sub}</p>
          {!verified && (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button disabled className="h-10 rounded-xl px-4 text-sm font-bold">{t('paymentUi.completeVerification')}</Button>
              {canDelete && (
                <Button variant="outline" disabled className="h-10 rounded-xl px-4 text-sm font-bold text-[#B42318]" onClick={() => onDelete(detail.id)}>
                  {t('paymentMethods.remove')}
                </Button>
              )}
            </div>
          )}
        </div>
        {verified && canDelete && (
          <Button variant="outline" disabled={ACTIONS_DISABLED} onClick={() => onDelete(detail.id)} className="h-10 shrink-0 rounded-xl px-4 text-sm font-bold text-[#B42318]">
            {t('paymentMethods.remove')}
          </Button>
        )}
      </div>
    </li>
  )
}

// ─── Main page ───────────────────────────────────────────────────────────────

export function PublicPaymentMethodsPage() {
  const { t } = useTranslation()
  const [details, setDetails] = useState<PaymentDetail[]>([])
  const [loading, setLoading] = useState(true)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)

  const fetchDetails = useCallback(async () => {
    setLoading(true)
    try {
      const res = await walletApi.getPaymentDetails()
      setDetails(Array.isArray(res) ? (res as PaymentDetail[]) : [])
    } catch (err) {
      toast.error(getErrorMessage(err, t('paymentMethods.toastLoadError')))
    } finally {
      setLoading(false)
    }
  }, [t])

  useEffect(() => { fetchDetails() }, [fetchDetails])

  async function onDelete(id: string) {
    setDeleting(true)
    try {
      await walletApi.deletePaymentDetail(id)
      toast.success(t('paymentMethods.toastRemoved'))
      setConfirmDelete(null)
      await fetchDetails()
    } catch (err) {
      toast.error(getErrorMessage(err, t('paymentMethods.toastRemoveError')))
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Mobile title (the shared header shows it from md up) */}
      <div className="md:hidden">
        <h1 className={cn('text-2xl font-bold text-foreground', FONT_HEADING)}>{t('profile.paymentMethods')}</h1>
        <p className="mt-0.5 text-[13px] text-text-secondary">{t('paymentUi.subtitle')}</p>
      </div>

      {ACTIONS_DISABLED && (
        <div className="flex items-start gap-3 rounded-xl border border-warning/30 bg-warning/10 p-4 text-warning">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <h3 className="text-sm font-bold">{t('paymentMethods.disabledTitle')}</h3>
            <p className="mt-1 text-xs opacity-90">{t('paymentMethods.disabledDesc')}</p>
          </div>
        </div>
      )}

      <div className="flex items-center gap-3 rounded-xl bg-[#E3EFE5] px-4 py-3 text-sm text-[#14201A] dark:bg-primary/15 dark:text-foreground">
        <Info className="h-4 w-4 shrink-0" />
        <p>{t('paymentUi.banner')}</p>
      </div>

      <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
        <section className="rounded-2xl border border-border-subtle bg-card p-6">
          <h2 className={cn('text-xl font-bold text-foreground', FONT_HEADING)}>{t('paymentUi.savedMethods')}</h2>
          <div className="mt-4">
            {loading ? (
              <div className="flex items-center justify-center py-10">
                <Loader2 className="h-5 w-5 animate-spin text-primary" />
              </div>
            ) : details.length === 0 ? (
              <div className="py-8 text-center">
                <p className="text-base font-bold text-foreground">{t('paymentMethods.emptyTitle')}</p>
                <p className="mt-1 text-sm text-text-secondary">{t('paymentMethods.emptySubtitle')}</p>
              </div>
            ) : (
              <ul className="divide-y divide-border-subtle">
                {details.map((d) => (
                  <SavedItem key={d.id} detail={d} onDelete={(id) => setConfirmDelete(id)} />
                ))}
              </ul>
            )}
          </div>
        </section>

        <AddPaymentForm onSuccess={fetchDetails} />
      </div>

      {/* Delete confirmation */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-border-subtle bg-card p-5 shadow-xl">
            <h3 className="text-base font-bold text-foreground">{t('paymentMethods.confirmRemoveTitle')}</h3>
            <p className="mt-1.5 text-sm text-text-secondary">{t('paymentMethods.confirmRemoveMessage')}</p>
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setConfirmDelete(null)} disabled={deleting}>
                {t('editProfile.cancel')}
              </Button>
              <Button variant="destructive" size="sm" onClick={() => onDelete(confirmDelete)} disabled={deleting}>
                {deleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                {t('paymentMethods.remove')}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default PublicPaymentMethodsPage
