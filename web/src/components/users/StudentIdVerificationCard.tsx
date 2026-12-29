import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type {
  FieldMatchDetail,
  VerificationDocumentResponse,
} from "@/types";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  IdCard,
  Loader2,
  RotateCw,
  ZoomIn,
  XCircle,
} from "lucide-react";
import { cn, formatDateTime } from "@/lib/utils";

interface StudentIdVerificationCardProps {
  document: VerificationDocumentResponse | null;
  loading: boolean;
  studentProfile: {
    name?: string | null;
    courseName?: string | null;
    collegeName?: string | null;
    universityName?: string | null;
    hasStudentIdCard?: boolean;
  };
  compact?: boolean;
  /** When true, renders only the Student ID card photo + rotate/zoom controls without repeating OCR/profile fields. */
  photoOnly?: boolean;
}

function MatchBadge({ status }: { status: FieldMatchDetail["status"] }) {
  if (status === "match") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
        <CheckCircle2 className="h-3 w-3" />
        Match
      </span>
    );
  }
  if (status === "partial") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
        <AlertTriangle className="h-3 w-3" />
        Partial
      </span>
    );
  }
  if (status === "mismatch") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
        <XCircle className="h-3 w-3" />
        Mismatch
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
      Not detected
    </span>
  );
}

function OverallBadge({
  overall,
  score,
}: {
  overall: "high" | "medium" | "low" | "unverified";
  score: number;
}) {
  const pct = Math.round(score * 100);
  if (overall === "high") {
    return (
      <Badge className="bg-emerald-600 text-white hover:bg-emerald-600">
        High OCR Match ({pct}%)
      </Badge>
    );
  }
  if (overall === "medium") {
    return (
      <Badge className="bg-amber-500 text-white hover:bg-amber-500">
        Partial OCR Match ({pct}%)
      </Badge>
    );
  }
  if (overall === "low") {
    return (
      <Badge className="bg-rose-600 text-white hover:bg-rose-600">
        Low OCR Match ({pct}%)
      </Badge>
    );
  }
  return <Badge variant="secondary">Manual Review Only</Badge>;
}

export function StudentIdVerificationCard({
  document,
  loading,
  studentProfile,
  compact = false,
  photoOnly = false,
}: StudentIdVerificationCardProps) {
  const [rotation, setRotation] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [showRawText, setShowRawText] = useState(false);

  if (loading) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-border p-4 text-xs text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading Student ID card &amp; Indic-OCR verification details...
      </div>
    );
  }

  const hasDoc = Boolean(document?.hasDocument || studentProfile.hasStudentIdCard);
  const docUrl = document?.documentUrl ?? null;
  const ocr = document?.ocrData ?? null;
  const match = ocr?.matchSummary ?? null;
  const extracted = ocr?.extracted ?? null;

  if (!hasDoc) {
    return (
      <div className="rounded-lg border border-amber-300/70 bg-amber-50/60 p-3.5 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/25 dark:text-amber-200 flex items-start gap-2">
        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
        <div>
          <p className="font-semibold">No Student ID card uploaded</p>
          <p className="mt-0.5 text-[11px] opacity-90">
            This student account does not have a Student ID card photo attached.
          </p>
        </div>
      </div>
    );
  }

  const comparisonRows: Array<{ label: string; detail: FieldMatchDetail }> = [];
  if (match) {
    comparisonRows.push(
      { label: "Name", detail: match.name },
      { label: "Course", detail: match.course },
      { label: "College", detail: match.college },
    );
    if (match.university) {
      comparisonRows.push({ label: "University", detail: match.university });
    }
  }

  return (
    <div className="space-y-3 rounded-xl border border-border bg-surface-alt/20 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <IdCard className="h-4 w-4 text-primary" />
          <span className="text-xs font-bold uppercase tracking-wider text-foreground">
            {photoOnly ? "Student ID Card" : "Student ID Card Verification"}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {!photoOnly && match && (
            <OverallBadge overall={match.overall} score={match.overallScore} />
          )}
          {document?.uploadedAt && (
            <span className="text-[11px] text-muted-foreground">
              Uploaded {formatDateTime(document.uploadedAt)}
            </span>
          )}
        </div>
      </div>

      <div
        className={cn(
          "grid gap-4",
          photoOnly
            ? "grid-cols-1"
            : compact
              ? "grid-cols-1 md:grid-cols-2"
              : "grid-cols-1 lg:grid-cols-2",
        )}
      >
        {/* Left: ID Card Image with rotate + zoom */}
        <div className="space-y-2">
          <div className="relative flex min-h-[200px] items-center justify-center overflow-hidden rounded-lg border border-border bg-muted/40 p-2">
            {docUrl ? (
              <img
                src={docUrl}
                alt="Student ID Card"
                onClick={() => setLightboxOpen(true)}
                style={{ transform: `rotate(${rotation}deg)` }}
                className="max-h-64 w-auto cursor-zoom-in rounded object-contain transition-transform duration-200"
              />
            ) : (
              <p className="text-xs text-muted-foreground">
                Signed preview unavailable
              </p>
            )}
          </div>
          {docUrl && (
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setRotation((r) => (r + 90) % 360)}
                  className="h-7 gap-1 px-2 text-xs"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  Rotate
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setLightboxOpen(true)}
                  className="h-7 gap-1 px-2 text-xs"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                  Zoom
                </Button>
              </div>
              <span className="text-[10px] text-muted-foreground">
                Click image to inspect full size
              </span>
            </div>
          )}
        </div>

        {/* Right: Bodhan indic-ocr Scorecard & Extracted Details */}
        {!photoOnly && (
        <div className="space-y-2.5 text-xs">
          {ocr?.warnings && ocr.warnings.length > 0 && (
            <div className="rounded-lg border border-amber-300/70 bg-amber-50/70 p-2.5 text-[11px] text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-200 space-y-1">
              {ocr.warnings.map((w, i) => (
                <div key={i} className="flex items-start gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          {comparisonRows.length > 0 ? (
            <div className="rounded-lg border border-border divide-y divide-border/60 bg-background">
              {comparisonRows.map(({ label, detail }) => (
                <div key={label} className="px-3 py-2 space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-muted-foreground">
                      {label}
                    </span>
                    <MatchBadge status={detail.status} />
                  </div>
                  <div className="text-[11px] text-foreground">
                    <span className="text-muted-foreground">Profile:</span>{" "}
                    <span className="font-medium">
                      {detail.profileValue || "—"}
                    </span>
                  </div>
                  {detail.ocrValue && (
                    <div className="text-[11px] text-foreground">
                      <span className="text-muted-foreground">ID Card:</span>{" "}
                      <span className="font-medium">{detail.ocrValue}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-lg border border-border bg-background p-3 text-[11px] text-muted-foreground">
              {ocr?.status === "unavailable"
                ? "Automatic Indic-OCR was not enabled when this card was uploaded. Please verify details visually from the photo."
                : ocr?.status === "failed" || ocr?.status === "unreadable"
                  ? "Indic-OCR could not extract structured text from this photo. Please inspect the ID card visually."
                  : "No OCR comparison available. Please inspect the ID card visually."}
            </div>
          )}

          {(extracted?.rollNumber || extracted?.validUntil) && (
            <div className="flex flex-wrap gap-3 rounded-lg border border-border bg-background px-3 py-2 text-[11px]">
              {extracted.rollNumber && (
                <div>
                  <span className="text-muted-foreground">Roll / ID No:</span>{" "}
                  <strong className="text-foreground">
                    {extracted.rollNumber}
                  </strong>
                </div>
              )}
              {extracted.validUntil && (
                <div>
                  <span className="text-muted-foreground">Valid Until:</span>{" "}
                  <strong className="text-foreground">
                    {extracted.validUntil}
                  </strong>
                </div>
              )}
            </div>
          )}

          {ocr?.rawText && (
            <div>
              <button
                type="button"
                onClick={() => setShowRawText((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
              >
                {showRawText ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
                {showRawText ? "Hide" : "View"} raw Indic-OCR text
              </button>
              {showRawText && (
                <pre className="mt-1.5 max-h-36 overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-muted/40 p-2.5 text-[11px] font-mono text-foreground">
                  {ocr.rawText}
                </pre>
              )}
            </div>
          )}
        </div>
        )}
      </div>

      {/* Fullscreen Lightbox Dialog */}
      <Dialog open={lightboxOpen} onOpenChange={setLightboxOpen}>
        <DialogContent className="max-w-3xl p-4">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between pr-8 text-sm">
              <span>Student ID Card — {studentProfile.name || "Student"}</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setRotation((r) => (r + 90) % 360)}
                className="h-7 gap-1 px-2 text-xs"
              >
                <RotateCw className="h-3.5 w-3.5" />
                Rotate 90°
              </Button>
            </DialogTitle>
          </DialogHeader>
          {docUrl && (
            <div className="flex max-h-[75vh] items-center justify-center overflow-auto rounded-lg bg-muted/40 p-4">
              <img
                src={docUrl}
                alt="Student ID Card Full Size"
                style={{ transform: `rotate(${rotation}deg)` }}
                className="max-h-[70vh] w-auto rounded object-contain transition-transform duration-200"
              />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
