import { useState, useRef, useEffect } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/atoms/dialog'
import { Button } from '@/components/atoms/button'
import { Label } from '@/components/atoms/label'
import { AlertCircle } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useTranslation } from 'react-i18next'

interface ReasonDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 'approve' — optional note; 'reject' — required reason; 'fail' — required reason */
  mode: 'approve' | 'reject' | 'fail'
  amount: number
  userName: string
  /** Pre-fill the reason field (useful for re-failing a failed withdrawal) */
  initialReason?: string
  onConfirm: (reason: string | undefined) => void
}

const MAX_REASON_LENGTH = 500

const SUGGESTED_REASONS: Record<'reject' | 'fail', string[]> = {
  reject: [
    'Invalid bank account number or UPI ID',
    'Account holder name does not match bank records',
    'Beneficiary account is closed or frozen',
    'IFS C code is incorrect or inactive',
    'Daily transfer limit exceeded by bank',
    'Duplicate withdrawal request — already processed',
    'Account does not belong to the registered user',
    'Withdrawal amount below minimum bank threshold',
  ],
  fail: [
    'Payment gateway rejected the transaction',
    'Beneficiary bank is not active for IMPS/NEFT',
    'Transaction timed out at payment processor',
    'Insufficient funds in platform payout account',
    'Bank system unavailable at time of processing',
    'UPI handle is invalid or deactivated',
    'Account closed by beneficiary after validation',
    'Transaction limit exceeded for this payment method',
  ],
}

export function ReasonDialog({ open, onOpenChange, mode, amount, userName, initialReason, onConfirm }: ReasonDialogProps) {
  const { t } = useTranslation()
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  // Apply initialReason after mount so it overrides the cleared state
  useEffect(() => {
    if (open) {
      if (initialReason !== undefined) {
        const t = setTimeout(() => {
          setReason(initialReason)
          textareaRef.current?.focus()
        }, 30)
        return () => clearTimeout(t)
      } else {
        textareaRef.current?.focus()
      }
    } else {
      setReason('')
      setError('')
    }
  }, [open, initialReason])

  function handleConfirm() {
    if (mode === 'reject' || mode === 'fail') {
      const trimmed = reason.trim()
      if (!trimmed) {
        setError(t('reasonDialog.pleaseProvideReason'))
        return
      }
      if (trimmed.length > MAX_REASON_LENGTH) {
        setError(t('reasonDialog.reasonMustNotExceed', { MAX_REASON_LENGTH }))
        return
      }
      onConfirm(trimmed)
    } else {
      onConfirm(reason.trim() || undefined)
    }
    setReason('')
    setError('')
    onOpenChange(false)
  }

  function handleCancel() {
    setReason('')
    setError('')
    onOpenChange(false)
  }

  // function appendReason(suggestion: string) {
  //   setReason((prev) => (prev ? `${prev}\n${suggestion}` : suggestion))
  //   textareaRef.current?.focus()
  // }

  function isReasonAdded(suggestion: string) {
  return reason
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .includes(suggestion)
}

function toggleReason(suggestion: string) {
  setReason((prev) => {
    const lines = prev
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)

    const exists = lines.includes(suggestion)

    if (exists) {
      // Remove this reason
      return lines
        .filter((line) => line !== suggestion)
        .join("\n")
    }

    // Add this reason only once
    return [...lines, suggestion].join("\n")
  })

  textareaRef.current?.focus()
}

  function selectOnly(suggestion: string) {
    setReason(suggestion)
    textareaRef.current?.focus()
  }

  const suggestions = (mode === 'reject' || mode === 'fail') ? SUGGESTED_REASONS[mode] : []

  return (
    <Dialog open={open} onOpenChange={handleCancel}>
      <DialogContent className="max-w-md w-full p-0 overflow-hidden">
        {/* Header */}
        <DialogHeader className="px-6 pt-5 pb-3 border-b border-border-subtle shrink-0">
          <DialogTitle className="text-sm sm:text-sm sm:text-base font-semibold">
            {mode === 'approve' ? t('reasonDialog.approveWithdrawal') : mode === 'reject' ? 'Reject Withdrawal' : 'Mark Transaction as Failed'}
          </DialogTitle>
          <p className="text-[11px] sm:text-[11px] sm:text-xs text-muted-foreground mt-1">
            {mode === 'approve'
              ? `You are about to approve a withdrawal of ₹${Number(amount).toLocaleString('en-IN')} for ${userName || 'this user'}.`
              : mode === 'reject'
              ? `Please provide a reason for rejecting the withdrawal of ₹${Number(amount).toLocaleString('en-IN')} for ${userName || 'this user'}.`
              : `Mark the transaction as failed for ₹${Number(amount).toLocaleString('en-IN')} for ${userName || 'this user'}. The amount will be credited back to the user's wallet. A reason is required.`}
          </p>
        </DialogHeader>

        {/* Body */}
        <div className="px-6 py-4 space-y-3">
          {(mode === 'reject' || mode === 'fail') && (
            <>
              {/* Suggested reasons */}
              <div>
                <p className="text-[11px] sm:text-[11px] sm:text-xs font-medium text-muted-foreground mb-2">
                  Suggested reasons <span className="text-muted-foreground/60 font-normal">{t('reasonDialog.clickToUse')}</span>
                </p>
                <div className="space-y-1.5">
                  {suggestions.map((suggestion, i) => (
                    <div key={i} className="flex items-start gap-2">
                      <button
                        type="button"
                        className={cn(
                          'flex-1 text-left text-[11px] sm:text-[11px] sm:text-xs px-3 py-2 rounded-lg border transition-all duration-150 cursor-pointer',
                          'hover:shadow-sm',
                          'border-destructive/20 bg-destructive/5 text-destructive hover:bg-destructive/10 hover:border-destructive/40',
                        )}
                        onClick={() => selectOnly(suggestion)}
                        title={t('reasonDialog.replaceReasonWithThis')}
                      >
                        {suggestion}
                      </button>
                   <button
  type="button"
  className={cn(
    "shrink-0 text-[11px] sm:text-xs px-2 py-1.5 rounded border transition-all duration-150 cursor-pointer",
    isReasonAdded(suggestion)
      ? "text-destructive border-destructive/30 hover:bg-destructive/10"
      : "text-muted-foreground border-border-subtle hover:bg-muted hover:text-foreground",
  )}
  onClick={() => toggleReason(suggestion)}
  title={isReasonAdded(suggestion) ? t('reasonDialog.removeThisReason') : t('reasonDialog.addAsAdditionalReason')}
>
  {isReasonAdded(suggestion) ? t('reasonDialog.remove') : t('reasonDialog.add')}
</button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Custom reason textarea */}
              <div className="space-y-1.5">
                <Label htmlFor="withdrawal-reject-reason">
                  Custom Reason <span className="text-muted-foreground/60 font-normal text-[11px] sm:text-[11px] sm:text-xs">{t('reasonDialog.orWriteYourOwn')}</span>
                </Label>
                <textarea
                  ref={textareaRef}
                  id="withdrawal-reject-reason"
                  rows={4}
                  className={cn(
                    'w-full rounded-lg border border-border-subtle bg-background px-3 py-2 text-xs sm:text-xs sm:text-sm resize-none',
                    'focus:outline-none focus:ring-2 focus:ring-focus focus:border-focus',
                    'placeholder:text-muted-foreground',
                    error ? 'border-destructive focus:ring-destructive' : '',
                  )}
                  placeholder={
                    mode === 'fail'
                      ? t('reasonDialog.enterReasonForMarking')
                      : t('reasonDialog.enterReasonForRejection')
                  }
                  value={reason}
                  maxLength={MAX_REASON_LENGTH}
                  onChange={(e) => {
                    setReason(e.target.value)
                    if (error) setError('')
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault()
                      handleConfirm()
                    }
                  }}
                />
                <div className="flex justify-between items-center">
                  {error ? (
                    <div className="flex items-center gap-1.5 text-destructive text-[11px] sm:text-[11px] sm:text-xs">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      {error}
                    </div>
                  ) : (
                    <span />
                  )}
                  <span
                    className={`text-[11px] sm:text-[11px] sm:text-xs ${reason.length > MAX_REASON_LENGTH ? 'text-destructive' : reason.length > MAX_REASON_LENGTH * 0.9 ? 'text-yellow-600' : 'text-muted-foreground'}`}
                  >
                    {reason.length}/{MAX_REASON_LENGTH}
                  </span>
                </div>
              </div>
            </>
          )}

          {mode === 'approve' && (
            <div className="space-y-1.5">
              <Label htmlFor="withdrawal-approve-note">
                Note <span className="text-muted-foreground font-normal">{t('reasonDialog.optional')}</span>
              </Label>
              <textarea
                id="withdrawal-approve-note"
                rows={4}
                className="w-full rounded-lg border border-border-subtle bg-background px-3 py-2 text-xs sm:text-xs sm:text-sm resize-none focus:outline-none focus:ring-2 focus:ring-focus focus:border-focus placeholder:text-muted-foreground"
                placeholder={t('reasonDialog.addAnOptionalNote')}
                value={reason}
                maxLength={MAX_REASON_LENGTH}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>
          )}
        </div>

        {/* Footer */}
        <DialogFooter className="px-6 py-4 border-t border-border-subtle shrink-0 gap-2">
          <Button variant="outline" onClick={handleCancel}>{t('common.cancel')}</Button>
          <Button
            variant={mode === 'approve' ? 'success' : 'destructive'}
            onClick={handleConfirm}
          >
            {mode === 'approve' ? t('reasonDialog.approveWithdrawal') : mode === 'reject' ? 'Reject Withdrawal' : 'Mark Transaction as Failed'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}