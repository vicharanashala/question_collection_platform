import { useState, useEffect, useCallback } from 'react'
import { faqApi, getErrorMessage } from '@/services/api'
import { useDebouncedValue } from '@/hooks/ui/useDebouncedValue'
import { StatusPill, TagPill, formatShortDate } from '@/components/admin/AdminUi'
import { Switch } from '@/components/atoms/switch'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/atoms/select'
import { cn, formatNumber } from '@/lib/utils'
import { Search, Plus, MoreHorizontal } from 'lucide-react'
import { toast } from 'sonner'
import type { Faq, FaqAudience, FaqCategory } from '@/types'

const CATEGORY_LIST: { key: '' | FaqCategory; label: string }[] = [
  { key: '', label: 'All FAQs' },
  { key: 'account', label: 'Account' },
  { key: 'payment', label: 'Wallet & payments' },
  { key: 'question', label: 'Questions' },
  { key: 'general', label: 'General' },
]

function categoryLabel(cat: string): string {
  return CATEGORY_LIST.find((c) => c.key === cat)?.label ?? cat
}

export function FaqsPage() {
  const [faqs, setFaqs] = useState<Faq[]>([])
  const [loading, setLoading] = useState(true)
  const [categoryFilter, setCategoryFilter] = useState<'' | FaqCategory>('')
  const [search, setSearch] = useState('')
  const [counts, setCounts] = useState<Record<string, number>>({})

  // Editor state
  const [editingId, setEditingId] = useState<string | null>(null)
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')
  const [category, setCategory] = useState<FaqCategory>('general')
  const [audience, setAudience] = useState<FaqAudience>('all')
  const [isVisible, setIsVisible] = useState(true)
  const [saving, setSaving] = useState(false)

  const debouncedSearch = useDebouncedValue(search, 300)

  const loadFaqs = useCallback(() => {
    setLoading(true)
    faqApi
      .getAll({
        category: categoryFilter || undefined,
        search: debouncedSearch || undefined,
        page: 1,
        limit: 100,
        sortBy: 'displayOrder',
        sortOrder: 'ASC',
      })
      .then((res) => {
        setFaqs(res.items)
        if (!categoryFilter && !debouncedSearch) {
          const map: Record<string, number> = { '': res.items.length }
          for (const f of res.items) map[f.category] = (map[f.category] ?? 0) + 1
          setCounts(map)
        }
      })
      .catch((e) => toast.error(getErrorMessage(e, 'Failed to load FAQs')))
      .finally(() => setLoading(false))
  }, [categoryFilter, debouncedSearch])

  useEffect(() => {
    loadFaqs()
  }, [loadFaqs])

  const openFaq = (f: Faq) => {
    setEditingId(f.id)
    setQuestion(f.question)
    setAnswer(f.answer)
    setCategory(f.category)
    setAudience(f.audience ?? 'all')
    setIsVisible(f.isVisible)
  }

  const startNewFaq = () => {
    setEditingId(null)
    setQuestion('')
    setAnswer('')
    setCategory(categoryFilter || 'general')
    setAudience('all')
    setIsVisible(false)
  }

  const handleSave = async (publish: boolean) => {
    if (!question.trim() || !answer.trim()) {
      toast.error('Question and answer are required')
      return
    }
    setSaving(true)
    try {
      if (editingId) {
        await faqApi.update(editingId, {
          question: question.trim(),
          answer: answer.trim(),
          category,
          audience,
          isVisible: publish,
        })
        toast.success(publish ? 'FAQ published' : 'Draft saved')
      } else {
        const created = await faqApi.create({
          question: question.trim(),
          answer: answer.trim(),
          category,
          audience,
          isVisible: publish,
        })
        setEditingId(created.id)
        toast.success(publish ? 'FAQ created and published' : 'FAQ saved as draft')
      }
      setIsVisible(publish)
      loadFaqs()
    } catch (e) {
      toast.error(getErrorMessage(e, 'Failed to save FAQ'))
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!editingId) return
    setSaving(true)
    try {
      await faqApi.remove(editingId)
      toast.success('FAQ deleted')
      startNewFaq()
      loadFaqs()
    } catch (e) {
      toast.error(getErrorMessage(e, 'Failed to delete FAQ'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[204px_minmax(0,1fr)_336px]">
      {/* Column 1: Categories */}
      <div className="rounded-[14px] border border-[#DCE4DD] bg-white p-3 space-y-1">
        {CATEGORY_LIST.map((cat) => {
          const active = categoryFilter === cat.key
          return (
            <button
              key={cat.key || 'all'}
              type="button"
              onClick={() => setCategoryFilter(cat.key)}
              className={cn(
                'flex w-full items-center justify-between rounded-[9px] px-3 py-2 text-[13px] transition-colors',
                active
                  ? 'bg-[#EAF2EC] font-semibold text-[#00552F]'
                  : 'font-medium text-[#3F4943] hover:bg-[#F8F7F2]',
              )}
            >
              <span className="truncate">{cat.label}</span>
              <span className="text-[12px] tabular-nums text-[#6B746E]">
                {formatNumber(counts[cat.key] ?? 0)}
              </span>
            </button>
          )
        })}
      </div>

      {/* Column 2: FAQ List */}
      <div className="overflow-hidden rounded-[14px] border border-[#DCE4DD] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3.5">
          <div className="relative flex-1 min-w-[180px] max-w-[260px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B746E]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search FAQs"
              className="h-9 w-full rounded-[10px] border border-[#DCE4DD] bg-white pl-9 pr-3 text-[13px] text-[#14201A] placeholder:text-[#8B958F] focus:border-[#00552F] focus:outline-none focus:ring-1 focus:ring-[#00552F]"
            />
          </div>
          <button
            type="button"
            onClick={startNewFaq}
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#00552F] px-3.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#004425]"
          >
            <Plus className="h-4 w-4" />
            New FAQ
          </button>
        </div>

        <div className="border-t border-[#EEF1EC]">
          <div className="grid grid-cols-[minmax(0,1fr)_110px_88px] border-b border-[#E6EBE5] px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B746E]">
            <span>Question</span>
            <span>Status</span>
            <span className="text-right">Actions</span>
          </div>

          {loading ? (
            <div className="space-y-2 p-4">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="h-14 animate-pulse rounded-lg bg-[#EDF1EB]" />
              ))}
            </div>
          ) : faqs.length === 0 ? (
            <p className="px-4 py-12 text-center text-[13px] text-[#6B746E]">
              No FAQs found. Click <strong>New FAQ</strong> to create one.
            </p>
          ) : (
            <div className="divide-y divide-[#EEF1EC]">
              {faqs.map((faq) => {
                const active = editingId === faq.id
                return (
                  <div
                    key={faq.id}
                    onClick={() => openFaq(faq)}
                    className={cn(
                      'grid cursor-pointer grid-cols-[minmax(0,1fr)_110px_88px] items-center gap-2 px-4 py-3.5 transition-colors hover:bg-[#FAFBF9]',
                      active && 'bg-[#F2F7F3]',
                    )}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[13.5px] font-semibold text-[#14201A]">
                        {faq.question}
                      </p>
                      <div className="mt-1.5 flex items-center gap-2 text-[11.5px] text-[#6B746E]">
                        <TagPill className="text-[11px]">{categoryLabel(faq.category)}</TagPill>
                        <span className="truncate">{formatShortDate(faq.updatedAt)}</span>
                      </div>
                    </div>
                    <div>
                      <StatusPill
                        variant={faq.isVisible ? 'approved' : 'duplicate'}
                        label={faq.isVisible ? 'Published' : 'Draft'}
                      />
                    </div>
                    <div
                      className="flex items-center justify-end gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => openFaq(faq)}
                        className="h-7 rounded-lg border border-[#DCE4DD] bg-white px-2.5 text-[12px] font-semibold text-[#14201A] hover:bg-[#F1F5EE]"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => openFaq(faq)}
                        aria-label="More options"
                        className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#DCE4DD] bg-white text-[#55605A] hover:bg-[#F1F5EE]"
                      >
                        <MoreHorizontal className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {/* Column 3: Edit / Create FAQ Panel */}
      <div className="rounded-[16px] border border-[#DCE4DD] bg-white p-5 lg:sticky lg:top-0">
        <div className="mb-4 flex items-center justify-between gap-2">
          <h3 className="font-heading text-[16px] font-bold text-[#14201A]">
            {editingId ? 'Edit FAQ' : 'New FAQ'}
          </h3>
          <StatusPill
            variant={isVisible ? 'approved' : 'duplicate'}
            label={isVisible ? 'Published' : 'Draft'}
          />
        </div>

        <div className="grid grid-cols-2 gap-3 mb-3.5">
          <div>
            <label className="mb-1 block text-[12px] font-semibold text-[#14201A]">Category</label>
            <Select value={category} onValueChange={(v) => setCategory(v as FaqCategory)}>
              <SelectTrigger className="h-9 rounded-[9px] border-[#DCE4DD] text-[13px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="account">Account</SelectItem>
                <SelectItem value="payment">Wallet & payments</SelectItem>
                <SelectItem value="question">Questions</SelectItem>
                <SelectItem value="general">General</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-[12px] font-semibold text-[#14201A]">Audience</label>
            <Select value={audience} onValueChange={(v) => setAudience(v as FaqAudience)}>
              <SelectTrigger className="h-9 rounded-[9px] border-[#DCE4DD] text-[13px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All users</SelectItem>
                <SelectItem value="anveshan">Anveshan</SelectItem>
                <SelectItem value="user">Regular users</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="mb-3.5">
          <label className="mb-1 block text-[12px] font-semibold text-[#14201A]">Question</label>
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Enter the FAQ question…"
            className="h-9 w-full rounded-[9px] border border-[#DCE4DD] bg-white px-3 text-[13px] text-[#14201A] placeholder:text-[#8B958F] focus:border-[#00552F] focus:outline-none focus:ring-1 focus:ring-[#00552F]"
          />
        </div>

        <div className="mb-4">
          <label className="mb-1 block text-[12px] font-semibold text-[#14201A]">Answer</label>
          <textarea
            rows={5}
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            placeholder="Write a clear, helpful answer…"
            className="w-full resize-none rounded-[9px] border border-[#DCE4DD] bg-white px-3 py-2 text-[13px] text-[#14201A] placeholder:text-[#8B958F] focus:border-[#00552F] focus:outline-none focus:ring-1 focus:ring-[#00552F]"
          />
        </div>

        <div className="mb-5 flex items-center gap-2.5">
          <Switch checked={isVisible} onCheckedChange={setIsVisible} />
          <span className="text-[12.5px] text-[#3F4943]">Visible to users in the app</span>
        </div>

        <div className="flex items-center justify-between gap-2">
          {editingId ? (
            <button
              type="button"
              onClick={handleDelete}
              disabled={saving}
              className="h-9 rounded-[9px] border border-[#F2C7C4] bg-white px-3 text-[13px] font-semibold text-[#A3221B] hover:bg-[#FCEAE8] disabled:opacity-50"
            >
              Delete
            </button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleSave(false)}
              disabled={saving}
              className="h-9 rounded-[9px] border border-[#DCE4DD] bg-white px-3.5 text-[13px] font-semibold text-[#14201A] hover:bg-[#F1F5EE] disabled:opacity-50"
            >
              Save draft
            </button>
            <button
              type="button"
              onClick={() => handleSave(true)}
              disabled={saving}
              className="h-9 rounded-[9px] bg-[#00552F] px-3.5 text-[13px] font-semibold text-white hover:bg-[#004425] disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Publish'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
