/**
 * Public Help & FAQs page — laid out per Figma "Help and FAQs – Web 1":
 * dark "How can we help?" search banner, category tiles, an accordion of
 * frequently asked questions and a "Still need help?" card.
 */
import { markFeatureSeen } from '@/config/newFeatures'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ChevronDown, HelpCircle, LifeBuoy, RefreshCcw, Search, Sparkles, Trophy, Wallet, User, Ticket, type LucideIcon } from 'lucide-react'
import { faqApi } from '@/services/api'
import { Button } from '@/components/atoms/button'
import { cn } from '@/lib/utils'
import type { Faq } from '@/types'

const FONT_HEADING = "font-['Plus_Jakarta_Sans',system-ui,sans-serif]"

const TILES: { key: string; labelKey: string; icon: LucideIcon }[] = [
  { key: 'general', labelKey: 'faqCategory.general', icon: Sparkles },
  { key: 'question', labelKey: 'faqCategory.question', icon: Trophy },
  { key: 'payment', labelKey: 'faqCategory.payment', icon: Wallet },
  { key: 'account', labelKey: 'faqCategory.account', icon: User },
]

export function PublicFaqsPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()

  useEffect(() => { markFeatureSeen('faq') }, [])
  const [items, setItems] = useState<Faq[]>([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [activeCat, setActiveCat] = useState<string>('all')
  const [query, setQuery] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setFailed(false)
    faqApi
      .getVisible({})
      .then((data) => {
        if (cancelled) return
        setItems(data)
        setOpenId(data[0]?.id ?? null)
      })
      .catch(() => { if (!cancelled) setFailed(true) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [reloadKey])

  const counts = useMemo(() => {
    const m: Record<string, number> = {}
    for (const f of items) m[f.category] = (m[f.category] ?? 0) + 1
    return m
  }, [items])

  const visible = useMemo(() => {
    const term = query.trim().toLowerCase()
    return items.filter((f) => {
      if (activeCat !== 'all' && f.category !== activeCat) return false
      if (!term) return true
      return f.question.toLowerCase().includes(term) || f.answer.toLowerCase().includes(term)
    })
  }, [items, activeCat, query])

  const goSupport = () => navigate('/home/reports')

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-6">
      <div className="space-y-3 md:hidden">
        <label className="relative block">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('pagesUi.helpSearch')}
            aria-label={t('faq.searchPlaceholder')}
            className="h-13 min-h-[52px] w-full rounded-2xl border border-border bg-card pl-11 pr-4 text-base text-foreground outline-none placeholder:text-text-secondary focus:border-primary [&::-webkit-search-cancel-button]:hidden"
          />
        </label>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
          {[{ key: 'all', labelKey: 'pagesUi.all' }, ...TILES].map(({ key, labelKey }) => (
            <button
              key={key}
              type="button"
              aria-pressed={activeCat === key}
              onClick={() => setActiveCat(key)}
              className={cn(
                'h-10 shrink-0 rounded-full border px-4 text-sm font-bold',
                activeCat === key ? 'border-[#14201A] bg-[#14201A] text-white dark:border-foreground dark:bg-foreground dark:text-background' : 'border-border-subtle bg-card text-foreground',
              )}
            >
              {t(labelKey)}
            </button>
          ))}
        </div>
      </div>

      <section className="rounded-2xl bg-[#0B3B27] p-6 text-[#F1F5EE] max-md:hidden sm:p-8">
        <h2 className={cn('text-[28px] font-bold leading-tight', FONT_HEADING)}>{t('pagesUi.howCanWeHelp')}</h2>
        <label className="relative mt-4 block max-w-[656px]">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('pagesUi.helpSearch')}
            aria-label={t('faq.searchPlaceholder')}
            className="h-14 w-full rounded-xl border-0 bg-white pl-11 pr-4 text-[15px] text-[#14201A] outline-none placeholder:text-[#55605A] focus:ring-2 focus:ring-[#F2B544] [&::-webkit-search-cancel-button]:hidden"
          />
        </label>
      </section>

      <div className="hidden grid-cols-2 gap-4 md:grid lg:grid-cols-4">
        {TILES.map(({ key, labelKey, icon: Icon }) => {
          const active = activeCat === key
          return (
            <button
              key={key}
              type="button"
              onClick={() => setActiveCat(active ? 'all' : key)}
              aria-pressed={active}
              className={cn(
                'rounded-2xl border bg-card p-5 text-left transition-colors',
                active ? 'border-primary bg-[#E3EFE5]/60 dark:bg-primary/10' : 'border-border-subtle hover:border-primary/40',
              )}
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#E3EFE5] text-primary dark:bg-primary/20"><Icon className="h-5 w-5" /></span>
              <p className="mt-4 text-base font-bold text-foreground">{t(labelKey)}</p>
              <p className="mt-0.5 text-[13px] text-text-secondary">{t('pagesUi.articles', { count: counts[key] ?? 0 })}</p>
            </button>
          )
        })}
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.52fr)] lg:items-start">
        <section className="rounded-2xl border border-border-subtle bg-card px-4 py-1 md:p-6">
          <h2 className={cn('text-xl font-bold text-foreground max-md:hidden', FONT_HEADING)}>{t('pagesUi.faqTitle')}</h2>
          {loading ? (
            <div className="mt-4 space-y-3" aria-busy="true">
              {[...Array(5)].map((_, i) => <div key={i} className="h-10 animate-pulse rounded-lg bg-muted/40" />)}
            </div>
          ) : failed ? (
            <div className="flex flex-col items-center gap-3 py-10 text-center">
              <HelpCircle className="h-10 w-10 text-muted-foreground/40" />
              <p role="alert" className="text-sm font-medium text-text-secondary">{t('faq.loadError')}</p>
              <Button variant="outline" size="sm" onClick={() => setReloadKey((k) => k + 1)}>
                <RefreshCcw className="mr-2 h-4 w-4" />{t('faq.retry')}
              </Button>
            </div>
          ) : visible.length === 0 ? (
            <div className="flex flex-col items-center py-10 text-center">
              <HelpCircle className="mb-3 h-10 w-10 text-muted-foreground/40" />
              <p className="text-sm font-medium text-text-secondary">{query.trim() ? t('faq.noResultsTitle') : t('faq.emptyTitle')}</p>
            </div>
          ) : (
            <ul className="md:mt-2">
              {visible.map((f, i) => {
                const open = openId === f.id
                return (
                  <li key={f.id} className={cn(i > 0 && 'border-t border-border-subtle')}>
                    <h3>
                      <button
                        type="button"
                        aria-expanded={open}
                        onClick={() => setOpenId(open ? null : f.id)}
                        className="flex w-full items-center justify-between gap-4 py-4 text-left"
                      >
                        <span className="text-base font-bold text-foreground">{f.question}</span>
                        <ChevronDown className={cn('h-4 w-4 shrink-0 text-text-secondary transition-transform', open && 'rotate-180')} />
                      </button>
                    </h3>
                    {open && <p className="whitespace-pre-wrap break-words pb-4 text-[15px] leading-relaxed text-text-secondary">{f.answer}</p>}
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        <aside className="rounded-2xl bg-[#0B3B27] p-5 md:bg-[#FFF6DD] md:p-6 md:dark:bg-amber-950/30">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#F2B544] text-[#2B1D00] max-md:hidden"><Ticket className="h-5 w-5" /></span>
          <h2 className={cn('text-xl font-bold text-white md:mt-4 md:text-[#2B1D00] md:dark:text-amber-100', FONT_HEADING)}>{t('pagesUi.stillNeedHelp')}</h2>
          <p className="mt-2 text-sm text-[#C4D6CA] md:text-[#6E4700] md:dark:text-amber-200/80">{t('pagesUi.stillNeedHelpBody')}</p>
          <Button onClick={goSupport} className="mt-4 h-12 w-full rounded-xl text-[15px] font-bold max-md:bg-[#F2B544] max-md:text-[#2B1D00]">
            <LifeBuoy className="mr-2 h-4 w-4 max-md:hidden" />{t('pagesUi.raiseTicket')}
          </Button>
        </aside>
      </div>
    </div>
  )
}

export default PublicFaqsPage
