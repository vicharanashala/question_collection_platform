/**
 * Public Support page — laid out per Figma "Support tickets – Web 1":
 * a "Raise a support ticket" form on the left and "Your tickets" on the right.
 * Backed by the reports API (POST /reports, GET /reports/my).
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ChevronRight, Loader2, Send } from 'lucide-react'
import { reportsApi, getErrorMessage } from '@/services/api'
import { Button } from '@/components/atoms/button'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import { StatusPill, ticketNo } from '@/shared/components/support/ticketUi'
import type { Report } from '@/types'

const FONT_HEADING = "font-['Plus_Jakarta_Sans',system-ui,sans-serif]"
const CATEGORIES = ['payout_issue', 'question_issue', 'bug', 'abuse', 'feature_request', 'other'] as const

export function PublicReportsPage(): ReactNode {
  const navigate = useNavigate()
  const { t } = useTranslation()

  const [title, setTitle] = useState('')
  const [category, setCategory] = useState<string>('other')
  const [description, setDescription] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [tickets, setTickets] = useState<Report[]>([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    try {
      const res = await reportsApi.listMy({ page: 1, limit: 30 })
      setTickets(res.items ?? [])
    } catch (e) {
      toast.error(getErrorMessage(e, t('pagesUi.ticketsLoadError')))
    } finally {
      setLoading(false)
    }
  }, [t])

  useEffect(() => { load() }, [load])

  const canSubmit = title.trim().length >= 3 && description.trim().length >= 10 && !submitting

  async function submit() {
    if (!canSubmit) return
    setSubmitting(true)
    try {
      await reportsApi.create({ title: title.trim(), description: description.trim(), category })
      toast.success(t('pagesUi.ticketSubmitted'))
      setTitle('')
      setDescription('')
      await load()
    } catch (e) {
      toast.error(getErrorMessage(e, t('pagesUi.ticketSubmitError')))
    } finally {
      setSubmitting(false)
    }
  }

  const inputCls = 'w-full rounded-xl border border-border bg-card px-3.5 text-[15px] text-foreground outline-none placeholder:text-text-secondary focus:border-primary'

  return (
    <div className="mx-auto max-w-6xl">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:items-start">
        <section className="rounded-2xl border border-border-subtle bg-card p-6">
          <h2 className={cn('text-xl font-bold text-foreground', FONT_HEADING)}>{t('pagesUi.raiseTitle')}</h2>
          <p className="mt-1 text-sm text-text-secondary">{t('pagesUi.raiseSub')}</p>

          <div className="mt-4 space-y-4">
            <div>
              <label htmlFor="tk-subject" className="text-sm font-bold text-foreground">{t('pagesUi.subject')}</label>
              <input id="tk-subject" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder={t('pagesUi.subjectPlaceholder')} className={cn(inputCls, 'mt-1.5 h-12')} />
            </div>
            <div className="max-md:hidden">
              <label htmlFor="tk-cat" className="text-sm font-bold text-foreground">{t('pagesUi.category')}</label>
              <select id="tk-cat" value={category} onChange={(e) => setCategory(e.target.value)} className={cn(inputCls, 'mt-1.5 h-12')}>
                {CATEGORIES.map((c) => <option key={c} value={c}>{t(`report.categories.${c}`)}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="tk-desc" className="text-sm font-bold text-foreground">{t('pagesUi.description')}</label>
              <textarea id="tk-desc" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} rows={5} placeholder={t('pagesUi.descriptionPlaceholder')} className={cn(inputCls, 'mt-1.5 resize-none py-3')} />
            </div>
          </div>

          <div className="mt-5 flex justify-end max-md:[&>button]:w-full">
            <Button onClick={submit} disabled={!canSubmit} className="h-12 rounded-xl px-6 text-[15px] font-bold">
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4 max-md:hidden" />}
              {t('pagesUi.submitTicket')}
            </Button>
          </div>
        </section>

        <section className="md:rounded-2xl md:border md:border-border-subtle md:bg-card md:p-6">
          <h2 className={cn('text-xl font-bold text-foreground max-md:px-1 max-md:text-xs max-md:uppercase max-md:tracking-wide max-md:text-text-secondary', FONT_HEADING)}>{t('pagesUi.yourTickets')}</h2>
          {loading ? (
            <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>
          ) : tickets.length === 0 ? (
            <p className="py-10 text-center text-sm text-text-secondary">{t('pagesUi.noTickets')}</p>
          ) : (
            <ul className="mt-2 max-md:rounded-2xl max-md:border max-md:border-border-subtle max-md:bg-card max-md:px-4">
              {tickets.map((tk, i) => (
                <li key={tk.id} className={cn(i > 0 && 'border-t border-border-subtle')}>
                  <button type="button" onClick={() => navigate(`/home/reports/${tk.id}`)} className="flex w-full items-start gap-3 py-4 text-left">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-base font-bold text-foreground">{tk.title}</span>
                      <span className="mt-1 block truncate text-sm text-text-secondary">{tk.description}</span>
                      <span className="mt-2 block text-xs text-text-secondary">
                        {t('pagesUi.submittedOn', { date: new Date(tk.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) })} · {ticketNo(tk.id)}
                      </span>
                    </span>
                    <StatusPill status={tk.replies && tk.replies.length > 0 && tk.status === 'open' ? 'resolved' : tk.status} label={tk.replies && tk.replies.length > 0 && tk.status === 'open' ? t('pagesUi.replied') : t(`report.status.${tk.status}`)} />
                    <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-text-secondary max-md:hidden" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}

export default PublicReportsPage
