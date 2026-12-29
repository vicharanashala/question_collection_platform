import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { getErrorMessage } from "@/api/client";
import type {
  StudentIdExtractedFields,
  StudentIdUploadResponse,
} from "@/types";
import {
  Camera,
  Upload,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_BYTES = 5 * 1024 * 1024;

interface StudentIdUploadFieldProps {
  /** Persisted `gs://` storage URI once uploaded. */
  value: string;
  /** Optional signed or local preview image URL. */
  previewUrl?: string | null;
  /** Existing uploaded status (e.g. when resubmitting a rejected profile). */
  hasExistingDocument?: boolean;
  /** Latest OCR metadata returned from upload. */
  ocr?: StudentIdUploadResponse["ocr"] | null;
  /** Validation error message from parent form. */
  error?: string;
  /** Whether the field is required (shows red asterisk). */
  required?: boolean;
  /** Upload handler calling either registration or authenticated endpoint. */
  onUpload: (file: File) => Promise<StudentIdUploadResponse>;
  /** Called with upload response once uploaded. */
  onUploaded: (res: StudentIdUploadResponse) => void;
  /** Optional callback to apply OCR-detected college/university/course into empty form fields. */
  onApplyDetected?: (fields: StudentIdExtractedFields) => void;
  disabled?: boolean;
}

export function StudentIdUploadField({
  value,
  previewUrl,
  hasExistingDocument = false,
  ocr,
  error,
  required = true,
  onUpload,
  onUploaded,
  onApplyDetected,
  disabled = false,
}: StudentIdUploadFieldProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [localPreview, setLocalPreview] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const displayedPreview = previewUrl || localPreview;
  const hasCard = Boolean(value || hasExistingDocument);

  async function handleFile(file: File | undefined) {
    if (!file || uploading || disabled) return;

    if (!ALLOWED_TYPES.has(file.type)) {
      toast.error("Please select a JPEG, PNG, or WEBP image.");
      return;
    }
    if (file.size > MAX_BYTES) {
      toast.error("Student ID card photo must be 5 MB or smaller.");
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    setLocalPreview(objectUrl);
    setUploading(true);
    try {
      const res = await onUpload(file);
      onUploaded(res);
      if (res.ocr?.status === "unreadable") {
        toast.warning(
          "Photo uploaded, but text looked blurry. Consider retaking a clearer photo.",
        );
      } else {
        toast.success("Student ID card uploaded.");
      }
    } catch (e) {
      setLocalPreview(null);
      toast.error(getErrorMessage(e, "Failed to upload Student ID card"));
    } finally {
      setUploading(false);
    }
  }

  const detected = ocr?.extracted ?? null;
  const hasUsefulDetectedFields = Boolean(
    detected &&
      (detected.collegeName ||
        detected.universityName ||
        detected.courseName ||
        detected.studentName),
  );

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <Label>
          Student ID Card Photo{" "}
          {required && <span className="text-rose-600">*</span>}
        </Label>
        <span className="text-[11px] text-text-tertiary">
          JPEG, PNG or WEBP · Max 5 MB
        </span>
      </div>

      {/* Hidden inputs: one with capture="environment" for mobile rear camera, one normal picker */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        className="hidden"
        disabled={uploading || disabled}
        onChange={(e) => {
          void handleFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        disabled={uploading || disabled}
        onChange={(e) => {
          void handleFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />

      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled && !uploading) setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          if (!disabled && !uploading) {
            void handleFile(e.dataTransfer.files?.[0]);
          }
        }}
        className={cn(
          "rounded-xl border border-dashed p-4 transition-colors",
          dragOver
            ? "border-primary bg-primary/5"
            : error
              ? "border-rose-400 bg-rose-50/40 dark:border-rose-800 dark:bg-rose-950/20"
              : "border-border-default bg-surface-alt/30",
        )}
      >
        {uploading ? (
          <div className="flex flex-col items-center justify-center gap-2 py-5 text-center">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
            <p className="text-xs font-medium text-foreground">
              Uploading &amp; scanning Student ID card...
            </p>
            <p className="text-[11px] text-text-tertiary">
              Reading details with Indic-OCR — this may take a few seconds.
            </p>
          </div>
        ) : hasCard ? (
          <div className="space-y-3">
            <div className="flex items-start gap-3">
              {displayedPreview ? (
                <img
                  src={displayedPreview}
                  alt="Uploaded Student ID Card"
                  className="h-20 w-28 shrink-0 rounded-lg border border-border-default object-cover bg-background"
                />
              ) : (
                <div className="flex h-20 w-28 shrink-0 items-center justify-center rounded-lg border border-border-default bg-emerald-50/60 dark:bg-emerald-950/30">
                  <CheckCircle2 className="h-7 w-7 text-emerald-600 dark:text-emerald-400" />
                </div>
              )}
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>
                    {value
                      ? "Student ID card uploaded"
                      : "Existing Student ID card on file"}
                  </span>
                </div>
                <p className="text-[11px] text-text-secondary">
                  Make sure your name, college, and course are clearly readable.
                </p>
                <div className="flex flex-wrap gap-2 pt-0.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={disabled}
                    onClick={() => cameraInputRef.current?.click()}
                    className="h-8 gap-1.5 text-xs"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    Retake Photo
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={disabled}
                    onClick={() => fileInputRef.current?.click()}
                    className="h-8 gap-1.5 text-xs"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Choose Another
                  </Button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3 py-2 text-center">
            <p className="text-xs text-text-secondary">
              Place your college/university Student ID card flat in good
              lighting with all 4 corners visible.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="default"
                disabled={disabled}
                onClick={() => cameraInputRef.current?.click()}
                className="gap-1.5"
              >
                <Camera className="h-4 w-4" />
                Take Photo
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={disabled}
                onClick={() => fileInputRef.current?.click()}
                className="gap-1.5"
              >
                <Upload className="h-4 w-4" />
                Upload Photo
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* OCR warnings (blurry, expired, or non-ID image) */}
      {ocr && ocr.warnings && ocr.warnings.length > 0 && (
        <div className="rounded-lg border border-amber-300/70 bg-amber-50/70 p-2.5 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-200 space-y-1">
          {ocr.warnings.map((w, idx) => (
            <div key={idx} className="flex items-start gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      {/* OCR detected details preview + optional autofill */}
      {ocr?.status === "success" && hasUsefulDetectedFields && detected && (
        <div className="rounded-lg border border-emerald-300/60 bg-emerald-50/50 p-2.5 text-xs dark:border-emerald-800/60 dark:bg-emerald-950/20 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-800 dark:text-emerald-300">
              <Sparkles className="h-3.5 w-3.5" />
              Details detected from your ID card
            </span>
            {onApplyDetected && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => onApplyDetected(detected)}
                className="h-6 px-2 text-[11px]"
              >
                Fill empty fields
              </Button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px] text-text-secondary">
            {detected.studentName && (
              <div>
                Name: <strong className="text-foreground">{detected.studentName}</strong>
              </div>
            )}
            {detected.rollNumber && (
              <div>
                ID / Roll No: <strong className="text-foreground">{detected.rollNumber}</strong>
              </div>
            )}
            {detected.courseName && (
              <div>
                Course: <strong className="text-foreground">{detected.courseName}</strong>
              </div>
            )}
            {detected.collegeName && (
              <div>
                College: <strong className="text-foreground">{detected.collegeName}</strong>
              </div>
            )}
            {detected.universityName && (
              <div>
                University: <strong className="text-foreground">{detected.universityName}</strong>
              </div>
            )}
            {detected.validUntil && (
              <div>
                Validity: <strong className="text-foreground">{detected.validUntil}</strong>
              </div>
            )}
          </div>
        </div>
      )}

      {error && (
        <p className="text-[11px] sm:text-xs text-rose-600">{error}</p>
      )}

      <p className="flex items-center gap-1.5 text-[11px] text-text-tertiary">
        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
        Stored privately for Super Admin verification only and automatically
        deleted if you delete your account.
      </p>
    </div>
  );
}
