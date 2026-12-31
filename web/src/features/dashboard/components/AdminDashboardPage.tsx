import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { adminApi, analyticsApi, getErrorMessage } from '@/services/api'
import { useAuth } from '@/stores/AuthContext'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/atoms/card'
import { Button } from '@/components/atoms/button'
import { ChartCard } from '@/components/dashboard/ChartCard'
import { AreaChartComponent } from '@/components/dashboard/AreaChartComponent'
import { DonutChartComponent } from '@/components/dashboard/DonutChartComponent'
import { BarChartComponent } from '@/components/dashboard/BarChartComponent'
import { BulletChartComponent } from '@/components/dashboard/BulletChartComponent'
import { TreemapChartComponent } from '@/components/dashboard/TreemapChartComponent'
import { RankedBarList } from '@/components/dashboard/RankedBarList'
import { DashboardSkeleton } from '@/components/skeletons/skeleton'
import { cn, formatNumber, formatINR, formatDuration } from '@/lib/utils'
// import { isAdmin } from '@/config/roles'
import { format, parseISO } from 'date-fns'
import {
  Users, MessageSquare, CheckCircle, AlertTriangle, Ban,
  TrendingUp, TrendingDown, Minus, ArrowRight, Download,
  ShieldCheck, Clock, Activity, BarChart3, PieChart,
  IndianRupee, MapPin, Sparkles, DownloadCloud,
} from 'lucide-react'
import { toast } from 'sonner'
import type { AdminStats, TimeRange, AnalyticsDashboard, ExportParams } from '@/types'
import { useTranslation } from 'react-i18next'

// ─── StatCard with trend ───────────────────────────────────────────────────────

interface StatCardProps {
  label: string
  value: number | string
  change?: number
  sub?: string
  icon: React.ElementType
  variant?: 'primary' | 'success' | 'warning' | 'danger' | 'info'
}

function StatCard({ label, value, change, sub, icon: Icon, variant }: StatCardProps) {
  const isPositive = (change ?? 0) >= 0
  const isNeutral = change === undefined || change === 0
  const TrendIcon = isNeutral ? Minus : isPositive ? TrendingUp : TrendingDown
  const trendColor = isNeutral ? 'text-text-tertiary' : isPositive ? 'text-success' : 'text-destructive'
  const iconVariant = variant ?? 'primary'

  return (
    <Card className="shadow-xs">
      <CardContent className="p-5">
        <div className="flex items-start justify-between">
          <div className="flex-1 min-w-0">
            <p className="text-xs sm:text-xs sm:text-sm text-text-tertiary truncate">{label}</p>
            <p className="mt-1 text-2xl sm:text-3xl font-extrabold text-text tabular-nums">
              {typeof value === 'number' ? formatNumber(value) : value}
            </p>
            {(change !== undefined || sub) && (
              <div className="mt-2 flex items-center gap-2">
                {!isNeutral && (
                  <span className={cn('flex items-center gap-0.5 text-[11px] sm:text-[11px] sm:text-xs font-semibold', trendColor)}>
                    <TrendIcon className="h-3 w-3" />
                    {isPositive ? '+' : ''}{change}%
                  </span>
                )}
                {sub && <span className="text-[11px] sm:text-[11px] sm:text-xs text-text-tertiary truncate">{sub}</span>}
              </div>
            )}
          </div>
          <div className={cn('rounded-xl p-3 ml-3 shrink-0 stat-icon', `stat-icon-${iconVariant}`)}>
            <Icon className="h-5 w-5" />
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

// ─── Export Panel ─────────────────────────────────────────────────────────────

interface ExportPanelProps {
  disabled?: boolean
  /** Export covers the same window as the dashboard's 7D/30D/90D filter */
  days: number
}

function ExportPanel({ disabled, days }: ExportPanelProps) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [dataType, setDataType] = useState<ExportParams['dataType']>('questions')
  const [format, setFormat] = useState<'csv' | 'excel'>('csv')

  const handleExport = async () => {
    setExporting(true)
    const toDate = new Date()
    const fromDate = new Date(toDate.getTime() - days * 24 * 60 * 60 * 1000)
    const params = { dataType, fromDate: fromDate.toISOString(), toDate: toDate.toISOString() }
    try {
      if (format === 'csv') {
        await analyticsApi.downloadCSV({ ...params, format: 'csv' }, `${dataType}_last_${days}_days.csv`)
      } else {
        await analyticsApi.downloadExcel({ ...params, format: 'excel' }, `${dataType}_last_${days}_days.xlsx`)
      }
      toast.success(t('adminDashboardPage.exportedForTheLast', { dataType, days }))
    } catch (e) {
      toast.error(getErrorMessage(e, 'Export failed'))
    } finally {
      setExporting(false)
      setOpen(false)
    }
  }

  return (
    <div className="relative">
      <Button
        variant="outline"
        size="sm"
        className="gap-2"
        onClick={() => setOpen((o) => !o)}
        disabled={disabled}
      >
        <DownloadCloud className="h-4 w-4" />
        {t('exportMenu.export')}
      </Button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <Card className="absolute right-0 top-12 z-20 w-72 shadow-lg">
            <CardHeader className="pb-3">
              <CardTitle className="text-xs sm:text-xs sm:text-sm">{t('adminDashboardPage.exportData')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <label className="text-[11px] sm:text-[11px] sm:text-xs font-medium text-text-secondary mb-1.5 block">{t('adminDashboardPage.dataType')}</label>
                <div className="grid grid-cols-2 gap-2">
                  {(['questions', 'users', 'rewards', 'withdrawals'] as const).map((t) => (
                    <Button
                      key={t}
                      variant={dataType === t ? 'default' : 'outline'}
                      size="sm"
                      className="text-[11px] sm:text-[11px] sm:text-xs capitalize"
                      onClick={() => setDataType(t)}
                    >
                      {t}
                    </Button>
                  ))}
                </div>
              </div>
              <div>
                <label className="text-[11px] sm:text-[11px] sm:text-xs font-medium text-text-secondary mb-1.5 block">{t('adminDashboardPage.format')}</label>
                <div className="grid grid-cols-2 gap-2">
                  {(['csv', 'excel'] as const).map((f) => (
                    <Button
                      key={f}
                      variant={format === f ? 'default' : 'outline'}
                      size="sm"
                      className="text-[11px] sm:text-[11px] sm:text-xs uppercase"
                      onClick={() => setFormat(f)}
                    >
                      {f}
                    </Button>
                  ))}
                </div>
              </div>
              <Button
                className="w-full gap-2"
                size="sm"
                onClick={handleExport}
                disabled={exporting}
              >
                <Download className="h-4 w-4" />
                {exporting ? t('anveshanExportDialog.preparing') : `Download ${format.toUpperCase()}`}
              </Button>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}

// ─── Period helper ─────────────────────────────────────────────────────────────

const TIME_RANGES: { value: TimeRange; label: string; days: number }[] = [
  { value: '7d', label: '7D', days: 7 },
  { value: '30d', label: '30D', days: 30 },
  { value: '90d', label: '90D', days: 90 },
]

function timeRangeDays(tr: TimeRange) {
  return TIME_RANGES.find((r) => r.value === tr)?.days ?? 30
}

const QUESTION_VOLUME_SERIES = [
  { dataKey: 'Submitted', color: 'hsl(var(--chart-2))' },
  { dataKey: 'Approved', color: 'hsl(var(--success))' },
  { dataKey: 'Rejected', color: 'hsl(var(--destructive))' },
]

// ─── Main ─────────────────────────────────────────────────────────────────────

export function AdminDashboardPage() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const [stats, setStats] = useState<AdminStats | null>(null)
  const [analytics, setAnalytics] = useState<AnalyticsDashboard | null>(null)
  const [loading, setLoading] = useState(true)
  const [analyticsLoading, setAnalyticsLoading] = useState(true)
  const [timeRange, setTimeRange] = useState<TimeRange>('30d')
  const [tab, setTab] = useState<'questions' | 'users' | 'rewards'>('questions')

  const rangeDays = timeRangeDays(timeRange)

  useEffect(() => {
    adminApi
      .getStats()
      .then(setStats)
      .catch((e) => toast.error(getErrorMessage(e, 'Failed to load stats')))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    let cancelled = false
    setAnalyticsLoading(true)
    analyticsApi
      .getDashboard({ days: rangeDays })
      .then((a) => {
        if (!cancelled) setAnalytics(a)
      })
      .catch((e) => {
        if (!cancelled) toast.error(getErrorMessage(e, 'Failed to load analytics'))
      })
      .finally(() => {
        if (!cancelled) setAnalyticsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [rangeDays])
  const d = stats?.dashboard

  const days = rangeDays

  // ── Derived: analytics sub-data ────────────────────────────────────────────
  const qAnalytics = analytics?.questions
  const uAnalytics = analytics?.users
  const rAnalytics = analytics?.rewards

  // Donut: role distribution
  const roleDonut = (stats?.roleDistribution ?? []).map(({ role, count }) => ({
    name: role,
    value: count,
  }))

  // Donut: category distribution
  const categoryDonut = (stats?.categoryDistribution ?? []).map(({ category, count }) => ({
    name: category,
    value: count,
  }))

  // Question status bar
  const qStatusData = [
    { name: 'Pending', value: qAnalytics?.summary.pending ?? d?.pendingQuestions ?? 0 },
    { name: 'Approved', value: qAnalytics?.summary.approved ?? d?.approvedQuestions ?? 0 },
    { name: 'Rejected', value: qAnalytics?.summary.rejected ?? d?.rejectedQuestions ?? 0 },
  ]

  // State breakdown bar (top 8)
  const stateBarData = (qAnalytics?.stateBreakdown ?? []).slice(0, 8).map((s) => ({
    name: s.state,
    value: s.count,
  }))

  // District breakdown bar (top 10, label shows district + state)
  const districtBarData = (qAnalytics?.districtBreakdown ?? []).slice(0, 10).map((d) => ({
    name: d.district,
    value: d.count,
  }))

  // Crop breakdown donut
  const cropDonutData = (qAnalytics?.cropBreakdown ?? []).slice(0, 7).map((c) => ({
    name: c.cropType,
    value: c.count,
  }))

  const roleTotal = (stats?.roleDistribution ?? []).reduce(
  (sum, role) => sum + role.count,
  0
);

  const categoryTotal = (stats?.categoryDistribution ?? []).reduce(
    (sum, category) => sum + category.count,
    0
  )

  // Domain breakdown
  // const domainBarData = (qAnalytics?.domainBreakdown ?? []).slice(0, 8).map((d_) => ({
  //   name: d_.domain,
  //   value: d_.count,
  // }))

  if (loading) return <DashboardSkeleton />

  return (
    <div className="space-y-6">
      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-text">
            Welcome back, {user?.name || 'Admin'}
          </h2>
          <p className="text-xs sm:text-xs sm:text-sm text-text-tertiary">
            Platform overview · {TIME_RANGES.find((r) => r.value === timeRange)?.label} period
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-lg border border-border-subtle bg-surface p-1 shadow-xs">
            {TIME_RANGES.map((r) => (
              <Button
                key={r.value}
                variant={timeRange === r.value ? 'default' : 'ghost'}
                size="sm"
                onClick={() => setTimeRange(r.value)}
                className={cn('h-7 text-[11px] sm:text-[11px] sm:text-xs', timeRange !== r.value && 'text-text-tertiary')}
              >
                {r.label}
              </Button>
            ))}
          </div>
          {user?.role !== 'curator' && <ExportPanel days={rangeDays} />}
        </div>
      </div>

      {/* ── Primary metric cards (admin+) ─────────────────────────── */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={Users}
          label={t('adminDashboardPage.newRegistrations')}
          value={uAnalytics?.newUsers ?? 0}
          sub={`${formatNumber(analytics?.totalRegisteredUsers ?? d?.totalUsers ?? 0)} total · ${uAnalytics?.activeUsers ?? 0} active`}
          variant="primary"
        />
        <StatCard
          icon={MessageSquare}
          label={t('adminDashboardPage.approvedQuestions')}
          value={qAnalytics?.summary.approved ?? 0}
          sub={`${qAnalytics?.summary.approvalRate ?? 0}% approval rate`}
          variant="info"
        />
        <StatCard
          icon={CheckCircle}
          label={t('adminDashboardPage.verifiedUsers')}
          value={uAnalytics?.newVerified ?? 0}
          sub={`${uAnalytics?.newPending ?? 0} pending review`}
          variant="success"
        />
        <StatCard
          icon={TrendingUp}
          label={t('adminDashboardPage.questionsSubmitted')}
          value={qAnalytics?.summary.total ?? 0}
          change={qAnalytics?.summary.growthRate}
          sub="vs previous period"
          variant="success"
        />
      </div>

      {/* ── Secondary metric cards ─────────────────────────────────────────── */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={IndianRupee}
          label={t('adminDashboardPage.costPerApprovedQuestion')}
          value={analytics?.costPerApprovedQuestion != null ? `₹${analytics.costPerApprovedQuestion.toFixed(2)}` : '—'}
          sub={analytics ? `₹${formatINR(analytics.totalRewarded)} rewarded` : undefined}
          variant="warning"
        />
        <StatCard
          icon={MapPin}
          label={t('adminDashboardPage.stateParticipation')}
          value={`${analytics?.stateParticipationRate ?? 0}%`}
          sub={`${analytics?.statesWithApprovedQuestions ?? 0} of 37 states with approvals`}
          variant="info"
        />
        <StatCard
          icon={Clock}
          label={t('adminDashboardPage.pendingQuestions')}
          value={qAnalytics?.summary.pending ?? 0}
          sub={`${formatNumber(d?.pendingQuestions ?? 0)} pending overall`}
          variant="warning"
        />
        <StatCard
          icon={Activity}
          label={t('adminDashboardPage.avgReviewTurnaround')}
          value={analytics?.avgReviewTurnaroundMinutes != null ? formatDuration(analytics.avgReviewTurnaroundMinutes) : '—'}
          sub="submission to decision"
          variant="info"
        />
      </div>

      {/* ── Charts row 1: Question trends + Status breakdown ────────────────── */}
      <div className="grid gap-4 xl:grid-cols-3">
        <ChartCard
          className="xl:col-span-2"
          title={t('adminDashboardPage.dailyQuestionVolume')}
          subtitle={t('adminDashboardPage.lastDays', { days })}
          action={
            <div className="flex gap-4 text-[11px] sm:text-[11px] sm:text-xs">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[hsl(var(--chart-2))]" /> {t('submissions.submitted')}
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-success" /> {t('myQuestions.approved')}
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-destructive" /> {t('myQuestions.rejected')}
              </span>
            </div>
          }
        >
          {analyticsLoading ? (
            <div className="h-56 flex items-center justify-center text-xs sm:text-xs sm:text-sm text-text-tertiary">{t('leaderboard.loading')}</div>
          ) : qAnalytics?.dailyVolume.length ? (
            <>
              <AreaChartComponent
                data={qAnalytics.dailyVolume.map((v) => ({ date: v.date, Submitted: v.submitted, Approved: v.approved, Rejected: v.rejected }))}
                dataKey="Submitted"
                series={QUESTION_VOLUME_SERIES}
                gradientId="qTrend"
                height={200}
                valueFormatter={(v) => formatNumber(v)}
              />
              <div className="flex gap-6 mt-2 px-1 pb-4 text-[11px] sm:text-[11px] sm:text-xs">
                <span className="flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-success inline-block" />
                  Approved: {formatNumber(qAnalytics.summary.approved)}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-destructive inline-block" />
                  Rejected: {formatNumber(qAnalytics.summary.rejected)}
                </span>
              </div>
            </>
          ) : (
            <div className="h-56 flex items-center justify-center text-xs sm:text-xs sm:text-sm text-text-tertiary">{t('curatorDashboard.noVolumeData')}</div>
          )}
        </ChartCard>

        <ChartCard title={t('adminDashboardPage.questionsByStatus')} subtitle={t('adminDashboardPage.submittedInTheLast', { days })}>
          <BarChartComponent
            data={qStatusData.map((d_) => ({ name: d_.name, value: d_.value }))}
            dataKey="value"
            color="hsl(var(--primary))"
            height={260}
            valueFormatter={(v) => formatNumber(v)}
          />
        </ChartCard>
      </div>

      {/* ── Charts row 2: State + District + Crop breakdowns ─────────────────── */}
      <div className="grid gap-4 xl:grid-cols-3">
        <ChartCard title={t('curatorDashboard.topStatesTitle')} subtitle={t('curatorDashboard.topStatesSub')}>
          <BulletChartComponent
            data={stateBarData}
            height={220}
            primaryColor="bg-[hsl(var(--chart-2))]"
            valueFormatter={(v) => formatNumber(v)}
          />
        </ChartCard>

        <ChartCard title={t('adminDashboardPage.topDistrictsByVolume')} subtitle={t('adminDashboardPage.questionsSubmittedPerDistrict')}>
          <TreemapChartComponent
            data={districtBarData}
            height={220}
            valueFormatter={(v) => formatNumber(v)}
          />
        </ChartCard>

        <ChartCard title={t('curatorDashboard.topCropsTitle')} subtitle={t('curatorDashboard.topCropsSub')}>
          {cropDonutData.length > 0 ? (
            <RankedBarList
              data={cropDonutData}
              height={220}
              color="hsl(var(--primary))"
              valueFormatter={(v) => formatNumber(v)}
            />
          ) : (
            <div className="h-52 flex items-center justify-center text-xs sm:text-xs sm:text-sm text-text-tertiary">{t('adminDashboardPage.noCropDataAvailable')}</div>
          )}
        </ChartCard>
      </div>

      {/* ── Analytics tabs: Questions / Users / Rewards ─────────────────────── */}
      <Card className="shadow-xs">
        <CardHeader className="pb-0">
          <div className="flex items-center gap-4">
            <CardTitle className="text-xs sm:text-xs sm:text-sm">{t('adminDashboardPage.deepAnalytics')}</CardTitle>
            <div className="flex rounded-lg border border-border-subtle bg-surface p-1">
              {([
                { key: 'questions', label: 'Questions' },
                { key: 'users', label: 'Users' },
                { key: 'rewards', label: 'Rewards' },
              ] as const).map(({ key, label }) => (
                <Button
                  key={key}
                  variant={tab === key ? 'default' : 'ghost'}
                  size="sm"
                  onClick={() => setTab(key)}
                  className={cn('h-7 text-[11px] sm:text-[11px] sm:text-xs', tab !== key && 'text-text-tertiary')}
                >
                  {label}
                </Button>
              ))}
            </div>
          </div>
        </CardHeader>

        <CardContent className="pt-4">
          {/* Questions tab */}
          {tab === 'questions' && (
            <div className="space-y-4">
              <div className="grid gap-4 md:grid-cols-3 xl:grid-cols-5">
                <StatCard icon={MessageSquare} label={t('adminDashboardPage.totalSubmitted')} value={qAnalytics?.summary.total ?? 0} variant="primary" />
                <StatCard icon={CheckCircle} label={t('myQuestions.approved')} value={qAnalytics?.summary.approved ?? 0} variant="success" />
                <StatCard icon={Ban} label={t('myQuestions.rejected')} value={qAnalytics?.summary.rejected ?? 0} variant="danger" />
                <StatCard icon={Activity} label={t('adminDashboardPage.approvalRate')} value={`${qAnalytics?.summary.approvalRate ?? 0}%`} variant="success" />
                <StatCard icon={Sparkles} label={t('adminDashboardPage.growthRate')} value={`${qAnalytics?.summary.growthRate ?? 0}%`} change={qAnalytics?.summary.growthRate} variant="info" />
              </div>
              <div className="grid gap-4 xl:grid-cols-2">
                <ChartCard title={t('adminDashboardPage.dailySubmissionTrend')} subtitle={t('adminDashboardPage.submittedApprovedRejected')}>
                  <AreaChartComponent
                    data={(qAnalytics?.dailyVolume ?? []).map((v) => ({ date: v.date, Submitted: v.submitted, Approved: v.approved, Rejected: v.rejected }))}
                    dataKey="Submitted"
                    series={QUESTION_VOLUME_SERIES}
                    gradientId="qTabTrend"
                    height={180}
                    valueFormatter={(v) => formatNumber(v)}
                  />
                </ChartCard>
                <ChartCard title={t('adminDashboardPage.domainCategoryBreakdown')} subtitle={t('adminDashboardPage.questionsPerDomain')}>
                  <BarChartComponent
                    data={(qAnalytics?.domainBreakdown ?? []).slice(0, 8).map((d_) => ({ name: d_.domain, value: d_.count }))}
                    dataKey="value"
                    color="hsl(var(--primary))"
                    height={180}
                    valueFormatter={(v) => formatNumber(v)}
                  />
                </ChartCard>
              </div>
            </div>
          )}

          {/* Users tab */}
          {tab === 'users' && (
            <div className="space-y-4">
              <div className="grid gap-4 md:grid-cols-3 xl:grid-cols-5">
                <StatCard icon={Users} label={t('adminDashboardPage.totalUsers')} value={uAnalytics?.totalUsers ?? 0} variant="primary" />
                <StatCard icon={Activity} label={t('adminDashboardPage.monthlyActive')} value={uAnalytics?.mau ?? 0} variant="info" />
                <StatCard icon={Clock} label={t('adminDashboardPage.dailyActive')} value={uAnalytics?.dau ?? 0} variant="warning" />
                <StatCard icon={TrendingUp} label={t('adminDashboardPage.signupGrowth')} value={`${uAnalytics?.signupGrowth ?? 0}%`} change={uAnalytics?.signupGrowth} variant="success" />
                <StatCard icon={CheckCircle} label={t('profile.verified')} value={d?.verifiedUsers ?? 0} variant="success" />
              </div>
              <div className="grid gap-4 xl:grid-cols-2">
                <ChartCard title={t('adminDashboardPage.dailySignupsDau')} subtitle={t('adminDashboardPage.lastDays', { days })}>
                  <AreaChartComponent
                    data={(uAnalytics?.signupTrend ?? []).map((s) => ({ date: s.date, Signups: s.signups, DAU: s.dau }))}
                    dataKey="Signups"
                    color="hsl(var(--success))"
                    gradientId="userTabTrend"
                    height={180}
                    valueFormatter={(v) => formatNumber(v)}
                  />
                </ChartCard>
                <div className="grid grid-cols-2 gap-4">
                  <ChartCard title={t('adminDashboardPage.usersByRole')} subtitle={t('adminDashboardPage.platformRoles')}>
                    {roleDonut.length > 0 ? (
                      <DonutChartComponent
                        data={roleDonut}
                        height={180}
                        innerRadius={45}
                        outerRadius={72}
                      />
                    ) : (
                      <div className="h-40 flex items-center justify-center text-xs sm:text-xs sm:text-sm text-text-tertiary">{t('adminDashboardPage.noData')}</div>
                    )}
                  </ChartCard>
                  <ChartCard title={t('adminDashboardPage.usersByCategory')} subtitle={t('adminDashboardPage.farmerFpoStudent')}>
                    {categoryDonut.length > 0 ? (
                      <DonutChartComponent
                        data={categoryDonut}
                        height={180}
                        innerRadius={45}
                        outerRadius={72}
                      />
                    ) : (
                      <div className="h-40 flex items-center justify-center text-xs sm:text-xs sm:text-sm text-text-tertiary">{t('adminDashboardPage.noData')}</div>
                    )}
                  </ChartCard>
                </div>
              </div>
            </div>
          )}

          {/* Rewards tab */}
          {tab === 'rewards' && (
            <div className="space-y-4">
              <div className="grid gap-4 md:grid-cols-3 xl:grid-cols-5">
                <StatCard icon={IndianRupee} label={t('adminDashboardPage.totalRewarded')} value={`₹${formatINR(rAnalytics?.totalRewarded ?? 0)}`} variant="success" />
                <StatCard icon={BarChart3} label={t('adminDashboardPage.rewardCount')} value={rAnalytics?.rewardCount ?? 0} variant="info" />
                <StatCard icon={PieChart} label={t('adminDashboardPage.avgReward')} value={rAnalytics?.avgReward != null ? `₹${rAnalytics.avgReward.toFixed(1)}` : '—'} variant="warning" />
                <StatCard icon={AlertTriangle} label={t('adminDashboardPage.pendingWithdrawals')} value={rAnalytics?.withdrawals.pending ?? 0} variant="warning" />
                <StatCard icon={CheckCircle} label={t('adminDashboardPage.completedWithdrawals')} value={rAnalytics?.withdrawals.completed ?? 0} variant="success" />
              </div>
              <div className="grid gap-4 xl:grid-cols-2">
                <ChartCard title={t('adminDashboardPage.dailyRewardAmount')} subtitle={t('adminDashboardPage.creditedPerDay')}>
                  <AreaChartComponent
                    data={(rAnalytics?.dailyRewardTrend ?? []).map((r) => ({ date: r.date, Amount: r.amount, Count: r.count }))}
                    dataKey="Amount"
                    color="hsl(var(--success))"
                    gradientId="rewardTrend"
                    height={180}
                    valueFormatter={(v) => `₹${formatNumber(v)}`}
                  />
                </ChartCard>
                <ChartCard title={t('adminDashboardPage.withdrawalStatus')} subtitle={t('adminDashboardPage.pendingCompletedFailed')}>
                  <BarChartComponent
                    data={[
                      { name: 'Pending', value: rAnalytics?.withdrawals.pending ?? 0 },
                      { name: 'Completed', value: rAnalytics?.withdrawals.completed ?? 0 },
                      { name: 'Failed', value: rAnalytics?.withdrawals.failed ?? 0 },
                    ]}
                    dataKey="value"
                    color="hsl(var(--primary))"
                    height={180}
                    valueFormatter={(v) => formatNumber(v)}
                  />
                </ChartCard>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ── Charts row 3: Role + Category donuts ──────────────────────────── */}
      <div className="grid gap-4 md:grid-cols-2">
        <ChartCard
          title={t('adminDashboardPage.usersByRole')}
          subtitle={t('adminDashboardPage.total', { value1: roleTotal.toLocaleString() })}
        >
          {roleDonut.length > 0 ? (
            <DonutChartComponent
              data={roleDonut}
              height={240}
              innerRadius={65}
              outerRadius={100}
              centerValue={roleTotal.toLocaleString()}
              centerLabel="Total Users"
            />
          ) : (
            <div className="flex items-center justify-center h-48 text-xs sm:text-xs sm:text-sm text-text-tertiary">{t('adminDashboardPage.noRoleData')}</div>
          )}
        </ChartCard>

        <ChartCard title={t('adminDashboardPage.usersByCategory')} subtitle={t('adminDashboardPage.farmerFpoStudentVolunteer')}>
          {categoryDonut.length > 0 ? (
            <DonutChartComponent
              data={categoryDonut}
              height={240}
              innerRadius={65}
              outerRadius={100}
              centerValue={categoryTotal.toLocaleString()}
              centerLabel="Total Users"
            />
          ) : (
            <div className="flex items-center justify-center h-48 text-xs sm:text-xs sm:text-sm text-text-tertiary">{t('adminDashboardPage.noCategoryData')}</div>
          )}
        </ChartCard>
      </div>

      {/* ── Quick actions + Recent Activity ────────────────────────────────── */}
      <div className="grid gap-4 lg:grid-cols-3">
        <ChartCard title={t('home.quickActions')} subtitle={t('curatorDashboard.quickActionsSub')}>
          <div className="space-y-2 pt-1">
            <Link
              to="/users"
              className="flex items-center justify-between rounded-md border border-border-subtle p-3 text-xs sm:text-xs sm:text-sm font-medium hover:bg-surface-variant transition-colors group"
            >
              <span className="flex items-center gap-3">
                <Users className="h-4 w-4 text-primary" />
                {t('adminDashboardPage.viewAllUsers')}
              </span>
              <ArrowRight className="h-4 w-4 text-text-tertiary group-hover:text-text transition-colors" />
            </Link>
            <Link
              to="/questions"
              className="flex items-center justify-between rounded-md border border-border-subtle p-3 text-xs sm:text-xs sm:text-sm font-medium hover:bg-surface-variant transition-colors group"
            >
              <span className="flex items-center gap-3">
                <MessageSquare className="h-4 w-4 text-primary" />
                {t('adminDashboardPage.manageQuestions')}
              </span>
              <ArrowRight className="h-4 w-4 text-text-tertiary group-hover:text-text transition-colors" />
            </Link>
            <Link
              to="/distributions"
              className="flex items-center justify-between rounded-md border border-border-subtle p-3 text-xs sm:text-xs sm:text-sm font-medium hover:bg-surface-variant transition-colors group"
            >
              <span className="flex items-center gap-3">
                <ShieldCheck className="h-4 w-4 text-primary" />
                {t('nav.distributions')}
              </span>
              <ArrowRight className="h-4 w-4 text-text-tertiary group-hover:text-text transition-colors" />
            </Link>
          </div>
        </ChartCard>

        <ChartCard title={t('adminDashboardPage.recentActivity')} subtitle={t('adminDashboardPage.latestPlatformActions')} className="lg:col-span-2">
          <div className="space-y-3 max-h-56 overflow-y-auto">
            {(stats?.recentActivity ?? []).length === 0 ? (
              <p className="text-xs sm:text-xs sm:text-sm text-text-tertiary py-4 text-center">{t('adminDashboardPage.noRecentActivity')}</p>
            ) : (
              (stats?.recentActivity ?? []).slice(0, 10).map((entry) => (
                <div key={entry.id} className="flex items-start gap-3 text-xs sm:text-xs sm:text-sm">
                  <div className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" />
                  <div className="min-w-0 flex-1">
                    <p className="text-text leading-snug">{entry.description}</p>
                    <p className="text-[11px] sm:text-[11px] sm:text-xs text-text-tertiary mt-0.5">
                      {entry.performedBy} &middot;{' '}
                      {entry.performedAt
                        ? format(parseISO(entry.performedAt), 'MMM d, h:mm a')
                        : entry.performedAt}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </ChartCard>
      </div>
    </div>
  )
}