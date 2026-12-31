/**
 * Public Notifications page — laid out per Figma "Notifications – Web 1":
 * All / Unread tabs, "Mark all read", and notifications grouped into Today / Earlier.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { notificationApi, getErrorMessage } from '@/services/api'
import { Button } from '@/components/atoms/button'
import {
  Bell, CheckCircle2, XCircle, Clock, Info, Banknote, Wallet, MessageCircle,
  AlertTriangle, ShieldOff, Loader2, FileText,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { MobileHeaderAction } from '@/shared/components/layout/MobileHeaderAction'
import { toast } from 'sonner'
import type { Notification } from '@/types'

const PAGE_SIZE = 50
const FONT_HEADING = "font-['Plus_Jakarta_Sans',system-ui,sans-serif]"

const GREEN = 'bg-[#E3EFE5] text-primary dark:bg-primary/20'
const AMBER = 'bg-[#FFF1C9] text-[#9A6200] dark:bg-amber-950/40 dark:text-amber-300'
const RED = 'bg-[#FCE4E1] text-[#B42318] dark:bg-rose-950/40 dark:text-rose-300'
const BLUE = 'bg-[#E4ECF7] text-[#2F5D9E] dark:bg-sky-950/40 dark:text-sky-300'

const TYPE_ICON: Record<string, { icon: typeof Bell; tone: string }> = {
  question_approved:       { icon: CheckCircle2, tone: GREEN },
  question_rejected:       { icon: XCircle, tone: RED },
  question_held:           { icon: Clock, tone: AMBER },
  question_info_requested: { icon: Info, tone: BLUE },
  reward_credited:         { icon: Banknote, tone: AMBER },
  withdrawal_approved:     { icon: Wallet, tone: AMBER },
  withdrawal_rejected:     { icon: Wallet, tone: RED },
  report_reply:            { icon: MessageCircle, tone: BLUE },
  report_closed:           { icon: CheckCircle2, tone: GREEN },
  account_suspended:       { icon: AlertTriangle, tone: AMBER },
  account_banned:          { icon: ShieldOff, tone: RED },
  legal_policy_updated:    { icon: FileText, tone: BLUE },
}

function toneFor(type: string) {
  return TYPE_ICON[type] ?? { icon: Bell, tone: GREEN }
}

function targetFor(n: Notification): string | null {
  const data = n.data as Record<string, unknown> | null
  if (n.type === 'legal_policy_updated') {
    return data?.documentType === 'privacy' ? '/home/privacy' : '/home/terms'
  }
  if (n.triggerType === 'question') return '/home/questions'
  if (n.triggerType === 'withdraw') return '/home/wallet'
  if (n.triggerType === 'report' && data?.reportId) return `/home/reports/${data.reportId}`
  return null
}

function isToday(iso: string): boolean {
  const d = new Date(iso)
  const now = new Date()
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()
}

function stamp(iso: string): string {
  const d = new Date(iso)
  if (isToday(iso)) return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toLowerCase()
  const days = (Date.now() - d.getTime()) / 86_400_000
  if (days < 7) return d.toLocaleDateString('en-IN', { weekday: 'short' })
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
}

function NotificationRow({ item, onPress }: { item: Notification; onPress: () => void }) {
  const { icon: Icon, tone } = toneFor(item.type)
  return (
    <button
      type="button"
      onClick={onPress}
      className={cn(
        'flex w-full items-start gap-4 border-t border-border-subtle px-5 py-4 text-left transition-colors first:border-t-0 hover:bg-surface-variant/40',
        item.isRead ? 'md:bg-[#FBFAF5] md:dark:bg-transparent' : 'max-md:bg-card',
      )}
    >
      <span className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-xl', tone)}>
        <Icon className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-start justify-between gap-3">
          <span className="flex min-w-0 items-center gap-2">
            <span className="truncate text-base font-bold text-foreground">{item.title}</span>
            {!item.isRead && <span className="h-2 w-2 shrink-0 rounded-full bg-[#C2410C] max-md:hidden" aria-hidden />}
          </span>
          <span className="shrink-0 text-[13px] text-text-secondary">{stamp(item.createdAt)}</span>
        </span>
        <span className="mt-1 line-clamp-3 block text-sm text-text-secondary md:line-clamp-2">{item.body}</span>
      </span>
      <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full md:hidden', !item.isRead && 'bg-primary')} aria-hidden />
    </button>
  )
}

function Group({ label, items, onOpen }: { label: string; items: Notification[]; onOpen: (n: Notification) => void }) {
  if (items.length === 0) return null
  return (
    <section className="overflow-hidden max-md:-mx-4 sm:max-md:-mx-6 md:rounded-2xl md:border md:border-border-subtle md:bg-card">
      <h2 className="px-5 py-4 text-xs font-bold uppercase tracking-wide text-text-secondary">{label}</h2>
      <div className="border-t border-border-subtle">
        {items.map((n) => <NotificationRow key={n.id} item={n} onPress={() => onOpen(n)} />)}
      </div>
    </section>
  )
}

export function PublicNotificationsPage(): ReactNode {
  const navigate = useNavigate()
  const { t } = useTranslation()

  const [notifications, setNotifications] = useState<Notification[]>([])
  const [unread, setUnread] = useState(0)
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [tab, setTab] = useState<'all' | 'unread'>('all')

  const fetchPage = useCallback(async (p: number, append: boolean) => {
    try {
      const res = await notificationApi.getNotifications({ page: p, limit: PAGE_SIZE })
      setNotifications((prev) => (append ? [...prev, ...res.notifications] : res.notifications))
      setUnread(res.unread)
      setTotal(res.total)
      setPage(p)
    } catch (e) {
      toast.error(getErrorMessage(e, t('notifications.loadError')))
    } finally {
      setLoading(false)
      setLoadingMore(false)
    }
  }, [t])

  useEffect(() => { fetchPage(1, false) }, [fetchPage])

  async function handleMarkAllRead() {
    try {
      await notificationApi.markAllRead()
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })))
      setUnread(0)
    } catch (e) {
      toast.error(getErrorMessage(e, t('notifications.markAllReadError')))
    }
  }

  async function handleOpen(item: Notification) {
    if (!item.isRead) {
      setNotifications((prev) => prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)))
      setUnread((u) => Math.max(0, u - 1))
      notificationApi.markRead(item.id).catch(() => undefined)
    }
    const target = targetFor(item)
    if (target) navigate(target)
  }

  const shown = useMemo(() => (tab === 'unread' ? notifications.filter((n) => !n.isRead) : notifications), [notifications, tab])
  const today = shown.filter((n) => isToday(n.createdAt))
  const earlier = shown.filter((n) => !isToday(n.createdAt))
  const hasMore = notifications.length < total

  const tabCls = (active: boolean) => cn(
    'inline-flex h-10 items-center gap-2 rounded-full border px-4 text-sm font-bold transition-colors',
    active
      ? 'border-[#14201A] bg-[#14201A] text-white dark:border-foreground dark:bg-foreground dark:text-background'
      : 'border-border-subtle bg-card text-foreground hover:border-primary/40',
  )

  return (
    <div className="mx-auto max-w-4xl space-y-5 pb-4 lg:mx-0">
      {unread > 0 && (
        <MobileHeaderAction>
          <button type="button" onClick={handleMarkAllRead} className="text-sm font-bold text-primary">{t('notifications.markAllRead')}</button>
        </MobileHeaderAction>
      )}

      <div className="flex items-center justify-between gap-3 max-md:hidden">
        <div className="flex gap-2">
          <button type="button" className={tabCls(tab === 'all')} onClick={() => setTab('all')}>{t('pagesUi.all')}</button>
          <button type="button" className={tabCls(tab === 'unread')} onClick={() => setTab('unread')}>
            {t('pagesUi.unread')}
            {unread > 0 && <span className={cn('text-[13px] font-medium', tab === 'unread' ? 'text-white/80 dark:text-background/80' : 'text-text-secondary')}>{unread}</span>}
          </button>
        </div>
        <Button variant="outline" onClick={handleMarkAllRead} disabled={unread === 0} className="h-10 rounded-xl px-4 font-bold text-primary">
          {t('notifications.markAllRead')}
        </Button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-border-subtle bg-card py-16">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      ) : shown.length === 0 ? (
        <div className="flex flex-col items-center rounded-2xl border border-border-subtle bg-card px-6 py-16 text-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-surface-variant"><Bell className="h-8 w-8 text-text-tertiary" strokeWidth={1.75} /></span>
          <h2 className={cn('mt-4 text-lg font-bold text-foreground', FONT_HEADING)}>{t('notifications.emptyTitle')}</h2>
          <p className="mt-1 max-w-sm text-sm text-text-secondary">{t('notifications.emptySub')}</p>
        </div>
      ) : (
        <>
          <Group label={t('pagesUi.today')} items={today} onOpen={handleOpen} />
          <Group label={t('pagesUi.earlier')} items={earlier} onOpen={handleOpen} />
          {hasMore && tab === 'all' && (
            <div className="flex justify-center">
              <Button variant="outline" onClick={() => { setLoadingMore(true); fetchPage(page + 1, true) }} disabled={loadingMore} className="rounded-xl font-bold">
                {loadingMore && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {t('notifications.loadMore')}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  )
}

export default PublicNotificationsPage
