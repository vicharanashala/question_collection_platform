import { useState, useEffect, useCallback, useMemo } from 'react'
import {
  legalDocumentsApi,
  getErrorMessage,
  type LegalDocumentRecord,
  type LegalDocumentType,
} from '@/services/api'
import { invalidateActiveLegalDocumentsCache } from '@/hooks/api/legal-documents/useLegalDocuments'
import { StatusPill, formatShortDate } from '@/components/admin/AdminUi'
import { LegalDocumentReader } from '@/features/legal-documents/components/LegalDocumentReader'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/atoms/dialog'
import { Button } from '@/components/atoms/button'
import { Input } from '@/components/atoms/input'
import { Label } from '@/components/atoms/label'
import { Textarea } from '@/components/atoms/textarea'
import { Switch } from '@/components/atoms/switch'
import { cn } from '@/lib/utils'
import { Plus, Eye, Rocket } from 'lucide-react'
import { toast } from 'sonner'

const POLICY_TYPES: { type: LegalDocumentType; label: string }[] = [
  { type: 'privacy', label: 'Privacy Policy' },
  { type: 'terms', label: 'Terms of Service' },
]

function policyStatusPill(status: LegalDocumentRecord['status']) {
  if (status === 'published') return <StatusPill variant="approved" label="Live" />
  if (status === 'draft') return <StatusPill variant="pending" label="Draft" />
  return <StatusPill variant="duplicate" label="Archived" />
}

export function LegalDocumentsPage() {
  const [items, setItems] = useState<LegalDocumentRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [previewDoc, setPreviewDoc] = useState<LegalDocumentRecord | null>(null)

  // New version / draft dialog
  const [createOpen, setCreateOpen] = useState(false)
  const [createType, setCreateType] = useState<LegalDocumentType>('privacy')
  const [summary, setSummary] = useState('')
  const [effectiveDate, setEffectiveDate] = useState(new Date().toISOString().slice(0, 10))
  const [requiresReconsent, setRequiresReconsent] = useState(true)
  const [sectionTitle, setSectionTitle] = useState('')
  const [sectionBody, setSectionBody] = useState('')
  const [saving, setSaving] = useState(false)

  const loadDocs = useCallback(() => {
    setLoading(true)
    legalDocumentsApi
      .adminList()
      .then((res) => {
        setItems(res.items)
        setSelectedId((prev) => {
          if (prev && res.items.some((d) => d.id === prev)) return prev
          return (
            res.items.find((d) => d.type === 'privacy' && d.status === 'published')?.id ??
            res.items[0]?.id ??
            null
          )
        })
      })
      .catch((e) => toast.error(getErrorMessage(e, 'Failed to load legal policies')))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    loadDocs()
  }, [loadDocs])

  const selectedDoc = useMemo(
    () => items.find((d) => d.id === selectedId) ?? items[0] ?? null,
    [items, selectedId],
  )

  const historyForSelected = useMemo(
    () =>
      selectedDoc
        ? items
            .filter((d) => d.type === selectedDoc.type)
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        : [],
    [items, selectedDoc],
  )

  const openNewVersion = (type: LegalDocumentType, base?: LegalDocumentRecord | null) => {
    setCreateType(type)
    setSummary('')
    setEffectiveDate(new Date().toISOString().slice(0, 10))
    setRequiresReconsent(true)
    setSectionTitle(base?.sections?.[0]?.title ?? '1. Overview')
    setSectionBody(base?.sections?.[0]?.body ?? '')
    setCreateOpen(true)
  }

  const handleCreate = async (publishNow: boolean) => {
    if (!summary.trim() || !sectionTitle.trim() || !sectionBody.trim()) {
      toast.error('Please fill in summary, section title, and body')
      return
    }
    setSaving(true)
    try {
      const created = await legalDocumentsApi.adminCreate({
        type: createType,
        effectiveDate: new Date(`${effectiveDate}T00:00:00.000Z`).toISOString(),
        summaryOfChanges: summary.trim(),
        requiresReconsent,
        sections: [
          { id: '1', title: sectionTitle.trim(), body: sectionBody.trim(), order: 1 },
        ],
      })
      if (publishNow) {
        await legalDocumentsApi.adminPublish(created.id, {
          requiresReconsent,
          summaryOfChanges: summary.trim(),
        })
        toast.success(`Published v${created.version}`)
      } else {
        toast.success(`Draft v${created.version} saved`)
      }
      invalidateActiveLegalDocumentsCache()
      setCreateOpen(false)
      loadDocs()
    } catch (e) {
      toast.error(getErrorMessage(e, 'Failed to save policy'))
    } finally {
      setSaving(false)
    }
  }

  const handlePublishDraft = async (doc: LegalDocumentRecord) => {
    setSaving(true)
    try {
      await legalDocumentsApi.adminPublish(doc.id, {
        requiresReconsent: doc.requiresReconsent,
        summaryOfChanges: doc.summaryOfChanges ?? 'Published update',
      })
      toast.success(`${doc.title} v${doc.version} is now live`)
      invalidateActiveLegalDocumentsCache()
      loadDocs()
    } catch (e) {
      toast.error(getErrorMessage(e, 'Failed to publish policy'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[316px_minmax(0,1fr)]">
      {/* Left: Policy Cards + New Policy Button */}
      <div className="space-y-3">
        {loading ? (
          Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-[80px] animate-pulse rounded-[13px] border border-[#DCE4DD] bg-white" />
          ))
        ) : (
          items.slice(0, 8).map((doc) => {
            const active = selectedDoc?.id === doc.id
            return (
              <button
                key={doc.id}
                type="button"
                onClick={() => setSelectedId(doc.id)}
                className={cn(
                  'w-full rounded-[13px] border p-4 text-left transition-all',
                  active
                    ? 'border-[#00552F] bg-[#EAF2EC]'
                    : 'border-[#E2E7E1] bg-white hover:border-[#C4D6CA]',
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-[14px] font-bold text-[#14201A]">
                    {doc.title || (doc.type === 'privacy' ? 'Privacy Policy' : 'Terms of Service')}
                  </p>
                  {policyStatusPill(doc.status)}
                </div>
                <p className="mt-1.5 text-[12px] text-[#6B746E]">
                  v{doc.version} · {doc.status === 'published' ? `Published ${formatShortDate(doc.publishedAt || doc.effectiveDate)}` : 'Draft'}
                </p>
              </button>
            )
          })
        )}

        <button
          type="button"
          onClick={() => openNewVersion('privacy', selectedDoc)}
          className="flex h-11 w-full items-center justify-center gap-1.5 rounded-[12px] border border-dashed border-[#B9CBBF] bg-transparent text-[13px] font-semibold text-[#00552F] transition-colors hover:bg-[#EAF2EC]"
        >
          <Plus className="h-4 w-4" />
          New policy
        </button>
      </div>

      {/* Right: Selected Policy Viewer / Editor */}
      <div className="rounded-[16px] border border-[#DCE4DD] bg-white p-6">
        {!selectedDoc ? (
          <p className="py-16 text-center text-[13.5px] text-[#6B746E]">
            No legal policies created yet. Click <strong>New policy</strong> to get started.
          </p>
        ) : (
          <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-heading text-[20px] font-bold text-[#14201A]">
                  {selectedDoc.title || (selectedDoc.type === 'privacy' ? 'Privacy Policy' : 'Terms of Service')}
                </h2>
                <p className="mt-0.5 text-[12.5px] text-[#6B746E]">
                  v{selectedDoc.version} · {selectedDoc.status === 'published' ? `live since ${formatShortDate(selectedDoc.publishedAt || selectedDoc.effectiveDate)}` : 'draft'} · {selectedDoc.sections?.length ?? 0} section{(selectedDoc.sections?.length ?? 0) === 1 ? '' : 's'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewDoc(selectedDoc)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-[#DCE4DD] bg-white px-3.5 text-[13px] font-semibold text-[#14201A] hover:bg-[#F1F5EE]"
                >
                  <Eye className="h-4 w-4" />
                  Preview
                </button>
                {selectedDoc.status === 'draft' && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handlePublishDraft(selectedDoc)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#00552F] px-3.5 text-[13px] font-semibold text-white hover:bg-[#004425] disabled:opacity-50"
                  >
                    <Rocket className="h-4 w-4" />
                    Publish
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openNewVersion(selectedDoc.type, selectedDoc)}
                  className="inline-flex h-9 items-center rounded-[10px] bg-[#00552F] px-3.5 text-[13px] font-semibold text-white hover:bg-[#004425]"
                >
                  New version
                </button>
              </div>
            </div>

            {/* Sections */}
            <div className="space-y-3 border-t border-[#EEF1EC] pt-5">
              {(selectedDoc.sections ?? []).map((sec) => (
                <div key={sec.id} className="rounded-[12px] border border-[#E6EBE5] bg-[#FAFBF9] p-4">
                  <h4 className="text-[14px] font-bold text-[#14201A]">{sec.title}</h4>
                  <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#3F4943] whitespace-pre-wrap">
                    {sec.body}
                  </p>
                </div>
              ))}
            </div>

            {/* Re-consent notice */}
            <div className="flex items-center gap-3 rounded-[11px] bg-[#F4F3EC] px-4 py-3">
              <Switch checked={!!selectedDoc.requiresReconsent} disabled />
              <p className="text-[12.5px] text-[#3F4943]">
                Ask all users to re-consent on next login (they can&apos;t submit until they accept)
              </p>
            </div>

            {/* Version history */}
            <div className="border-t border-[#EEF1EC] pt-5">
              <h3 className="font-heading text-[15px] font-bold text-[#14201A] mb-3">
                Version history
              </h3>
              <div className="divide-y divide-[#EEF1EC]">
                {historyForSelected.map((ver) => (
                  <button
                    key={ver.id}
                    type="button"
                    onClick={() => setSelectedId(ver.id)}
                    className="flex w-full items-center justify-between gap-3 py-2.5 text-left text-[13px] hover:bg-[#FAFBF9]"
                  >
                    <span className="text-[#14201A]">
                      <span className="font-bold">v{ver.version}</span>
                      <span className="text-[#6B746E]"> · {formatShortDate(ver.publishedAt || ver.createdAt)}</span>
                    </span>
                    {policyStatusPill(ver.status)}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Preview Dialog */}
      <Dialog open={!!previewDoc} onOpenChange={(o) => !o && setPreviewDoc(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{previewDoc?.title} v{previewDoc?.version}</DialogTitle>
          </DialogHeader>
          {previewDoc && (
            <LegalDocumentReader
              type={previewDoc.type}
              title={previewDoc.title}
              version={previewDoc.version}
              effectiveDateLabel={formatShortDate(previewDoc.effectiveDate)}
              summaryOfChanges={previewDoc.summaryOfChanges}
              sections={previewDoc.sections}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* New Version Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Create new policy version</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Type</Label>
                <div className="mt-1 flex gap-2">
                  {POLICY_TYPES.map((pt) => (
                    <button
                      key={pt.type}
                      type="button"
                      onClick={() => setCreateType(pt.type)}
                      className={cn(
                        'flex-1 rounded-lg border py-1.5 text-[12.5px] font-semibold',
                        createType === pt.type
                          ? 'border-[#00552F] bg-[#E6F4EC] text-[#00552F]'
                          : 'border-[#DCE4DD] bg-white text-[#55605A]',
                      )}
                    >
                      {pt.type === 'privacy' ? 'Privacy' : 'Terms'}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <Label htmlFor="eff-date">Effective date</Label>
                <Input
                  id="eff-date"
                  type="date"
                  value={effectiveDate}
                  onChange={(e) => setEffectiveDate(e.target.value)}
                  className="mt-1"
                />
              </div>
            </div>
            <div>
              <Label htmlFor="sum-changes">Summary of changes</Label>
              <Input
                id="sum-changes"
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Updated data retention terms"
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="sec-title">Section heading</Label>
              <Input
                id="sec-title"
                value={sectionTitle}
                onChange={(e) => setSectionTitle(e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="sec-body">Section content</Label>
              <Textarea
                id="sec-body"
                rows={4}
                value={sectionBody}
                onChange={(e) => setSectionBody(e.target.value)}
                className="mt-1"
              />
            </div>
            <div className="flex items-center gap-2.5 pt-1">
              <Switch checked={requiresReconsent} onCheckedChange={setRequiresReconsent} />
              <span className="text-[12.5px] text-[#3F4943]">Require re-consent on next login</span>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button variant="outline" disabled={saving} onClick={() => handleCreate(false)}>
              Save draft
            </Button>
            <Button
              disabled={saving}
              onClick={() => handleCreate(true)}
              className="bg-[#00552F] text-white hover:bg-[#004425]"
            >
              Publish
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
