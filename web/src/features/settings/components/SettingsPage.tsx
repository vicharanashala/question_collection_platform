import { useState, useEffect } from 'react'
import {
  adminApi,
  dataRetentionApi,
  getErrorMessage,
  type RetentionSummaryResponse,
  type RetentionPurgeResponse,
} from '@/services/api'
import { useAuth } from '@/stores/AuthContext'
import { Card, CardContent } from '@/components/atoms/card'
import { SettingsSkeleton } from '@/components/skeletons/skeleton'
import { Button } from '@/components/atoms/button'
import { Badge } from '@/components/atoms/badge'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/atoms/dialog'
import { Input } from '@/components/atoms/input'
import { Label } from '@/components/atoms/label'
import { Switch } from '@/components/atoms/switch'
import { formatDateTime } from '@/lib/utils'
import { toast } from 'sonner'
import {
  Settings2,
  RefreshCw,
  Lock,
  ShieldCheck,
  Clock,
  Eye,
  Play,
  Loader2,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react'
import type { ConfigItem } from '@/types'
import { useTranslation } from 'react-i18next'

const CONFIG_META: Record<string, { label: string; suffix: string; description?: string }> = {
  max_users_per_state:            { label: 'Max Users per State',       suffix: '' },
  min_withdrawal_amount:          { label: 'Min Withdrawal Amount',     suffix: ' \u20b9' },
  question_edit_window_seconds:   { label: 'Edit Window',                suffix: 's' },
  daily_question_limit:           { label: 'Daily Question Limit',       suffix: '/day' },
  max_question_chars:             { label: 'Max Question Characters',   suffix: '' },
  // The backend description still reads "(0 = off, 1 = on)", which no longer
  // applies now that this is rendered as a switch \u2014 override it here.
  payment_withdrawal_enabled: {
    label: 'Payment Withdrawals',
    suffix: '',
    description: 'Enable wallet withdrawals',
  },
  payment_verification_enabled: {
    label: 'Payment Method Verification',
    suffix: '',
    description: 'Enable adding and verifying payment methods (UPI/bank account)',
  },
}

const HIDDEN_CONFIG_KEYS = new Set([
  'video_max_duration_seconds',
  'video_max_size_mb',
  'ai_confidence_threshold',
  'question_edit_window_seconds',
  'max_audio_size_mb',
  'duplicate_similarity_threshold',
  'max_image_size_mb',
])

// Config keys that are conceptually on/off flags (stored as 0/1) — rendered
// as a switch instead of a numeric value + Edit dialog.
const BOOLEAN_CONFIG_KEYS = new Set([
  'payment_withdrawal_enabled',
  'payment_verification_enabled',
])

export function SettingsPage() {
  const { t } = useTranslation()
  const { user: currentUser } = useAuth()
  const isSuperAdmin = currentUser?.role === 'super_admin'

  const [configs, setConfigs] = useState<ConfigItem[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [editKey, setEditKey] = useState<string | null>(null)
  const [editValue, setEditValue] = useState('')
  const [saving, setSaving] = useState(false)
  const [togglingKey, setTogglingKey] = useState<string | null>(null)

  // Data Retention & DPDP Purge state (Super Admin only)
  const [retentionSummary, setRetentionSummary] = useState<RetentionSummaryResponse | null>(null)
  const [retentionLoading, setRetentionLoading] = useState(false)
  const [purgeRunning, setPurgeRunning] = useState<'dry' | 'live' | null>(null)
  const [purgeConfirmOpen, setPurgeConfirmOpen] = useState(false)
  const [lastPurgeResult, setLastPurgeResult] = useState<RetentionPurgeResponse | null>(null)

  async function loadConfigs() {
    try {
      const res = await adminApi.getConfig()
      setConfigs(res.items ?? [])
    } catch (e) {
      toast.error(getErrorMessage(e, 'Failed to load configuration'))
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  async function loadRetentionSummary() {
    if (!isSuperAdmin) return
    setRetentionLoading(true)
    try {
      const res = await dataRetentionApi.getSummary()
      setRetentionSummary(res)
    } catch (e) {
      toast.error(getErrorMessage(e, 'Failed to load data retention summary'))
    } finally {
      setRetentionLoading(false)
    }
  }

  useEffect(() => {
    void loadConfigs()
  }, [])

  useEffect(() => {
    if (isSuperAdmin) {
      void loadRetentionSummary()
    }
  }, [isSuperAdmin])

  async function onRefresh() {
    setRefreshing(true)
    await Promise.all([loadConfigs(), isSuperAdmin ? loadRetentionSummary() : Promise.resolve()])
  }

  async function handleRunPurge(dryRun: boolean) {
    setPurgeRunning(dryRun ? 'dry' : 'live')
    try {
      const result = await dataRetentionApi.runPurge(dryRun)
      setLastPurgeResult(result)
      if (dryRun) {
        toast.info('Dry-run preview completed (no records modified)')
      } else {
        toast.success('180-day retention purge completed')
        setPurgeConfirmOpen(false)
        await loadRetentionSummary()
      }
    } catch (e) {
      toast.error(getErrorMessage(e, dryRun ? 'Dry-run preview failed' : 'Retention purge failed'))
    } finally {
      setPurgeRunning(null)
    }
  }

  function openEdit(cfg: ConfigItem) {
    setEditKey(cfg.key)
    setEditValue(String(cfg.value))
  }

  async function handleSave() {
    if (!editKey) return
    const val = parseFloat(editValue)
    if (isNaN(val) || val < 0) {
      toast.error(t('settingsPage.invalidValueEnterNon'))
      return
    }
    setSaving(true)
    try {
      await adminApi.updateConfig({ key: editKey, value: val })
      setConfigs((prev) =>
        prev.map((c) => (c.key === editKey ? { ...c, value: val } : c)),
      )
      toast.success(t('settingsPage.configurationUpdated'))
      setEditKey(null)
    } catch (e) {
      toast.error(getErrorMessage(e, 'Update failed'))
    } finally {
      setSaving(false)
    }
  }

  async function toggleBoolean(cfg: ConfigItem, checked: boolean) {
    const val = checked ? 1 : 0
    setTogglingKey(cfg.key)
    try {
      await adminApi.updateConfig({ key: cfg.key, value: val })
      setConfigs((prev) =>
        prev.map((c) => (c.key === cfg.key ? { ...c, value: val } : c)),
      )
      toast.success(t('settingsPage.configurationUpdated'))
    } catch (e) {
      toast.error(getErrorMessage(e, 'Update failed'))
    } finally {
      setTogglingKey(null)
    }
  }

  if (loading) {
    return <SettingsSkeleton />
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-text flex items-center gap-2">
            <Settings2 className="h-6 w-6" />
            {t('settingsPage.systemSettings')}
          </h2>
          <p className="text-xs sm:text-xs sm:text-sm text-text-tertiary mt-1">{t('settingsPage.platformConfigurationValuesChanges')}</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={onRefresh}
          disabled={refreshing}
        >
          <RefreshCw className={`h-4 w-4 mr-1.5 ${refreshing ? 'animate-spin' : ''}`} />
          {t('common.refresh')}
        </Button>
      </div>

      {!isSuperAdmin && (
        <div className="flex items-center gap-2 rounded-lg border border-warning/30 bg-warning/10 px-4 py-3 text-xs sm:text-xs sm:text-sm text-warning">
          <Lock className="h-4 w-4 shrink-0" />
          Only <strong>{t('settingsPage.superAdmin')}</strong> can modify these settings.
        </div>
      )}

      {/* Config cards */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {configs
          .filter((cfg) => !HIDDEN_CONFIG_KEYS.has(cfg.key))
          .map((cfg) => {
            const meta = CONFIG_META[cfg.key]
            const isBoolean = BOOLEAN_CONFIG_KEYS.has(cfg.key)
            return (
              <Card key={cfg.key} className="shadow-xs">
                <CardContent className="p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <p className="text-xs sm:text-xs sm:text-sm text-text-secondary truncate">
                        {meta?.label ?? cfg.key}
                      </p>
                      {!isBoolean && (
                        <p className="mt-1 text-xl sm:text-2xl font-extrabold text-text tabular-nums">
                          {meta?.suffix === ' ₹' ? '₹' : ''}
                          {cfg.value}
                          {(meta?.suffix && meta?.suffix !== ' ₹') ? meta.suffix : ''}
                        </p>
                      )}
                      {(meta?.description || cfg.description) && (
                        <p className="mt-1 text-[11px] sm:text-[11px] sm:text-xs text-text-tertiary">
                          {(meta?.description ?? cfg.description)?.replace('(0 = off, 1 = on)', '').trim()}
                        </p>
                      )}
                    </div>
                    {isBoolean ? (
                      <Switch
                        checked={!!cfg.value}
                        onCheckedChange={(checked) => toggleBoolean(cfg, checked)}
                        disabled={!isSuperAdmin || togglingKey === cfg.key}
                        className="shrink-0 mt-1"
                      />
                    ) : (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => openEdit(cfg)}
                        disabled={!isSuperAdmin}
                        className="shrink-0 text-text-tertiary hover:text-text"
                      >{t('common.edit')}</Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            )
          })}
      </div>

      {configs.length === 0 && !loading && (
        <p className="text-center text-xs sm:text-xs sm:text-sm text-text-secondary py-12">{t('settingsPage.noConfigurationItemsFound')}</p>
      )}

      {/* Data Retention & DPDP Purge (Super Admin only) */}
      {isSuperAdmin && (
        <Card className="shadow-xs border-border-default">
          <CardContent className="p-5 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                  <h3 className="text-base sm:text-lg font-bold text-text">
                    Data Retention &amp; DPDP Purge
                  </h3>
                </div>
                <p className="text-xs sm:text-sm text-text-tertiary">
                  Automated 180-day lifecycle under the DPDP Act 2023, IT Rules 2021, and CERT-In directions. Runs daily at 02:00 AM IST.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleRunPurge(true)}
                  disabled={purgeRunning !== null || retentionLoading}
                  className="gap-1.5"
                >
                  {purgeRunning === 'dry' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                  Preview Purge (Dry Run)
                </Button>
                <Button
                  size="sm"
                  onClick={() => setPurgeConfirmOpen(true)}
                  disabled={purgeRunning !== null || retentionLoading}
                  className="gap-1.5 bg-red-600 hover:bg-red-700 text-white"
                >
                  {purgeRunning === 'live' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Play className="h-4 w-4" />
                  )}
                  Run 180-Day Purge Now
                </Button>
              </div>
            </div>

            {retentionLoading && !retentionSummary ? (
              <div className="flex items-center gap-2 text-xs text-text-secondary py-4">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading retention metrics...
              </div>
            ) : retentionSummary ? (
              <>
                {/* Policy badges */}
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Badge variant="secondary">
                    IT Rules Hold: {retentionSummary.retentionDays} days
                  </Badge>
                  <Badge variant="secondary">
                    CERT-In Audit Logs: {retentionSummary.auditLogRetentionDays} days
                  </Badge>
                  <Badge variant="outline">
                    Voice Audio on Erasure:{' '}
                    {retentionSummary.deleteAudioOnErasure
                      ? 'Deleted from Storage'
                      : 'Retained De-linked for AI Training'}
                  </Badge>
                  <span className="inline-flex items-center gap-1.5 text-text-tertiary ml-auto">
                    <Clock className="h-3.5 w-3.5" />
                    Next scheduled run:{' '}
                    <strong className="text-text-secondary font-medium">
                      {retentionSummary.nextScheduledRunAt
                        ? formatDateTime(retentionSummary.nextScheduledRunAt)
                        : 'Manual / External Cron'}
                    </strong>
                  </span>
                </div>

                {/* Metrics grid */}
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  <div className="rounded-lg border border-border-default bg-surface-alt/40 p-3.5">
                    <p className="text-[11px] font-medium text-text-tertiary uppercase tracking-wide">
                      Active 180d Legal Holds
                    </p>
                    <p className="mt-1 text-2xl font-extrabold text-text tabular-nums">
                      {retentionSummary.activeLegalHolds}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border-default bg-surface-alt/40 p-3.5">
                    <p className="text-[11px] font-medium text-text-tertiary uppercase tracking-wide">
                      Total Anonymised Users
                    </p>
                    <p className="mt-1 text-2xl font-extrabold text-text tabular-nums">
                      {retentionSummary.anonymizedUsersTotal}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border-default bg-surface-alt/40 p-3.5">
                    <p className="text-[11px] font-medium text-text-tertiary uppercase tracking-wide">
                      Legacy Soft-Deleted Due
                    </p>
                    <p className="mt-1 text-2xl font-extrabold text-text tabular-nums">
                      {retentionSummary.pendingLegacyPurgeCount}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border-default bg-surface-alt/40 p-3.5">
                    <p className="text-[11px] font-medium text-text-tertiary uppercase tracking-wide">
                      Audit Logs Due (&gt;{retentionSummary.auditLogRetentionDays}d)
                    </p>
                    <p className="mt-1 text-2xl font-extrabold text-text tabular-nums">
                      {retentionSummary.auditLogsEligibleForPurge}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border-default bg-surface-alt/40 p-3.5">
                    <p className="text-[11px] font-medium text-text-tertiary uppercase tracking-wide">
                      Expired Consent Logs Due
                    </p>
                    <p className="mt-1 text-2xl font-extrabold text-text tabular-nums">
                      {retentionSummary.consentLogsEligibleForPurge}
                    </p>
                  </div>
                </div>
              </>
            ) : null}

            {/* Last dry-run or live purge report */}
            {lastPurgeResult && (
              <div
                className={`rounded-lg border p-4 text-xs space-y-2 ${
                  lastPurgeResult.dryRun
                    ? 'border-amber-300/60 bg-amber-50/60 dark:border-amber-800/60 dark:bg-amber-950/20'
                    : 'border-emerald-300/60 bg-emerald-50/60 dark:border-emerald-800/60 dark:bg-emerald-950/20'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-semibold text-text">
                    {lastPurgeResult.dryRun ? (
                      <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    )}
                    {lastPurgeResult.dryRun
                      ? 'Dry-Run Preview (No Changes Applied)'
                      : 'Retention Purge Completed'}
                  </div>
                  <span className="text-text-tertiary">
                    {formatDateTime(lastPurgeResult.executedAt)} &middot; {lastPurgeResult.durationMs}ms
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 pt-1 text-text-secondary">
                  <div>Legacy users: <strong className="text-text">{lastPurgeResult.usersAnonymized}</strong></div>
                  <div>Empty wallets: <strong className="text-text">{lastPurgeResult.emptyWalletsPurged}</strong></div>
                  <div>Consent logs purged: <strong className="text-text">{lastPurgeResult.consentLogsPurged}</strong></div>
                  <div>Audit logs purged: <strong className="text-text">{lastPurgeResult.auditLogsPurged}</strong></div>
                  <div>Old reports purged: <strong className="text-text">{lastPurgeResult.reportsPurged}</strong></div>
                  <div>Expired holds purged: <strong className="text-text">{lastPurgeResult.expiredHoldsPurged}</strong></div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Confirm live retention purge dialog */}
      <Dialog open={purgeConfirmOpen} onOpenChange={setPurgeConfirmOpen}>
        <DialogContent className="p-4">
          <DialogHeader>
            <DialogTitle>Run 180-Day Data Retention Purge?</DialogTitle>
            <DialogDescription asChild>
              <div className="space-y-2 text-sm text-text-secondary">
                <p>
                  This will immediately execute the scheduled DPDP / IT Rules / CERT-In 180-day purge job:
                </p>
                <ul className="list-disc pl-5 space-y-1 text-xs">
                  <li>Anonymise any legacy soft-deleted users older than {retentionSummary?.retentionDays ?? 180} days (preserving non-personal agricultural knowledge).</li>
                  <li>Remove zero-balance, zero-transaction wallets belonging to anonymised users.</li>
                  <li>Purge expired consent logs of deleted users (180 days post-deletion; active users&apos; consent logs remain preserved).</li>
                  <li>Purge audit logs and soft-deleted support reports older than {retentionSummary?.auditLogRetentionDays ?? 180} days, plus expired legal holds.</li>
                </ul>
              </div>
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-3 gap-2">
            <Button
              variant="outline"
              onClick={() => setPurgeConfirmOpen(false)}
              disabled={purgeRunning === 'live'}
            >
              {t('common.cancel')}
            </Button>
            <Button
              className="bg-red-600 hover:bg-red-700 text-white"
              onClick={() => handleRunPurge(false)}
              disabled={purgeRunning === 'live'}
            >
              {purgeRunning === 'live' ? 'Running Purge...' : 'Confirm & Run Purge'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit dialog */}
      <Dialog open={!!editKey} onOpenChange={(o) => !o && setEditKey(null)}>
        <DialogContent className='p-4'>
          <DialogHeader>
            <DialogTitle>
              Edit {editKey ? (CONFIG_META[editKey]?.label ?? editKey) : ''}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="cfg-value">{t('settingsPage.newValue')}</Label>
            <Input
              id="cfg-value"
              type="number"
              min={0}
              step="any"
              value={editValue}
              onChange={(e) => setEditValue(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSave()}
            />
          </div>
          <DialogFooter className='mt-4 gap-1'>
            <Button variant="outline" onClick={() => setEditKey(null)}>{t('common.cancel')}</Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving ? t('profilePage.saving') : t('editProfile.saveChanges')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}