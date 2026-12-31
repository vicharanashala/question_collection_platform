import { FileText, ShieldCheck } from 'lucide-react'
import { useLegalDocument } from '@/hooks/api/legal-documents/useLegalDocuments'
import { LegalDocumentReader } from '@/features/legal-documents/components/LegalDocumentReader'
import { useTranslation } from 'react-i18next'

interface LegalDocumentContentProps {
  type: 'terms' | 'privacy'
  showHeader?: boolean
}

export function LegalDocumentContent({ type, showHeader = true }: LegalDocumentContentProps) {
  const { t } = useTranslation()
  const { sections, title, version, effectiveDateLabel } = useLegalDocument(type)
  const Icon = type === 'terms' ? FileText : ShieldCheck

  const subtitle = effectiveDateLabel
    ? `${sections.length} clauses · Effective ${effectiveDateLabel}`
    : t('legalDocumentContent.sectionsJune2026', { length: sections.length })

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {showHeader && (
        <div className="shrink-0 border-b border-border-subtle px-6 py-4 pr-12">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 dark:bg-emerald-900/40">
              <Icon className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <p className="font-semibold text-foreground">{title}</p>
                {version && (
                  <span className="rounded bg-emerald-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300">
                    v{version}
                  </span>
                )}
              </div>
              <p className="text-[11px] sm:text-xs text-muted-foreground">{subtitle}</p>
            </div>
          </div>
        </div>
      )}

      <LegalDocumentReader
        type={type}
        title={title}
        version={version}
        effectiveDateLabel={effectiveDateLabel}
        sections={sections}
        showToc
        showMasthead={!showHeader}
      />
    </div>
  )
}
