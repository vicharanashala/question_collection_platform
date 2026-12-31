import { useState, useEffect, useMemo } from 'react'
import { distributor, getErrorMessage } from '@/services/api'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/atoms/dialog'
import { cn } from '@/lib/utils'
import { Loader2, Search, Check, Send } from 'lucide-react'
import { toast } from 'sonner'
import type { Question } from '@/types'

interface AssignStatesDialogProps {
  question?: Question
  questions?: Question[]
  onClose: () => void
  onDone: () => void
}

export function AssignStatesDialog({
  question,
  questions,
  onClose,
  onDone,
}: AssignStatesDialogProps) {
  const targets = useMemo(
    () => (questions && questions.length > 0 ? questions : question ? [question] : []),
    [question, questions],
  )
  const [selected, setSelected] = useState<string[]>([])
  const [indianStates, setIndianStates] = useState<string[]>([])
  const [query, setQuery] = useState('')
  const [notes, setNotes] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    distributor
      .listIndianStates()
      .then((r) => setIndianStates(r.states ?? []))
      .catch((e) => toast.error(getErrorMessage(e, 'Failed to load states.')))
  }, [])

  const filteredStates = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return indianStates
    return indianStates.filter((s) => s.toLowerCase().includes(q))
  }, [indianStates, query])

  const toggleState = (s: string) => {
    setSelected((prev) =>
      prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s],
    )
  }

  const selectAll = () => setSelected(indianStates)
  const clearAll = () => setSelected([])

  const submit = async (overrideStates?: string[]) => {
    if (targets.length === 0) return
    const targetStates = overrideStates ?? selected
    setSubmitting(true)
    try {
      for (const q of targets) {
        await distributor.assignStates(q.id, {
          states: targetStates,
          notes: notes.trim() || undefined,
        })
      }
      toast.success(
        targetStates.length === 0
          ? `Moved ${targets.length} question${targets.length === 1 ? '' : 's'} to final`
          : `Distributed ${targets.length} question${targets.length === 1 ? '' : 's'} to ${targetStates.length} state${targetStates.length === 1 ? '' : 's'}`,
      )
      onDone()
    } catch (e) {
      toast.error(getErrorMessage(e, 'Failed to assign states.'))
    } finally {
      setSubmitting(false)
    }
  }

  const primary = targets[0]

  return (
    <Dialog open onOpenChange={(o) => !o && !submitting && onClose()}>
      <DialogContent className="max-w-3xl gap-0 overflow-hidden rounded-[18px] border border-[#DCE4DD] bg-white p-0">
        <DialogHeader className="border-b border-[#E6EBE5] px-6 py-4">
          <DialogTitle className="font-heading text-[18px] font-bold text-[#14201A]">
            Assign states to question
          </DialogTitle>
          <p className="mt-1 text-[13px] text-[#55605A]">
            {targets.length} approved question{targets.length === 1 ? '' : 's'} selected
          </p>
        </DialogHeader>

        <div className="space-y-4 px-6 py-5">
          {/* Preview card */}
          {primary && (
            <div className="rounded-[12px] border border-[#E6EBE5] bg-[#F8F7F2] px-4 py-3 text-[13.5px] text-[#14201A]">
              <p className="line-clamp-2 font-medium leading-snug">{primary.questionText}</p>
              {targets.length > 1 && (
                <p className="mt-1 text-[12px] font-semibold text-[#6B746E]">
                  and {targets.length - 1} more
                </p>
              )}
            </div>
          )}

          {/* Header row + Search + Select all / Clear */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <p className="text-[13.5px] font-semibold text-[#14201A]">
              Indian states ({selected.length} selected)
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6B746E]" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Find a state"
                  className="h-8 w-[180px] rounded-[9px] border border-[#DCE4DD] bg-white pl-8 pr-2.5 text-[12.5px] text-[#14201A] placeholder:text-[#8B958F] focus:border-[#00552F] focus:outline-none focus:ring-1 focus:ring-[#00552F]"
                />
              </div>
              <button
                type="button"
                onClick={selectAll}
                className="text-[12.5px] font-semibold text-[#00552F] hover:underline px-1.5"
              >
                Select all
              </button>
              <button
                type="button"
                onClick={clearAll}
                className="text-[12.5px] font-semibold text-[#55605A] hover:text-[#14201A] px-1.5"
              >
                Clear
              </button>
            </div>
          </div>

          {/* 3-column state checkbox grid */}
          <div className="grid max-h-[300px] grid-cols-1 gap-2 overflow-y-auto rounded-[12px] border border-[#E6EBE5] bg-[#FAFBF9] p-3 sm:grid-cols-2 md:grid-cols-3">
            {filteredStates.map((s) => {
              const isChecked = selected.includes(s)
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => toggleState(s)}
                  className={cn(
                    'flex items-center gap-2.5 rounded-[10px] border px-3 py-2 text-left text-[12.5px] font-medium transition-colors',
                    isChecked
                      ? 'border-[#00552F] bg-[#E8F4EC] text-[#00552F] font-semibold'
                      : 'border-[#DCE4DD] bg-white text-[#14201A] hover:bg-[#F1F5EE]',
                  )}
                >
                  <span
                    className={cn(
                      'flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border',
                      isChecked
                        ? 'border-[#00552F] bg-[#00552F] text-white'
                        : 'border-[#C4D6CA] bg-white',
                    )}
                  >
                    {isChecked && <Check className="h-3 w-3 stroke-[3]" />}
                  </span>
                  <span className="leading-snug">{s}</span>
                </button>
              )
            })}
            {filteredStates.length === 0 && (
              <p className="col-span-full py-6 text-center text-[13px] text-[#6B746E]">
                No states match &ldquo;{query}&rdquo;.
              </p>
            )}
          </div>

          {/* Notes */}
          <div>
            <label htmlFor="assign-notes" className="block text-[13px] font-semibold text-[#14201A]">
              Notes (optional)
            </label>
            <textarea
              id="assign-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional note about this distribution..."
              className="mt-1.5 w-full rounded-[10px] border border-[#DCE4DD] bg-white px-3.5 py-2.5 text-[13px] text-[#14201A] placeholder:text-[#8B958F] focus:border-[#00552F] focus:outline-none focus:ring-1 focus:ring-[#00552F]"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E6EBE5] bg-[#FAFBF9] px-6 py-4">
          <button
            type="button"
            disabled={submitting}
            onClick={() => submit([])}
            className="h-9 rounded-[10px] border border-[#DCE4DD] bg-white px-3.5 text-[13px] font-semibold text-[#3F4943] hover:bg-[#F1F5EE] disabled:opacity-50"
          >
            Move to final (no states)
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="h-9 rounded-[10px] border border-[#DCE4DD] bg-white px-4 text-[13px] font-semibold text-[#14201A] hover:bg-[#F1F5EE] disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={submitting || selected.length === 0}
              onClick={() => submit()}
              className="inline-flex h-9 items-center gap-2 rounded-[10px] bg-[#00552F] px-4 text-[13px] font-semibold text-white hover:bg-[#004425] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              Distribute to {selected.length} state{selected.length === 1 ? '' : 's'}
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
