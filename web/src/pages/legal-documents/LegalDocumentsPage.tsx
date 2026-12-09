import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Copy,
  Eye,
  FileText,
  Loader2,
  Mail,
  Pencil,
  Plus,
  Rocket,
  ShieldCheck,
  Trash2,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  getErrorMessage,
  legalDocumentsApi,
  type LegalDocumentRecord,
  type LegalDocumentType,
} from "@/api/client";
import {
  formatEffectiveDate,
  invalidateActiveLegalDocumentsCache,
} from "@/hooks/useLegalDocuments";
import { LegalDocumentReader } from "@/components/legal/LegalDocumentReader";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

interface EditableSection {
  key: string;
  title: string;
  body: string;
}

interface EditorState {
  mode: "create" | "edit";
  editingId?: string;
  editingStatus?: LegalDocumentRecord["status"];
  type: LegalDocumentType;
  version: string;
  title: string;
  effectiveDate: string; // YYYY-MM-DD
  summaryOfChanges: string;
  requiresReconsent: boolean;
  notifyUsersByEmail: boolean;
  sections: EditableSection[];
}

function toDateInputValue(iso?: string | null): string {
  if (!iso) return new Date().toISOString().slice(0, 10);
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 10);
  return d.toISOString().slice(0, 10);
}

function suggestNextVersion(existing: LegalDocumentRecord[]): string {
  if (existing.length === 0) return "1.0";
  let maxMajor = 1;
  let maxMinor = 0;
  for (const doc of existing) {
    const match = /^v?(\d+)(?:\.(\d+))?/.exec(doc.version.trim());
    if (!match) continue;
    const maj = parseInt(match[1], 10);
    const min = match[2] ? parseInt(match[2], 10) : 0;
    if (maj > maxMajor || (maj === maxMajor && min > maxMinor)) {
      maxMajor = maj;
      maxMinor = min;
    }
  }
  return `${maxMajor}.${maxMinor + 1}`;
}

function makeKey(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function StatusBadge({ status }: { status: LegalDocumentRecord["status"] }) {
  const styles = {
    published:
      "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900",
    draft:
      "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900",
    archived:
      "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800/60 dark:text-slate-300 dark:border-slate-700",
  } as const;
  const labels = {
    published: "Published (Live)",
    draft: "Draft",
    archived: "Archived",
  } as const;

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
        styles[status],
      )}
    >
      {labels[status]}
    </span>
  );
}

export function LegalDocumentsPage() {
  const [activeTab, setActiveTab] = useState<LegalDocumentType>("terms");
  const [items, setItems] = useState<LegalDocumentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [editor, setEditor] = useState<EditorState | null>(null);
  const [previewDoc, setPreviewDoc] = useState<LegalDocumentRecord | null>(null);
  const [publishTarget, setPublishTarget] = useState<LegalDocumentRecord | null>(null);
  const [publishReconsent, setPublishReconsent] = useState(true);
  const [publishNotifyEmail, setPublishNotifyEmail] = useState(true);
  const [publishSummary, setPublishSummary] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<LegalDocumentRecord | null>(null);

  const loadDocuments = useCallback(async () => {
    setLoading(true);
    try {
      const res = await legalDocumentsApi.adminList();
      setItems(res.items);
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to load legal documents"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDocuments();
  }, [loadDocuments]);

  const tabItems = useMemo(
    () => items.filter((d) => d.type === activeTab),
    [items, activeTab],
  );

  const activePublishedForTab = useMemo(
    () => tabItems.find((d) => d.status === "published") ?? null,
    [tabItems],
  );

  function openCreateEditor(cloneFrom?: LegalDocumentRecord | null) {
    const type = cloneFrom?.type ?? activeTab;
    const sameTypeDocs = items.filter((d) => d.type === type);
    const defaultTitle =
      cloneFrom?.title ??
      (type === "terms" ? "Terms of Service" : "Privacy Policy");
    const clonedSections: EditableSection[] =
      cloneFrom && cloneFrom.sections.length > 0
        ? cloneFrom.sections.map((s) => ({
            key: makeKey(),
            title: s.title,
            body: s.body,
          }))
        : [{ key: makeKey(), title: "", body: "" }];

    setEditor({
      mode: "create",
      type,
      version: suggestNextVersion(sameTypeDocs),
      title: defaultTitle,
      effectiveDate: toDateInputValue(),
      summaryOfChanges: "",
      requiresReconsent: true,
      notifyUsersByEmail: true,
      sections: clonedSections,
    });
  }

  function openEditEditor(doc: LegalDocumentRecord) {
    setEditor({
      mode: "edit",
      editingId: doc.id,
      editingStatus: doc.status,
      type: doc.type,
      version: doc.version,
      title: doc.title,
      effectiveDate: toDateInputValue(doc.effectiveDate),
      summaryOfChanges: doc.summaryOfChanges ?? "",
      requiresReconsent: doc.requiresReconsent,
      // Default ON for drafts and for Privacy Policy updates; OFF for live Terms typo fixes.
      notifyUsersByEmail: doc.status === "draft" || doc.type === "privacy",
      sections:
        doc.sections.length > 0
          ? doc.sections.map((s) => ({
              key: makeKey(),
              title: s.title,
              body: s.body,
            }))
          : [{ key: makeKey(), title: "", body: "" }],
    });
  }

  function updateSection(
    key: string,
    field: "title" | "body",
    value: string,
  ) {
    setEditor((prev) =>
      prev
        ? {
            ...prev,
            sections: prev.sections.map((s) =>
              s.key === key ? { ...s, [field]: value } : s,
            ),
          }
        : null,
    );
  }

  function addSection() {
    setEditor((prev) =>
      prev
        ? {
            ...prev,
            sections: [...prev.sections, { key: makeKey(), title: "", body: "" }],
          }
        : null,
    );
  }

  function removeSection(key: string) {
    setEditor((prev) => {
      if (!prev) return null;
      if (prev.sections.length <= 1) {
        toast.error("A document must have at least one section");
        return prev;
      }
      return {
        ...prev,
        sections: prev.sections.filter((s) => s.key !== key),
      };
    });
  }

  function moveSection(index: number, delta: -1 | 1) {
    setEditor((prev) => {
      if (!prev) return null;
      const target = index + delta;
      if (target < 0 || target >= prev.sections.length) return prev;
      const next = [...prev.sections];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return { ...prev, sections: next };
    });
  }

  function formatEmailToastSuffix(doc?: LegalDocumentRecord | null): string {
    const info = doc?.emailNotification;
    if (!info?.triggered) return "";
    if (info.recipientCount > 0) {
      return ` Sending email notifications to ${info.recipientCount} ${info.recipientCount === 1 ? "user" : "users"}.`;
    }
    return " No users with a linked email address to notify.";
  }

  async function handleSaveEditor(publishImmediately = false) {
    if (!editor) return;
    if (!editor.version.trim()) {
      toast.error("Version label is required (e.g. 1.1)");
      return;
    }
    if (!editor.title.trim()) {
      toast.error("Title is required");
      return;
    }
    if (!editor.effectiveDate) {
      toast.error("Effective date is required");
      return;
    }
    const cleanedSections = editor.sections.map((s, idx) => ({
      id: String(idx + 1),
      title: s.title.trim(),
      body: s.body.trim(),
      order: idx + 1,
    }));
    if (cleanedSections.some((s) => !s.title || !s.body)) {
      toast.error("Every section must have both a title and body text");
      return;
    }

    setSaving(true);
    try {
      if (editor.mode === "create") {
        const created = await legalDocumentsApi.adminCreate({
          type: editor.type,
          version: editor.version.trim(),
          title: editor.title.trim(),
          effectiveDate: new Date(`${editor.effectiveDate}T00:00:00.000Z`).toISOString(),
          summaryOfChanges: editor.summaryOfChanges.trim() || undefined,
          requiresReconsent: editor.requiresReconsent,
          sections: cleanedSections,
        });
        if (publishImmediately) {
          const published = await legalDocumentsApi.adminPublish(created.id, {
            requiresReconsent: editor.requiresReconsent,
            summaryOfChanges: editor.summaryOfChanges.trim() || undefined,
            notifyUsersByEmail: editor.notifyUsersByEmail,
          });
          toast.success(
            `${published.title} v${published.version} is now live.${formatEmailToastSuffix(published)}`,
          );
        } else {
          toast.success(`Draft v${editor.version.trim()} saved`);
        }
      } else if (editor.editingId) {
        const updated = await legalDocumentsApi.adminUpdate(editor.editingId, {
          ...(editor.editingStatus === "draft" ? { version: editor.version.trim() } : {}),
          title: editor.title.trim(),
          effectiveDate: new Date(`${editor.effectiveDate}T00:00:00.000Z`).toISOString(),
          summaryOfChanges: editor.summaryOfChanges.trim() || null,
          requiresReconsent: editor.requiresReconsent,
          ...(editor.editingStatus === "published"
            ? { notifyUsersByEmail: editor.notifyUsersByEmail }
            : {}),
          sections: cleanedSections,
        });

        if (publishImmediately && editor.editingStatus === "draft") {
          const published = await legalDocumentsApi.adminPublish(editor.editingId, {
            requiresReconsent: editor.requiresReconsent,
            summaryOfChanges: editor.summaryOfChanges.trim() || undefined,
            notifyUsersByEmail: editor.notifyUsersByEmail,
          });
          toast.success(
            `${published.title} v${published.version} is now live.${formatEmailToastSuffix(published)}`,
          );
        } else if (editor.editingStatus === "published") {
          toast.success(
            `Live v${editor.version} updated.${formatEmailToastSuffix(updated)}`,
          );
        } else {
          toast.success(`Draft v${editor.version.trim()} updated`);
        }
      }
      invalidateActiveLegalDocumentsCache();
      setEditor(null);
      await loadDocuments();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to save legal document"));
    } finally {
      setSaving(false);
    }
  }

  function openPublishConfirm(doc: LegalDocumentRecord) {
    setPublishTarget(doc);
    setPublishReconsent(doc.requiresReconsent);
    setPublishNotifyEmail(true);
    setPublishSummary(doc.summaryOfChanges ?? "");
  }

  async function handleConfirmPublish() {
    if (!publishTarget) return;
    setSaving(true);
    try {
      const published = await legalDocumentsApi.adminPublish(publishTarget.id, {
        requiresReconsent: publishReconsent,
        summaryOfChanges: publishSummary.trim() || undefined,
        notifyUsersByEmail: publishNotifyEmail,
      });
      invalidateActiveLegalDocumentsCache();
      toast.success(
        `${publishTarget.title} v${publishTarget.version} is now live.${formatEmailToastSuffix(published)}`,
      );
      setPublishTarget(null);
      await loadDocuments();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to publish legal document"));
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await legalDocumentsApi.adminDelete(deleteTarget.id);
      invalidateActiveLegalDocumentsCache();
      toast.success(`Deleted v${deleteTarget.version}`);
      setDeleteTarget(null);
      await loadDocuments();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to delete legal document"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Legal Policies
          </h1>
          <p className="mt-1 text-sm text-text-secondary">
            Create, edit, publish, and track versions of AnnaDatha&apos;s Terms of
            Service and Privacy Policy.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => openCreateEditor(null)}
            className="gap-1.5"
          >
            <Plus className="h-4 w-4" />
            New Blank Draft
          </Button>
          <Button
            onClick={() => openCreateEditor(activePublishedForTab)}
            className="gap-1.5 bg-emerald-600 text-white hover:bg-emerald-700"
          >
            <Rocket className="h-4 w-4" />
            Publish New Version
          </Button>
        </div>
      </div>

      {/* Type selector tabs */}
      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as LegalDocumentType)}
      >
        <TabsList>
          <TabsTrigger value="terms" className="gap-2">
            <FileText className="h-4 w-4" />
            Terms of Service
          </TabsTrigger>
          <TabsTrigger value="privacy" className="gap-2">
            <ShieldCheck className="h-4 w-4" />
            Privacy Policy
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {/* Version cards */}
      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
        </div>
      ) : tabItems.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 py-14 text-center">
            <FileText className="h-10 w-10 text-text-tertiary" />
            <p className="text-sm font-medium text-foreground">
              No {activeTab === "terms" ? "Terms of Service" : "Privacy Policy"}{" "}
              versions yet.
            </p>
            <Button onClick={() => openCreateEditor(null)} size="sm">
              Create First Draft
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {tabItems.map((doc) => {
            const isPublished = doc.status === "published";
            const isDraft = doc.status === "draft";
            const isArchived = doc.status === "archived";
            return (
              <Card
                key={doc.id}
                className={cn(
                  "transition-shadow hover:shadow-sm",
                  isPublished && "border-emerald-300 dark:border-emerald-800",
                )}
              >
                <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-bold text-foreground">
                        {doc.title}
                      </span>
                      <span className="rounded-md bg-muted px-2 py-0.5 font-mono text-xs font-semibold text-foreground">
                        v{doc.version}
                      </span>
                      <StatusBadge status={doc.status} />
                      {doc.requiresReconsent && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">
                          <CheckCircle2 className="h-3 w-3" />
                          Requires re-accept
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-text-secondary">
                      <span>
                        Effective:{" "}
                        <strong className="text-foreground">
                          {formatEffectiveDate(doc.effectiveDate)}
                        </strong>
                      </span>
                      <span>{doc.sections.length} sections</span>
                      {typeof doc.acceptedUsersCount === "number" && (
                        <span className="inline-flex items-center gap-1">
                          <Users className="h-3.5 w-3.5" />
                          Accepted by{" "}
                          <strong className="text-foreground">
                            {doc.acceptedUsersCount}
                          </strong>{" "}
                          {doc.acceptedUsersCount === 1 ? "user" : "users"}
                        </span>
                      )}
                      {doc.publishedAt && (
                        <span>
                          Published: {formatEffectiveDate(doc.publishedAt)}
                        </span>
                      )}
                    </div>

                    {doc.summaryOfChanges && (
                      <p className="text-xs text-text-secondary">
                        <span className="font-medium text-foreground">
                          Summary:
                        </span>{" "}
                        {doc.summaryOfChanges}
                      </p>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setPreviewDoc(doc)}
                      className="gap-1.5"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Preview
                    </Button>

                    {(isDraft || isPublished) && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openEditEditor(doc)}
                        className="gap-1.5"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        {isPublished ? "Edit (Typo Fix)" : "Edit"}
                      </Button>
                    )}

                    {(isPublished || isArchived) && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openCreateEditor(doc)}
                        className="gap-1.5"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        Clone Draft
                      </Button>
                    )}

                    {isDraft && (
                      <Button
                        size="sm"
                        onClick={() => openPublishConfirm(doc)}
                        className="gap-1.5 bg-emerald-600 text-white hover:bg-emerald-700"
                      >
                        <Rocket className="h-3.5 w-3.5" />
                        Publish
                      </Button>
                    )}

                    {!isPublished && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setDeleteTarget(doc)}
                        className="gap-1.5 border-rose-200 text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create / Edit Dialog */}
      <Dialog
        open={!!editor}
        onOpenChange={(open) => {
          if (!open && !saving) setEditor(null);
        }}
      >
        <DialogContent className="flex max-h-[90vh] w-[95vw] max-w-4xl lg:max-w-4xl flex-col gap-0 overflow-hidden p-0">
          {editor && (
            <>
              <DialogHeader className="border-b border-border-subtle px-6 py-4">
                <DialogTitle>
                  {editor.mode === "create"
                    ? `New ${editor.type === "terms" ? "Terms of Service" : "Privacy Policy"} Draft`
                    : editor.editingStatus === "published"
                      ? `Edit Live ${editor.title} (v${editor.version})`
                      : `Edit Draft ${editor.title} (v${editor.version})`}
                </DialogTitle>
                <DialogDescription>
                  {editor.editingStatus === "published"
                    ? "In-place edits update the active live document directly for minor typo or formatting fixes."
                    : "Edit metadata and sections below. Drafts remain hidden from users until published."}
                </DialogDescription>
              </DialogHeader>

              <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
                {editor.editingStatus === "published" && (
                  <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <p>
                      You are editing the <strong>live published version</strong>{" "}
                      in-place (intended for minor typo fixes). Existing users will{" "}
                      <strong>not</strong> be forced to re-accept for in-place
                      edits. For material legal changes, cancel and use{" "}
                      <strong>Clone Draft</strong> to publish a new version instead.
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="legal-version">Version *</Label>
                    <Input
                      id="legal-version"
                      value={editor.version}
                      disabled={editor.editingStatus === "published"}
                      onChange={(e) =>
                        setEditor({ ...editor, version: e.target.value })
                      }
                      placeholder="e.g. 1.1 or 2.0"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="legal-effective-date">Effective Date *</Label>
                    <Input
                      id="legal-effective-date"
                      type="date"
                      value={editor.effectiveDate}
                      onChange={(e) =>
                        setEditor({ ...editor, effectiveDate: e.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="legal-title">Document Title *</Label>
                    <Input
                      id="legal-title"
                      value={editor.title}
                      onChange={(e) =>
                        setEditor({ ...editor, title: e.target.value })
                      }
                      placeholder="Terms of Service"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="legal-summary">
                    Summary of Changes (shown to users on re-consent)
                  </Label>
                  <Textarea
                    id="legal-summary"
                    rows={2}
                    value={editor.summaryOfChanges}
                    onChange={(e) =>
                      setEditor({ ...editor, summaryOfChanges: e.target.value })
                    }
                    placeholder="e.g. Updated DPDP Act 2023 security and data rights clauses."
                  />
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between rounded-lg border border-border-subtle bg-surface-variant/30 px-4 py-3">
                    <div className="pr-4">
                      <p className="text-sm font-medium text-foreground">
                        Require existing users to re-accept
                      </p>
                      <p className="text-xs text-text-secondary">
                        When published, existing users who have not accepted this
                        version will be prompted to review and accept before
                        continuing.
                      </p>
                    </div>
                    <Switch
                      checked={editor.requiresReconsent}
                      onCheckedChange={(checked) =>
                        setEditor({ ...editor, requiresReconsent: checked })
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between rounded-lg border border-border-subtle bg-surface-variant/30 px-4 py-3">
                    <div className="pr-4">
                      <p className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                        <Mail className="h-4 w-4 text-emerald-600" />
                        Notify users via email
                      </p>
                      <p className="text-xs text-text-secondary">
                        {editor.editingStatus === "published"
                          ? "Send an email notice about this policy update to all users with a linked email address."
                          : "When published, automatically email all active users with a linked email address about the updated policy."}
                      </p>
                    </div>
                    <Switch
                      checked={editor.notifyUsersByEmail}
                      onCheckedChange={(checked) =>
                        setEditor({ ...editor, notifyUsersByEmail: checked })
                      }
                    />
                  </div>
                </div>

                {/* Sections Builder */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <Label className="text-sm font-semibold">
                        Sections ({editor.sections.length})
                      </Label>
                      <p className="text-[11px] text-text-secondary">
                        Tip: Use blank lines for paragraphs,{" "}
                        <code className="rounded bg-muted px-1 py-0.5 font-mono text-[10px]">
                          - item
                        </code>{" "}
                        for bullet points, and{" "}
                        <code className="rounded bg-muted px-1 py-0.5 font-mono text-[10px]">
                          **bold**
                        </code>{" "}
                        for emphasis.
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={addSection}
                      className="gap-1.5"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Section
                    </Button>
                  </div>

                  <div className="space-y-3">
                    {editor.sections.map((section, idx) => (
                      <div
                        key={section.key}
                        className="rounded-lg border border-border-subtle bg-surface p-3.5 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-emerald-50 px-2 text-xs font-bold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                            Section {idx + 1}
                          </span>
                          <div className="flex items-center gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              disabled={idx === 0}
                              onClick={() => moveSection(idx, -1)}
                              title="Move up"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              disabled={idx === editor.sections.length - 1}
                              onClick={() => moveSection(idx, 1)}
                              title="Move down"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                              onClick={() => removeSection(section.key)}
                              title="Delete section"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>

                        <Input
                          value={section.title}
                          onChange={(e) =>
                            updateSection(section.key, "title", e.target.value)
                          }
                          placeholder="Section heading (e.g. Acceptance of Terms)"
                        />
                        <Textarea
                          rows={4}
                          value={section.body}
                          onChange={(e) =>
                            updateSection(section.key, "body", e.target.value)
                          }
                          placeholder="Section content..."
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <DialogFooter className="border-t border-border-subtle px-6 py-4 gap-2">
                <Button
                  variant="outline"
                  disabled={saving}
                  onClick={() => setEditor(null)}
                >
                  Cancel
                </Button>
                {editor.editingStatus === "published" ? (
                  <Button
                    disabled={saving}
                    onClick={() => void handleSaveEditor(false)}
                    className="gap-1.5 bg-emerald-600 text-white hover:bg-emerald-700"
                  >
                    {saving ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Rocket className="h-4 w-4" />
                    )}
                    Save Live Changes
                  </Button>
                ) : (
                  <>
                    <Button
                      variant="outline"
                      disabled={saving}
                      onClick={() => void handleSaveEditor(false)}
                    >
                      {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                      {editor.mode === "create"
                        ? "Save as Draft"
                        : "Save Draft"}
                    </Button>
                    <Button
                      disabled={saving}
                      onClick={() => void handleSaveEditor(true)}
                      className="gap-1.5 bg-emerald-600 text-white hover:bg-emerald-700"
                    >
                      {saving ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Rocket className="h-4 w-4" />
                      )}
                      Save &amp; Publish
                    </Button>
                  </>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Preview Dialog */}
      <Dialog
        open={!!previewDoc}
        onOpenChange={(open) => {
          if (!open) setPreviewDoc(null);
        }}
      >
        <DialogContent className="flex h-[min(90vh,860px)] w-[95vw] max-w-5xl lg:max-w-5xl flex-col gap-0 overflow-hidden p-0">
          {previewDoc && (
            <>
              <DialogHeader className="shrink-0 border-b border-border-subtle px-6 py-4 pr-12">
                <div className="flex flex-wrap items-center gap-2.5">
                  <DialogTitle>{previewDoc.title}</DialogTitle>
                  <span className="rounded bg-muted px-2 py-0.5 font-mono text-xs font-semibold">
                    v{previewDoc.version}
                  </span>
                  <StatusBadge status={previewDoc.status} />
                </div>
                <DialogDescription>
                  Effective {formatEffectiveDate(previewDoc.effectiveDate)} ·{" "}
                  {previewDoc.sections.length} clauses
                </DialogDescription>
              </DialogHeader>

              <LegalDocumentReader
                type={previewDoc.type}
                title={previewDoc.title}
                version={previewDoc.version}
                effectiveDateLabel={formatEffectiveDate(previewDoc.effectiveDate)}
                summaryOfChanges={previewDoc.summaryOfChanges}
                summaryVariant="info"
                sections={previewDoc.sections}
                showToc
                showMasthead
              />

              <DialogFooter className="shrink-0 border-t border-border-subtle bg-surface-variant/20 px-6 py-3 gap-2">
                {previewDoc.status === "draft" && (
                  <Button
                    onClick={() => {
                      const docToPublish = previewDoc;
                      setPreviewDoc(null);
                      openPublishConfirm(docToPublish);
                    }}
                    className="gap-1.5 bg-emerald-600 text-white hover:bg-emerald-700"
                  >
                    <Rocket className="h-4 w-4" />
                    Publish
                  </Button>
                )}
                <Button variant="outline" onClick={() => setPreviewDoc(null)}>
                  Close
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Publish Confirmation Dialog */}
      <Dialog
        open={!!publishTarget}
        onOpenChange={(open) => {
          if (!open && !saving) setPublishTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          {publishTarget && (
            <>
              <DialogHeader>
                <DialogTitle>
                  Publish {publishTarget.title} v{publishTarget.version}?
                </DialogTitle>
                <DialogDescription>
                  This will make v{publishTarget.version} live across the
                  platform and automatically archive the previous published
                  version.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 py-2">
                <div className="flex items-center justify-between rounded-lg border border-border-subtle p-3">
                  <div className="pr-3">
                    <p className="text-sm font-medium text-foreground">
                      Require existing users to re-accept
                    </p>
                    <p className="text-xs text-text-secondary">
                      Show a consent modal to verified users on their next
                      visit.
                    </p>
                  </div>
                  <Switch
                    checked={publishReconsent}
                    onCheckedChange={setPublishReconsent}
                  />
                </div>

                <div className="flex items-center justify-between rounded-lg border border-border-subtle p-3">
                  <div className="pr-3">
                    <p className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                      <Mail className="h-4 w-4 text-emerald-600" />
                      Notify users via email
                    </p>
                    <p className="text-xs text-text-secondary">
                      Email all active users who have a linked email address
                      about this updated policy.
                    </p>
                  </div>
                  <Switch
                    checked={publishNotifyEmail}
                    onCheckedChange={setPublishNotifyEmail}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="publish-summary">
                    Summary of Changes (optional)
                  </Label>
                  <Textarea
                    id="publish-summary"
                    rows={2}
                    value={publishSummary}
                    onChange={(e) => setPublishSummary(e.target.value)}
                    placeholder="Briefly describe what changed in this version..."
                  />
                </div>
              </div>

              <DialogFooter>
                <Button
                  variant="outline"
                  disabled={saving}
                  onClick={() => setPublishTarget(null)}
                >
                  Cancel
                </Button>
                <Button
                  disabled={saving}
                  onClick={() => void handleConfirmPublish()}
                  className="bg-emerald-600 text-white hover:bg-emerald-700"
                >
                  {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Publish Live
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open && !saving) setDeleteTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          {deleteTarget && (
            <>
              <DialogHeader>
                <DialogTitle>
                  Delete {deleteTarget.title} v{deleteTarget.version}?
                </DialogTitle>
                <DialogDescription>
                  This removes v{deleteTarget.version} ({deleteTarget.status})
                  from the legal policies list. Archived versions that users
                  have already consented to cannot be deleted.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button
                  variant="outline"
                  disabled={saving}
                  onClick={() => setDeleteTarget(null)}
                >
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  disabled={saving}
                  onClick={() => void handleConfirmDelete()}
                >
                  {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Delete
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default LegalDocumentsPage;
