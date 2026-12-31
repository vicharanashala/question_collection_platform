import { useCallback, useEffect, useState } from "react";
import {
  Check,
  FileText,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import {
  getErrorMessage,
  legalDocumentsApi,
  type LegalDocumentRecord,
  type LegalDocumentType,
} from "@/services/api";
import { useAuth } from "@/stores/AuthContext";
import { consentRequiredEmitter } from "@/events/consentRequiredEvents";
import {
  formatEffectiveDate,
  invalidateActiveLegalDocumentsCache,
} from "@/hooks/api/legal-documents/useLegalDocuments";
import { LegalDocumentReader } from "@/features/legal-documents/components/LegalDocumentReader";
import { Button } from "@/components/atoms/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/atoms/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/atoms/tabs";
import { cn } from "@/lib/utils";

function documentLabel(type: LegalDocumentType): string {
  return type === "terms" ? "Terms of Service" : "Privacy Policy";
}

/**
 * Blocking re-consent modal shown to existing public users when a newly
 * published Terms of Service or Privacy Policy requires re-acceptance.
 */
export function LegalReconsentModal() {
  const { user, updateUser } = useAuth();
  const [open, setOpen] = useState(false);
  const [pendingDocs, setPendingDocs] = useState<LegalDocumentRecord[]>([]);
  const [activeTab, setActiveTab] = useState<LegalDocumentType>("terms");
  const [agreed, setAgreed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Skip for non-public users and first-time Anveshan users waiting on AnveshanWelcomeModal.
  const waitingOnFirstTimeAnveshan =
    !!user?.isAnveshanUser &&
    user.consentGiven === false &&
    !user.acceptedTermsVersion &&
    !user.acceptedPrivacyVersion;

  const shouldCheck =
    !!user && user.role === "user" && !waitingOnFirstTimeAnveshan;

  const checkConsentStatus = useCallback(() => {
    if (!shouldCheck) {
      setOpen(false);
      return;
    }

    let cancelled = false;
    legalDocumentsApi
      .getConsentStatus()
      .then((res) => {
        if (cancelled) return;
        if (res.needsReconsent && res.pendingDocuments.length > 0) {
          setPendingDocs(res.pendingDocuments);
          setActiveTab(res.pendingDocuments[0].type);
          setAgreed(false);
          setError(null);
          setOpen(true);
        } else {
          setOpen(false);
          setPendingDocs([]);
        }
      })
      .catch(() => {
        // Fail open if network/API is temporarily unavailable.
      });

    return () => {
      cancelled = true;
    };
  }, [shouldCheck]);

  useEffect(() => {
    return checkConsentStatus();
  }, [checkConsentStatus, user?.id, user?.consentGiven]);

  // Immediately re-check and open the modal if any API call returns 403 CONSENT_REQUIRED mid-session.
  useEffect(() => {
    if (!shouldCheck) return;
    return consentRequiredEmitter.on(() => {
      updateUser({ consentGiven: false });
      checkConsentStatus();
    });
  }, [shouldCheck, checkConsentStatus, updateUser]);

  if (!open || pendingDocs.length === 0) return null;

  const activeDoc =
    pendingDocs.find((d) => d.type === activeTab) ?? pendingDocs[0];
  const effectiveLabel = formatEffectiveDate(activeDoc.effectiveDate);

  const pendingNames = pendingDocs
    .map((d) => `${documentLabel(d.type)} (v${d.version})`)
    .join(" and ");

  const handleAccept = async () => {
    if (!agreed || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const types = pendingDocs.map((d) => d.type);
      const res = await legalDocumentsApi.accept(types);
      invalidateActiveLegalDocumentsCache();
      updateUser({
        consentGiven: true,
        acceptedTermsVersion: res.consentStatus.acceptedTermsVersion,
        acceptedPrivacyVersion: res.consentStatus.acceptedPrivacyVersion,
      });
      setOpen(false);
      setPendingDocs([]);
      toast.success("Thank you for accepting the updated policies.");
    } catch (e) {
      setError(
        getErrorMessage(e, "Failed to record your acceptance. Please try again."),
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={() => undefined}>
      <DialogContent
        className="[&>button]:hidden flex h-[min(92dvh,860px)] w-[95vw] max-w-5xl lg:max-w-5xl flex-col gap-0 overflow-hidden p-0 shadow-2xl sm:rounded-2xl"
        onEscapeKeyDown={(e) => e.preventDefault()}
        onPointerDownOutside={(e) => e.preventDefault()}
        onInteractOutside={(e) => e.preventDefault()}
      >
        {/* Header */}
        <div className="shrink-0 border-b border-border-subtle px-5 pt-5 pb-4 sm:px-7 sm:pt-6">
          <DialogHeader className="space-y-2 text-left">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">
                {activeDoc.type === "terms" ? (
                  <FileText className="h-5 w-5" />
                ) : (
                  <ShieldCheck className="h-5 w-5" />
                )}
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-base font-bold text-foreground sm:text-lg">
                  Updated Legal Policies
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground sm:text-sm">
                  Please review and accept the updated policies below to continue using AnnaDatha.
                </DialogDescription>
              </div>
            </div>

            {/* Version pills */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {pendingDocs.map((doc) => (
                <span
                  key={doc.id}
                  className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300"
                >
                  {doc.type === "terms" ? (
                    <FileText className="h-3 w-3" />
                  ) : (
                    <ShieldCheck className="h-3 w-3" />
                  )}
                  {documentLabel(doc.type)} v{doc.version}
                </span>
              ))}
            </div>
          </DialogHeader>

          {pendingDocs.length > 1 && (
            <Tabs
              value={activeDoc.type}
              onValueChange={(v) => setActiveTab(v as LegalDocumentType)}
              className="mt-4"
            >
              <TabsList className="grid w-full max-w-md grid-cols-2">
                {pendingDocs.map((doc) => (
                  <TabsTrigger
                    key={doc.type}
                    value={doc.type}
                    className="gap-1.5 text-xs sm:text-sm"
                  >
                    {doc.type === "terms" ? (
                      <FileText className="h-3.5 w-3.5" />
                    ) : (
                      <ShieldCheck className="h-3.5 w-3.5" />
                    )}
                    {documentLabel(doc.type)} (v{doc.version})
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          )}
        </div>

        {/* Formal Document Reader */}
        <LegalDocumentReader
          type={activeDoc.type}
          title={activeDoc.title}
          version={activeDoc.version}
          effectiveDateLabel={effectiveLabel}
          summaryOfChanges={activeDoc.summaryOfChanges}
          summaryVariant="changes"
          sections={activeDoc.sections}
          showToc
          showMasthead
        />

        {/* Footer */}
        <div className="shrink-0 border-t border-border-subtle bg-muted/30 px-5 py-4 sm:px-7">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <button
              type="button"
              role="checkbox"
              aria-checked={agreed}
              disabled={submitting}
              onClick={() => {
                setAgreed((prev) => !prev);
                setError(null);
              }}
              className="group flex items-start gap-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-60"
            >
              <span
                aria-hidden="true"
                className={cn(
                  "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors",
                  agreed
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-input bg-background group-hover:border-primary/60",
                )}
              >
                {agreed && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
              </span>
              <span className="text-xs leading-relaxed text-foreground sm:text-sm">
                I have read and agree to the updated {pendingNames}.
              </span>
            </button>

            <Button
              onClick={handleAccept}
              disabled={!agreed || submitting}
              className="w-full shrink-0 sm:w-auto sm:min-w-44"
            >
              {submitting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                "Agree & Continue"
              )}
            </Button>
          </div>

          {error && (
            <p role="alert" className="mt-2.5 text-xs font-medium text-destructive">
              {error}
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
