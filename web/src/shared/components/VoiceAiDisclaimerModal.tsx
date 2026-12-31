import { useState } from 'react'
import { Check, Info, Mic, ShieldCheck } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/atoms/dialog'
import { Button } from '@/components/atoms/button'
import { cn } from '@/lib/utils'

interface VoiceAiDisclaimerModalProps {
  open: boolean
  onCancel: () => void
  onAccept: (dontShowAgain: boolean) => void
}

/**
 * Disclaimer modal shown when a user taps the microphone button to record audio,
 * informing them that the recorded voice clip will be used for transcription and
 * AI speech/agricultural model training before recording begins.
 */
export function VoiceAiDisclaimerModal({
  open,
  onCancel,
  onAccept,
}: VoiceAiDisclaimerModalProps) {
  const [dontShowAgain, setDontShowAgain] = useState(false)

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onCancel()
      }}
    >
      <DialogContent className="w-[calc(100vw-24px)] sm:max-w-lg lg:max-w-lg overflow-hidden p-0 gap-0">
        <DialogHeader className="border-b border-border-subtle px-5 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
              <Mic className="h-5 w-5" />
            </div>
            <div className="min-w-0 text-left">
              <DialogTitle className="text-base font-bold text-foreground">
                Voice Recording &amp; AI Training Notice
              </DialogTitle>
              <DialogDescription className="text-xs text-text-secondary">
                Please review before starting your audio recording.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4 px-5 py-5 sm:px-6">
          <p className="text-xs sm:text-sm leading-relaxed text-text-secondary">
            By continuing, you acknowledge and agree that your recorded voice
            audio will be converted to text and{' '}
            <strong className="font-semibold text-foreground">
              used by ANNAM.AI Foundation for AI speech and agricultural model
              training and improvement
            </strong>{' '}
            in accordance with AnnaDatha&apos;s Privacy Policy.
          </p>

          <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-3.5 dark:border-emerald-900/60 dark:bg-emerald-950/30">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              <div className="space-y-1 text-xs leading-relaxed text-emerald-900 dark:text-emerald-200">
                <p className="font-semibold">Your Privacy Matters</p>
                <p>
                  Please avoid speaking sensitive personal details (such as bank
                  account numbers, OTPs, or ID numbers) in your audio recording.
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-start gap-2 text-[11px] sm:text-xs text-text-tertiary">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <p>
              Prefer not to record audio? You can cancel and type your question
              directly instead.
            </p>
          </div>

          <button
            type="button"
            role="checkbox"
            aria-checked={dontShowAgain}
            onClick={() => setDontShowAgain((prev) => !prev)}
            className="group flex items-center gap-2.5 pt-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <span
              aria-hidden="true"
              className={cn(
                'flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors',
                dontShowAgain
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-input bg-background group-hover:border-primary/60',
              )}
            >
              {dontShowAgain && <Check className="h-3 w-3" strokeWidth={3} />}
            </span>
            <span className="text-xs text-text-secondary">
              Don&apos;t show this notice again on this device
            </span>
          </button>
        </div>

        <DialogFooter className="border-t border-border-subtle bg-surface-variant/25 px-5 py-3.5 sm:px-6 gap-2">
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            type="button"
            onClick={() => onAccept(dontShowAgain)}
            className="gap-1.5 bg-emerald-600 text-white hover:bg-emerald-700"
          >
            <Mic className="h-4 w-4" />
            Agree &amp; Start Recording
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
