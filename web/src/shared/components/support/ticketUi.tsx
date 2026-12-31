import { cn } from '@/lib/utils'

export const STATUS_PILL: Record<string, string> = {
  open: 'bg-[#FFF1C9] text-[#6E4700] dark:bg-amber-950/40 dark:text-amber-300',
  in_progress: 'bg-[#FFF1C9] text-[#6E4700] dark:bg-amber-950/40 dark:text-amber-300',
  resolved: 'bg-[#DCEFE0] text-[#00552F] dark:bg-emerald-950/40 dark:text-emerald-300',
  closed: 'bg-[#EFEDE4] text-[#3F4943] dark:bg-surface-variant dark:text-text-secondary',
}

export function ticketNo(id: string): string {
  return `#T-${id.replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase()}`
}

export function StatusPill({ status, label }: { status: string; label: string }) {
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold', STATUS_PILL[status] ?? STATUS_PILL.closed)}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
      {label}
    </span>
  )
}
