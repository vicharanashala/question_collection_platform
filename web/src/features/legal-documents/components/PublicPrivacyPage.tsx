import { useNavigate } from 'react-router-dom'
import { Card, CardContent } from '@/components/atoms/card'
import { Button } from '@/components/atoms/button'
import { ArrowLeft, ShieldCheck, Lock } from 'lucide-react'
import { useLegalDocument } from '@/hooks/api/legal-documents/useLegalDocuments'
import { LegalRichBody } from '@/features/legal-documents/components/LegalDocumentReader'
import { useTranslation } from 'react-i18next'

export function PublicPrivacyPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { sections, title: docTitle, version, effectiveDateLabel } = useLegalDocument('privacy')

  const subtitle = effectiveDateLabel
    ? `${sections.length} clauses · Effective ${effectiveDateLabel}`
    : t('publicPrivacyPage.lastUpdatedJune2026', { length: sections.length })

  const scrollToClause = (id: string) => {
    document.getElementById(`privacy-clause-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5 pb-8">
      <Button variant="outline" size="sm" onClick={() => navigate('/home/profile')} className="rounded-full max-md:hidden">
        <ArrowLeft className="h-4 w-4" />
        {t('faq.backToProfile')}
      </Button>

      {/* Info banner */}
      <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200/80 bg-emerald-50 px-4 py-3 dark:border-emerald-900/60 dark:bg-emerald-950/30">
        <Lock className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
        <p className="text-xs sm:text-sm font-medium text-emerald-800 dark:text-emerald-300">
          {t('publicPrivacyPage.yourDataIsStored')}
        </p>
      </div>

      {/* Formal Document Sheet */}
      <Card className="overflow-hidden border-border-subtle">
        <div className="border-b border-border-subtle bg-surface-variant/25 px-5 py-6 sm:px-9 sm:py-8">
          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
              <ShieldCheck className="h-7 w-7" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                ANNAM.AI Foundation · AnnaDatha Platform
              </p>
              <div className="mt-0.5 flex flex-wrap items-center gap-2.5">
                <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-foreground">
                  {docTitle || t('profile.privacyPolicy')}
                </h1>
                {version && (
                  <span className="rounded bg-emerald-100 px-2 py-0.5 font-mono text-xs font-semibold text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300">
                    v{version}
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs sm:text-sm text-text-secondary">{subtitle}</p>
            </div>
          </div>

          {/* Quick-jump Table of Contents */}
          {sections.length > 1 && (
            <div className="mt-5 border-t border-border-subtle pt-4">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-text-tertiary">
                Contents
              </p>
              <div className="flex flex-wrap gap-1.5">
                {sections.map(({ id, title }, idx) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => scrollToClause(id)}
                    className="rounded-md border border-border-subtle bg-surface px-2.5 py-1 text-xs text-text-secondary transition-colors hover:border-emerald-300 hover:bg-emerald-50/70 hover:text-emerald-800 dark:hover:border-emerald-800 dark:hover:bg-emerald-950/40 dark:hover:text-emerald-300"
                  >
                    <span className="mr-1 font-mono text-[11px] text-text-tertiary">
                      {idx + 1}.
                    </span>
                    {title}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Full Clauses */}
        <CardContent className="divide-y divide-border-subtle px-5 py-2 sm:px-9 sm:py-4">
          {sections.map(({ id, title, body }, idx) => (
            <section
              key={id}
              id={`privacy-clause-${id}`}
              className="scroll-mt-6 py-6"
            >
              <div className="mb-3 flex items-baseline gap-3">
                <span className="inline-flex h-6 min-w-[2rem] shrink-0 items-center justify-center rounded-md bg-emerald-50 px-1.5 font-mono text-xs font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                  {String(idx + 1).padStart(2, '0')}
                </span>
                <h2 className="text-[15px] sm:text-base font-bold tracking-tight text-foreground">
                  {title}
                </h2>
              </div>
              <div className="pl-0 sm:pl-11">
                <LegalRichBody body={body} />
              </div>
            </section>
          ))}
        </CardContent>
      </Card>

      <p className="pt-1 text-center text-xs text-text-tertiary">
        {t('questionDetailModal.annadathaToStrengthenIndian')}
      </p>
    </div>
  )
}

export default PublicPrivacyPage
