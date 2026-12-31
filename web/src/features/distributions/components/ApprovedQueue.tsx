import { useState, useEffect, useCallback } from 'react'
import { TesterFilter, type TesterFilterValue } from '@/components/user/TesterFilter'
import { distributor, getErrorMessage } from '@/services/api'
import { Button } from '@/components/atoms/button'
import { Card, CardContent } from '@/components/atoms/card'
import { Input } from '@/components/atoms/input'
import { Loader2, Search, RefreshCw, Send } from 'lucide-react'
import { toast } from 'sonner'
import type { Question } from '@/types'
import { Pagination } from '@/features/distributions/components/Pagination'
import { AssignStatesDialog } from '@/features/distributions/components/AssignStatesDialog'
import { useTranslation } from 'react-i18next'

/**
 * "Approved Queue" tab — lists questions in `approved` status so the
 * distributor can pick states to assign them to.
 */
export function ApprovedQueue() {
  const { t } = useTranslation()
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(20)
  const [search, setSearch] = useState('')
  const [testerFilter, setTesterFilter] = useState<TesterFilterValue>('')
  const [items, setItems] = useState<Question[]>([])
  const [total, setTotal] = useState(0)
  const [pages, setPages] = useState(0)
  const [loading, setLoading] = useState(false)
  const [assignFor, setAssignFor] = useState<Question | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const list = await distributor.listApprovedQuestions({ page, limit, search, tester: testerFilter || undefined })
      setItems(list.items)
      setTotal(list.total)
      setPages(list.pages)
    } catch (e) {
      toast.error(getErrorMessage(e, 'Failed to load approved questions.'))
    } finally {
      setLoading(false)
    }
  }, [page, limit, search, testerFilter])

  useEffect(() => { load() }, [load])

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="pt-4 flex flex-wrap gap-3 items-center">
          <div className="flex items-center gap-2 flex-1 min-w-[200px]">
            <Search className="h-4 w-4 text-muted-foreground" />
            <Input
              placeholder={t('approvedQueue.searchApprovedQuestions')}
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1) }}
            />
          </div>
          <div className="w-44">
            <TesterFilter value={testerFilter} onChange={(value) => { setTesterFilter(value); setPage(1) }} />
          </div>
          <Button variant="outline" onClick={load} disabled={loading}>
            <RefreshCw className={`h-4 w-4 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
            {t('common.refresh')}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          <table className="w-full text-xs sm:text-xs sm:text-sm">
            <thead className="bg-surface text-muted-foreground">
              <tr>
                <th className="text-left px-4 py-2 font-medium">{t('wallet.questionText')}</th>
                <th className="text-left px-4 py-2 font-medium">{t('approvedQueue.origin')}</th>
                <th className="text-left px-4 py-2 font-medium">{t('myQuestions.approved')}</th>
                <th className="text-right px-4 py-2 font-medium">{t('profile.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {loading && items.length === 0 ? (
                <tr><td colSpan={4} className="px-4 py-8 text-center text-muted-foreground">
                  <Loader2 className="inline h-4 w-4 mr-2 animate-spin" /> {t('common.loading')}
                </td></tr>
              ) : items.length === 0 ? (
                <tr><td colSpan={4} className="px-4 py-8 text-center text-muted-foreground">{t('approvedQueue.noApprovedQuestionsWaiting')}</td></tr>
              ) : items.map((q) => (
                <tr key={q.id} className="border-t border-border">
                  <td className="px-4 py-2 max-w-md">
                    <div className="line-clamp-2">{q.questionText}</div>
                  </td>
                  <td className="px-4 py-2 text-[11px] sm:text-[11px] sm:text-xs text-muted-foreground">
                    {[q.state, q.district].filter(Boolean).join(' / ')}
                  </td>
                  <td className="px-4 py-2 text-[11px] sm:text-[11px] sm:text-xs text-muted-foreground">
                    {q.reviewedAt ? new Date(q.reviewedAt).toLocaleDateString() : '—'}
                  </td>
                  <td className="px-4 py-2 text-right">
                    <Button size="sm" onClick={() => setAssignFor(q)}>
                      <Send className="h-4 w-4 mr-1.5" />
                      {t('approvedQueue.assignStates')}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
        <Pagination
          page={page} pages={pages} total={total} limit={limit}
          onPage={setPage} onLimit={(l) => { setLimit(l); setPage(1) }}
        />
      </Card>

      {assignFor && (
        <div className='w-[80vw]'>
        <AssignStatesDialog
          question={assignFor}
          onClose={() => setAssignFor(null)}
          onDone={() => { setAssignFor(null); load() }}
        />
        </div>
      )}
    </div>
  )
}