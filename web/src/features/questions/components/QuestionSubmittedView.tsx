import { useTranslation } from 'react-i18next'
import { Check, Mic, Sparkles, X } from 'lucide-react'
import { Button } from '@/components/atoms/button'
import { cn } from '@/lib/utils'

const FONT_HEADING = "font-['Plus_Jakarta_Sans',system-ui,sans-serif]"

interface QuestionSubmittedViewProps {
  questionText: string
  /** Crop, domains and season shown as chips under the question. */
  tags: string[]
  onAskAnother: () => void
  onViewSubmissions: () => void
  onClose: () => void
}

/** Full-page confirmation shown after a question is accepted for review (Figma "Question submitted"). */
export function QuestionSubmittedView({ questionText, tags, onAskAnother, onViewSubmissions, onClose }: QuestionSubmittedViewProps) {
  const { t } = useTranslation()

  return (
    <div className="mx-auto flex max-w-[600px] flex-col md:rounded-[28px] md:border md:border-border-subtle md:bg-card md:p-10">
      <button
        type="button"
        onClick={onClose}
        aria-label={t('common.close')}
        className="-mr-1 self-end rounded-full p-2 text-foreground hover:bg-surface-variant md:hidden"
      >
        <X className="h-5 w-5" />
      </button>

      <div className="flex flex-col items-center text-center">
        <span className="flex h-24 w-24 items-center justify-center rounded-full bg-primary/10 md:h-24 md:w-24">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <Check className="h-8 w-8" strokeWidth={3} />
          </span>
        </span>
        <h2 className={cn('mt-6 text-[28px] font-bold leading-tight text-foreground md:text-[32px]', FONT_HEADING)}>
          {t('ask.submittedTitle')}
        </h2>
        <p className="mt-2 max-w-sm text-base text-text-secondary md:max-w-none">{t('ask.submittedBody')}</p>
      </div>

      <div className="mt-6 rounded-2xl border border-border-subtle bg-card p-4">
        <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed text-foreground">{questionText}</p>
        {tags.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {tags.map((tag) => (
              <span key={tag} className="rounded-md bg-[#EFEDE4] px-2.5 py-1 text-xs text-[#3F4943] dark:bg-surface-variant dark:text-text-secondary">
                {tag}
              </span>
            ))}
          </div>
        )}
        <div className="mt-3 flex items-center gap-2 border-t border-border-subtle pt-3 text-[13px] font-bold text-primary">
          <Sparkles className="h-4 w-4" />
          {t('ask.aiPassed')}
        </div>
      </div>

      <div className="mt-8 flex flex-col gap-3 max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:bg-[#F6F5EF] max-md:p-4 max-md:dark:bg-background md:mt-6 md:flex-row-reverse md:justify-center">
        <Button onClick={onAskAnother} className="h-12 gap-2 rounded-xl px-6 text-[15px] font-bold">
          <Mic className="h-4 w-4" />
          {t('ask.askAnother')}
        </Button>
        <Button variant="outline" onClick={onViewSubmissions} className="h-12 rounded-xl bg-card px-6 text-[15px] font-bold">
          {t('ask.viewSubmissions')}
        </Button>
      </div>
    </div>
  )
}
