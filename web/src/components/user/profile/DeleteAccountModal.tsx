import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Database,
  Loader2,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import {
  accountDeletionApi,
  getErrorMessage,
  type DeletionEligibilityResponse,
} from "@/services/api";
import { Button } from "@/components/atoms/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/atoms/dialog";
import { Input } from "@/components/atoms/input";
import { Label } from "@/components/atoms/label";
import { Textarea } from "@/components/atoms/textarea";

interface DeleteAccountModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDeleted: () => void;
}

/**
 * Self-service DPDP Act 2023 account erasure confirmation dialog.
 * Checks pending withdrawal eligibility, explains clearly what PII is erased
 * vs. what non-personal agricultural knowledge remains anonymised, and requires
 * typing "DELETE" before permanent anonymisation.
 */
export function DeleteAccountModal({
  open,
  onOpenChange,
  onDeleted,
}: DeleteAccountModalProps) {
  const [eligibility, setEligibility] =
    useState<DeletionEligibilityResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmationText, setConfirmationText] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setConfirmationText("");
      setReason("");
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    accountDeletionApi
      .checkEligibility()
      .then((res) => {
        if (!cancelled) setEligibility(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            getErrorMessage(
              err,
              "Unable to verify account deletion eligibility right now.",
            ),
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open]);

  const canConfirm =
    !!eligibility?.eligible &&
    confirmationText.trim().toUpperCase() === "DELETE" &&
    !submitting;

  async function handleConfirmDelete() {
    if (!canConfirm) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await accountDeletionApi.deleteMyAccount({
        confirmationText: confirmationText.trim(),
        reason: reason.trim() || undefined,
      });
      toast.success(
        `Your account has been permanently deleted (Ref: ${res.referenceId.slice(-8)}).`,
      );
      onOpenChange(false);
      onDeleted();
    } catch (err) {
      setError(
        getErrorMessage(err, "Failed to delete account. Please try again."),
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!submitting) onOpenChange(next);
      }}
    >
      <DialogContent className="flex max-h-[90vh] w-[95vw] max-w-xl lg:max-w-xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="shrink-0 border-b border-border-subtle px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div className="min-w-0 text-left">
              <DialogTitle className="text-base font-bold text-foreground">
                Delete My Account
              </DialogTitle>
              <DialogDescription className="text-xs text-text-secondary">
                Permanent account erasure under Section 12(3) of the DPDP Act,
                2023. This action cannot be undone.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {loading ? (
            <div className="flex items-center justify-center py-10">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          ) : eligibility && !eligibility.eligible ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-4 text-xs sm:text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                <div className="space-y-1">
                  <p className="font-semibold">
                    Account deletion is temporarily paused
                  </p>
                  <p>{eligibility.blockedReason}</p>
                </div>
              </div>
            </div>
          ) : (
            <>
              {eligibility && eligibility.walletBalance > 0 && (
                <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <p>
                    You currently have a wallet balance of{" "}
                    <strong>&#8377;{eligibility.walletBalance}</strong>.
                    Deleting your account will forfeit access to this wallet.
                  </p>
                </div>
              )}

              {/* Permanently Erased */}
              <div className="rounded-xl border border-rose-200/80 bg-rose-50/50 p-4 dark:border-rose-900/50 dark:bg-rose-950/20">
                <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-rose-700 dark:text-rose-300">
                  <Trash2 className="h-3.5 w-3.5" />
                  Permanently Erased Immediately
                </div>
                <ul className="space-y-1 text-xs leading-relaxed text-text-secondary">
                  <li>
                    &bull; Your profile identity (name, username, mobile number,
                    email, age, gender, village/block, organisation/education
                    details)
                  </li>
                  <li>
                    &bull; Saved bank account / UPI payout details, active
                    sessions, and in-app notifications
                  </li>
                  <li>
                    &bull; Your account cannot be restored once deleted (you
                    would need to register as a new user)
                  </li>
                </ul>
              </div>

              {/* Retained Anonymised / Statutory */}
              <div className="rounded-xl border border-border-subtle bg-surface-variant/30 p-4">
                <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-foreground">
                  <Database className="h-3.5 w-3.5 text-emerald-600" />
                  Anonymised Knowledge &amp; Statutory Retention
                </div>
                <ul className="space-y-1 text-xs leading-relaxed text-text-secondary">
                  <li>
                    &bull; Your submitted agricultural questions (
                    {eligibility?.questionsCount ?? 0}), crop/pest/weed/disease
                    records ({eligibility?.agriEntitiesCount ?? 0}), and
                    de-linked training contributions remain anonymised without
                    your personal identity or exact GPS coordinates.
                  </li>
                  <li>
                    &bull; Under Rule 3(1)(h) of India&apos;s IT Rules, 2021, a
                    minimal registration-cancellation log is stored in an
                    isolated compliance vault and automatically purged after{" "}
                    <strong>{eligibility?.retentionDays ?? 180} days</strong>.
                  </li>
                </ul>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="delete-account-reason" className="text-xs">
                  Reason for leaving (optional)
                </Label>
                <Textarea
                  id="delete-account-reason"
                  rows={2}
                  maxLength={500}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Let us know how we can improve AnnaDatha..."
                  disabled={submitting}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="delete-account-confirm" className="text-xs">
                  Type{" "}
                  <span className="rounded bg-muted px-1.5 py-0.5 font-mono font-bold text-rose-600">
                    DELETE
                  </span>{" "}
                  below to permanently erase your account *
                </Label>
                <Input
                  id="delete-account-confirm"
                  value={confirmationText}
                  onChange={(e) => {
                    setConfirmationText(e.target.value);
                    setError(null);
                  }}
                  placeholder="DELETE"
                  autoComplete="off"
                  disabled={submitting}
                />
              </div>
            </>
          )}

          {error && (
            <p
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
            >
              {error}
            </p>
          )}
        </div>

        <DialogFooter className="shrink-0 border-t border-border-subtle bg-surface-variant/20 px-6 py-3.5 gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={submitting}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          {eligibility?.eligible && (
            <Button
              type="button"
              variant="destructive"
              disabled={!canConfirm}
              onClick={() => void handleConfirmDelete()}
              className="gap-1.5"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Trash2 className="h-4 w-4" />
              )}
              Permanently Delete Account
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
