import { useState, useEffect } from 'react'
import {
  adminApi,
  dataRetentionApi,
  getErrorMessage,
  type RetentionSummaryResponse,
} from '@/services/api'
import { useAuth } from '@/stores/AuthContext'
import { Switch } from '@/components/atoms/switch'
import { Button } from '@/components/atoms/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/atoms/dialog'
import { RefreshCw, ShieldCheck, Loader2, Eye, Play } from 'lucide-react'
import { toast } from 'sonner'
import type { ConfigItem } from '@/types'

const CONFIG_META: Record<
  string,
  { group: 'questions' | 'payouts' | 'switches'; label: string; unit: string; description?: string }
> = {
  daily_question_limit: {
    group: 'questions',
    label: 'Daily question limit',
    unit: 'per user per day',
  },
  max_question_chars: {
    group: 'questions',
    label: 'Maximum question length',
    unit: 'characters',
  },
  video_max_duration_seconds: {
    group: 'questions',
    label: 'Video recording limit',
    unit: 'seconds',
  },
  video_max_size_mb: {
    group: 'questions',
    label: 'Maximum video size',
    unit: 'MB',
  },
  max_users_per_state: {
    group: 'payouts',
    label: 'Max users per state',
    unit: 'users',
  },
  min_withdrawal_amount: {
    group: 'payouts',
    label: 'Minimum withdrawal',
    unit: '₹',
  },
  payment_withdrawal_enabled: {
    group: 'switches',
    label: 'Payments enabled',
    unit: '',
    description: 'Users can withdraw from their wallet',
  },
  payment_verification_enabled: {
    group: 'switches',
    label: 'Payment verification',
    unit: '',
    description: 'Users can add and verify UPI or bank accounts',
  },
}

const BOOLEAN_KEYS = new Set(['payment_withdrawal_enabled', 'payment_verification_enabled'])

export function SettingsPage() {
  const { user } = useAuth()
  const isSuperAdmin = user?.role === 'super_admin'

  const [configs, setConfigs] = useState<ConfigItem[]>([])
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [savingKey, setSavingKey] = useState<string | null>(null)
  const [editingKey, setEditingKey] = useState<string | null>(null)

  const [retention, setRetention] = useState<RetentionSummaryResponse | null>(null)
  const [purgeBusy, setPurgeBusy] = useState<'dry' | 'live' | null>(null)
  const [purgeConfirmOpen, setPurgeConfirmOpen] = useState(false)

  const loadAll = async () => {
    try {
      const res = await adminApi.getConfig()
      const items = res.items ?? []
      setConfigs(items)
      setDrafts(Object.fromEntries(items.map((c) => [c.key, String(c.value)])))
    } catch (e) {
      toast.error(getErrorMessage(e, 'Failed to load settings'))
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
    if (isSuperAdmin) {
      dataRetentionApi.getSummary().then(setRetention).catch(() => { /* ignore */ })
    }
  }

  useEffect(() => {
    void loadAll()
  }, [])

  const saveNumeric = async (cfg: ConfigItem) => {
    const val = Number(drafts[cfg.key])
    if (!Number.isFinite(val) || val < 0) {
      toast.error('Please enter a valid non-negative number')
      return
    }
    setSavingKey(cfg.key)
    try {
      await adminApi.updateConfig({ key: cfg.key, value: val })
      setConfigs((prev) => prev.map((c) => (c.key === cfg.key ? { ...c, value: val } : c)))
      setEditingKey(null)
      toast.success('Setting saved')
    } catch (e) {
      toast.error(getErrorMessage(e, 'Failed to save setting'))
    } finally {
      setSavingKey(null)
    }
  }

  const toggleFlag = async (cfg: ConfigItem, checked: boolean) => {
    const val = checked ? 1 : 0
    setSavingKey(cfg.key)
    try {
      await adminApi.updateConfig({ key: cfg.key, value: val })
      setConfigs((prev) => prev.map((c) => (c.key === cfg.key ? { ...c, value: val } : c)))
      toast.success('Setting updated')
    } catch (e) {
      toast.error(getErrorMessage(e, 'Failed to update setting'))
    } finally {
      setSavingKey(null)
    }
  }

  const runPurge = async (dryRun: boolean) => {
    setPurgeBusy(dryRun ? 'dry' : 'live')
    try {
      await dataRetentionApi.runPurge(dryRun)
      if (dryRun) {
        toast.info('Dry-run preview completed (no records modified)')
      } else {
        toast.success('180-day retention purge completed')
        setPurgeConfirmOpen(false)
        const updated = await dataRetentionApi.getSummary()
        setRetention(updated)
      }
    } catch (e) {
      toast.error(getErrorMessage(e, 'Retention purge failed'))
    } finally {
      setPurgeBusy(null)
    }
  }

  const questionConfigs = configs.filter((c) => !BOOLEAN_KEYS.has(c.key) && (CONFIG_META[c.key]?.group ?? 'questions') === 'questions')
  const payoutConfigs = configs.filter((c) => !BOOLEAN_KEYS.has(c.key) && CONFIG_META[c.key]?.group === 'payouts')
  const switchConfigs = configs.filter((c) => BOOLEAN_KEYS.has(c.key))

  const renderNumericGroup = (title: string, items: ConfigItem[]) => (
    <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
      <h3 className="font-heading text-[15px] font-bold text-[#14201A] mb-3">{title}</h3>
      {items.length === 0 ? (
        <p className="py-4 text-[13px] text-[#6B746E]">No settings in this group.</p>
      ) : (
        <div className="divide-y divide-[#EEF1EC]">
          {items.map((cfg) => {
            const meta = CONFIG_META[cfg.key]
            const isEditing = editingKey === cfg.key
            const busy = savingKey === cfg.key
            return (
              <div key={cfg.key} className="flex flex-wrap items-center justify-between gap-3 py-3.5 first:pt-1 last:pb-1">
                <div className="min-w-0">
                  <p className="text-[13.5px] font-semibold text-[#14201A]">
                    {meta?.label ?? cfg.key}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] uppercase tracking-wide text-[#6B746E]">
                    {cfg.key}
                  </p>
                </div>

                <div className="flex items-center gap-2.5">
                  {isEditing ? (
                    <>
                      <input
                        type="number"
                        value={drafts[cfg.key] ?? ''}
                        onChange={(e) => setDrafts((d) => ({ ...d, [cfg.key]: e.target.value }))}
                        className="h-9 w-24 rounded-[8px] border border-[#00552F] bg-white px-2.5 text-right text-[13.5px] font-semibold text-[#14201A] focus:outline-none focus:ring-1 focus:ring-[#00552F]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setEditingKey(null)
                          setDrafts((d) => ({ ...d, [cfg.key]: String(cfg.value) }))
                        }}
                        className="h-8 rounded-lg border border-[#DCE4DD] bg-white px-3 text-[12.5px] font-semibold text-[#3F4943] hover:bg-[#F1F5EE]"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => saveNumeric(cfg)}
                        className="h-8 rounded-lg bg-[#00552F] px-3 text-[12.5px] font-semibold text-white hover:bg-[#004425] disabled:opacity-50"
                      >
                        {busy ? 'Saving…' : 'Save'}
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="text-[15px] font-bold text-[#14201A] tabular-nums">
                        {meta?.unit === '₹' ? `₹${cfg.value}` : `${cfg.value}${meta?.unit ? ` ${meta.unit}` : ''}`}
                      </span>
                      {isSuperAdmin && (
                        <button
                          type="button"
                          onClick={() => setEditingKey(cfg.key)}
                          className="h-8 rounded-lg border border-[#DCE4DD] bg-white px-3 text-[12.5px] font-semibold text-[#14201A] hover:bg-[#F1F5EE]"
                        >
                          Edit
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )

  return (
    <div className="space-y-5">
      {/* Refresh bar */}
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => {
            setRefreshing(true)
            void loadAll()
          }}
          disabled={refreshing}
          className="inline-flex h-9 items-center gap-2 rounded-[10px] border border-[#DCE4DD] bg-white px-3.5 text-[13px] font-semibold text-[#14201A] hover:bg-[#F1F5EE] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="h-[340px] animate-pulse rounded-[14px] border border-[#DCE4DD] bg-white" />
          <div className="h-[240px] animate-pulse rounded-[14px] border border-[#DCE4DD] bg-white" />
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
          {/* Left: Numeric setting groups */}
          <div className="space-y-4">
            {renderNumericGroup('Questions', questionConfigs)}
            {renderNumericGroup('Payouts & limits', payoutConfigs)}

            {/* Data retention / DPDP Purge card */}
            {isSuperAdmin && (
              <div className="rounded-[14px] border border-[#DCE4DD] bg-white px-5 py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-heading flex items-center gap-2 text-[15px] font-bold text-[#14201A]">
                      <ShieldCheck className="h-4 w-4 text-[#00552F]" />
                      Data retention &amp; DPDP purge
                    </h3>
                    <p className="mt-1 text-[12.5px] text-[#6B746E]">
                      Automated 180-day lifecycle purge under DPDP Act 2023.
                      {retention ? ` Retention hold: ${retention.retentionDays} days.` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => runPurge(true)}
                      disabled={purgeBusy !== null}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#DCE4DD] bg-white px-3 text-[12.5px] font-semibold text-[#14201A] hover:bg-[#F1F5EE] disabled:opacity-50"
                    >
                      {purgeBusy === 'dry' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Eye className="h-3.5 w-3.5" />}
                      Dry run
                    </button>
                    <button
                      type="button"
                      onClick={() => setPurgeConfirmOpen(true)}
                      disabled={purgeBusy !== null}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#A3221B] px-3 text-[12.5px] font-semibold text-white hover:bg-[#8A1C16] disabled:opacity-50"
                    >
                      {purgeBusy === 'live' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                      Run purge
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Right: Feature switches */}
          <div className="space-y-4">
            <div className="rounded-[14px] border border-[#DCE4DD] bg-white p-5">
              <h3 className="font-heading text-[15px] font-bold text-[#14201A] mb-3.5">
                Feature switches
              </h3>
              <div className="divide-y divide-[#EEF1EC]">
                {switchConfigs.map((cfg) => {
                  const meta = CONFIG_META[cfg.key]
                  return (
                    <div key={cfg.key} className="flex items-start justify-between gap-3 py-3.5 first:pt-1 last:pb-1">
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-semibold text-[#14201A]">
                          {meta?.label ?? cfg.key}
                        </p>
                        <p className="mt-0.5 text-[12px] text-[#6B746E]">
                          {meta?.description ?? cfg.description}
                        </p>
                      </div>
                      <Switch
                        checked={!!cfg.value}
                        disabled={!isSuperAdmin || savingKey === cfg.key}
                        onCheckedChange={(c) => toggleFlag(cfg, c)}
                        className="mt-0.5 shrink-0"
                      />
                    </div>
                  )
                })}
              </div>
            </div>

            <div className="rounded-[12px] border border-[#E5EAE4] bg-[#F4F3EC] px-4 py-3 text-[12px] leading-relaxed text-[#55605A]">
              Changes apply immediately for all users and are recorded in the audit log with your name.
            </div>
          </div>
        </div>
      )}

      <Dialog open={purgeConfirmOpen} onOpenChange={setPurgeConfirmOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Run 180-day retention purge?</DialogTitle>
            <DialogDescription>
              This permanently purges eligible deleted accounts older than 180 days. Consider running a Dry run first.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPurgeConfirmOpen(false)}>Cancel</Button>
            <Button variant="destructive" onClick={() => runPurge(false)} disabled={purgeBusy === 'live'}>
              {purgeBusy === 'live' ? 'Running…' : 'Confirm purge'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
