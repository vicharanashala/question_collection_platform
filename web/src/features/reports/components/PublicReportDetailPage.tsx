/**
 * Public ticket detail page — laid out per Figma "Ticket detail – Web 1":
 * back link, ticket card, replies thread and a Details side card.
 * Read-only: the backend only lets staff reply to reports.
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { AlertCircle, ArrowLeft, Info, Loader2 } from 'lucide-react'
import { reportsApi, getErrorMessage } from '@/services/api'
import { useAuth } from '@/stores/AuthContext'
import { StatusPill, ticketNo } from '@/shared/components/support/ticketUi'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import type { Report } from '@/types'

const FONT_HEADING = "font-['Plus_Jakarta_Sans',system-ui,sans-serif]"

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}
function fmtStamp(iso: string): string {
  const d = new Date(iso)
  return `${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toLowerCase()}`
}

export function PublicReportDetailPage(): ReactNode {
  const navigate = useNavigate()
  const { reportId } = useParams<{ reportId: string }>()
  const { t } = useTranslation()
  const { user } = useAuth()

  const [report, setReport] = useState<Report | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    if (!reportId) return
    setLoading(true)
    try {
      setReport(await reportsApi.getMy(reportId))
    } catch (e) {
      toast.error(getErrorMessage(e, t('report.loadError')))
    } finally {
      setLoading(false)
    }
  }, [reportId, t])

  useEffect(() => { load() }, [load])

  const back = (
    <button type="button" onClick={() => navigate('/home/reports')} className="inline-flex items-center gap-2 text-sm font-bold text-primary hover:underline">
      <ArrowLeft className="h-4 w-4" />
      {t('pagesUi.backToTickets')}
    </button>
  )

  if (loading) {
    return <div className="flex items-center justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
  }

  if (!report) {
    return (
      <div className="mx-auto max-w-6xl space-y-4">
        {back}
        <div className="flex flex-col items-center rounded-2xl border border-border-subtle bg-card px-6 py-12 text-center">
          <AlertCircle className="h-8 w-8 text-destructive" />
          <p className="mt-3 text-sm font-bold text-foreground">{t('report.reportNotFound')}</p>
          <p className="mt-1 text-xs text-text-secondary">{t('report.reportNotFoundHint')}</p>
        </div>
      </div>
    )
  }

  const replies = report.replies ?? []
  const statusLabel = replies.length > 0 && report.status === 'open' ? t('pagesUi.replied') : t(`report.status.${report.status}`)
  const lastUpdate = replies.length > 0 ? replies[replies.length - 1].createdAt : report.updatedAt

  const rows: [string, string][] = [
    [t('pagesUi.ticket'), ticketNo(report.id)],
    [t('pagesUi.category'), t(`report.categories.${report.category}`)],
    [t('pagesUi.submitted'), fmtDate(report.createdAt)],
    [t('pagesUi.lastUpdate'), fmtDate(lastUpdate)],
  ]

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="max-md:hidden">{back}</div>
      <div className="md:hidden">
        <div className="flex items-center justify-between gap-3">
          <p className="text-[13px] text-text-secondary">{ticketNo(report.id)} · {t('pagesUi.submittedOn', { date: fmtDate(report.createdAt) })}</p>
          <StatusPill status={replies.length > 0 && report.status === 'open' ? 'resolved' : report.status} label={statusLabel} />
        </div>
        <h2 className={cn('mt-3 text-2xl font-bold text-foreground', FONT_HEADING)}>{report.title}</h2>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.5fr)] lg:items-start">
        <div className="space-y-5">
          <section className="rounded-2xl border border-border-subtle bg-card p-4 md:p-6">
            <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-text-secondary md:hidden">{t('pagesUi.description')}</p>
            <div className="flex flex-wrap items-center gap-3 max-md:hidden">
              <h2 className={cn('text-2xl font-bold text-foreground', FONT_HEADING)}>{report.title}</h2>
              <StatusPill status={replies.length > 0 && report.status === 'open' ? 'resolved' : report.status} label={statusLabel} />
            </div>
            <p className="whitespace-pre-wrap break-words text-[15px] md:mt-3 leading-relaxed text-foreground">{report.description}</p>
          </section>

          <div>
            <p className="mb-3 text-xs font-bold uppercase tracking-wide text-text-secondary">{t('pagesUi.replies')}</p>
            {replies.length === 0 ? (
              <p className="rounded-2xl border border-border-subtle bg-card px-5 py-6 text-sm text-text-secondary">{t('report.noRepliesYet')}</p>
            ) : (
              <ul className="space-y-4">
                {replies.map((r) => (
                  <li key={r.id} className="flex gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#0B3B27] text-sm font-bold text-[#F1F5EE]">AD</span>
                    <div className="min-w-0 flex-1 rounded-2xl border border-border-subtle bg-card px-5 py-4">
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-sm font-bold text-foreground">{t('pagesUi.supportTeam')}</p>
                        <p className="text-xs text-text-secondary">{fmtStamp(r.createdAt)}</p>
                      </div>
                      <p className="mt-1.5 whitespace-pre-wrap break-words text-[15px] leading-relaxed text-foreground">{r.message}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <aside className="space-y-4">
          <section className="rounded-2xl border border-border-subtle bg-card p-6 max-md:hidden">
            <h2 className={cn('text-lg font-bold text-foreground', FONT_HEADING)}>{t('pagesUi.details')}</h2>
            <dl className="mt-2">
              {rows.map(([k, v], i) => (
                <div key={k} className={cn('flex items-center justify-between gap-4 py-3 text-sm', i < rows.length - 1 && 'border-b border-border-subtle')}>
                  <dt className="text-text-secondary">{k}</dt>
                  <dd className="text-right font-bold text-foreground">{v}</dd>
                </div>
              ))}
            </dl>
          </section>
          {user?.email && (
            <div className="flex items-start gap-3 rounded-xl bg-[#E3EFE5] px-4 py-3 text-sm text-[#14201A] dark:bg-primary/15 dark:text-foreground">
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              <p>{t('pagesUi.emailNote', { email: user.email })}</p>
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}

export default PublicReportDetailPage
