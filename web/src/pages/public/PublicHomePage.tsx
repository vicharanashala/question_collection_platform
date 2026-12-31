import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  adminApi,
  agriEntityApi,
  leaderboardApi,
  questionApi,
  walletApi,
  getErrorMessage,
} from "@/api/client";
import { useAuth } from "@/context/AuthContext";
import { CompleteProfileModal } from "@/components/profile/CompleteProfileModal";
import {
  Trophy,
  Calendar,
  PenLine,
  Lightbulb,
  Leaf,
  Sprout,
  CheckCircle2,
  Clock,
  ListChecks,
  Mic,
  Bug,
  Microscope,
  HelpCircle,
  LifeBuoy,
  ChevronRight,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { REWARD_TIERS } from "@/constants/public";
import type { AgriEntityType, LeaderboardEntry, Question } from "@/types";
import { canAccessPayments, showWalletNav } from "@/utils/paymentAccess";
import { EditPublicProfileDialog } from "@/components/profile/EditPublicProfileDialog";
import { AnveshanWelcomeModal } from "@/components/profile/AnveshanProfileModal";
import { useRelativeTime } from "@/components/submissions/useRelativeTime";

const FONT_HEADING = "font-['Plus_Jakarta_Sans',system-ui,sans-serif]";

interface Stats {
  dailyCount: number;
  remainingToday: number | null;
  totalApproved: number;
  dailyLimit?: number | null;
  unlimited?: boolean;
  [k: string]: unknown;
}

// Display config for the Anveshan crop, weed, pest and disease count cards.
const AGRI_COUNT_CARDS: {
  type: AgriEntityType;
  icon: typeof Sprout;
  iconBg: string;
  labelKey: string;
  defaultLabel: string;
}[] = [
  { type: "crop", icon: Sprout, iconBg: "bg-emerald-600", labelKey: "home.cropsSubmitted", defaultLabel: "Crops submitted" },
  { type: "weed", icon: Leaf, iconBg: "bg-lime-600", labelKey: "home.weedsSubmitted", defaultLabel: "Weeds submitted" },
  { type: "pest", icon: Bug, iconBg: "bg-rose-500", labelKey: "home.pestsSubmitted", defaultLabel: "Pests submitted" },
  { type: "disease", icon: Microscope, iconBg: "bg-violet-500", labelKey: "home.diseasesSubmitted", defaultLabel: "Diseases submitted" },
];

interface StatTileProps {
  icon: ReactNode;
  label: string;
  value: string;
  sub?: string;
}

function StatTile({ icon, label, value, sub }: StatTileProps) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-border-subtle bg-card p-3.5 sm:p-4">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/[0.1] text-primary">
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-[13px] leading-tight text-text-secondary sm:text-sm">{label}</p>
        <p className={cn("text-2xl font-bold leading-tight text-foreground", FONT_HEADING)}>{value}</p>
        {sub && <p className="text-[11px] leading-tight text-text-tertiary sm:text-xs">{sub}</p>}
      </div>
    </div>
  );
}

function Panel({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-border-subtle bg-card p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className={cn("text-lg font-bold text-foreground", FONT_HEADING)}>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function QuickAction({
  to,
  href,
  icon,
  title,
  sub,
}: {
  to?: string;
  href?: string;
  icon: ReactNode;
  title: string;
  sub?: string;
}) {
  const className =
    "flex flex-col gap-3 rounded-2xl border border-border-subtle bg-card p-4 transition-colors hover:bg-surface-variant";
  const content = (
    <>
      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/[0.1] text-primary">
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[15px] font-bold text-foreground">{title}</span>
        {sub && <span className="block truncate text-[13px] text-text-secondary">{sub}</span>}
      </span>
    </>
  );
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
      {content}
    </a>
  ) : (
    <Link to={to ?? "/home"} className={className}>
      {content}
    </Link>
  );
}

function TipRow({ icon, title, description }: { icon: ReactNode; title: string; description: string }) {
  return (
    <div className="flex items-start gap-3">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-sm font-bold text-foreground">{title}</p>
        <p className="text-[13px] leading-snug text-text-secondary">{description}</p>
      </div>
    </div>
  );
}

const STATUS_STYLE: Record<string, string> = {
  pending: "bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300",
  held: "bg-violet-100 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300",
  approved: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300",
  moved_to_final: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300",
  rejected: "bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300",
};

function statusLabelKey(status: string): string {
  switch (status) {
    case "approved": return "submissions.approved";
    case "rejected": return "submissions.rejected";
    case "held": return "submissions.held";
    case "moved_to_final": return "submissions.published";
    default: return "submissions.pending";
  }
}

const TIER_DISPLAY = [
  {
    key: "bronze",
    bg: "bg-orange-500",
    text: "text-orange-600",
    light: "from-orange-50 to-amber-50",
  },
  {
    key: "silver",
    bg: "bg-slate-400",
    text: "text-slate-500",
    light: "from-slate-50 to-gray-50",
  },
  {
    key: "gold",
    bg: "bg-amber-500",
    text: "text-amber-600",
    light: "from-amber-50 to-yellow-50",
  },
] as const;

function currentTierIndex(approved: number): number {
  for (let i = REWARD_TIERS.length - 1; i >= 0; i--) {
    if (approved >= REWARD_TIERS[i].min) return i;
  }
  return 0;
}

export function PublicHomePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, updateUser } = useAuth();
  const { t } = useTranslation();
  const [stats, setStats] = useState<Stats | null>(null);
  const [balance, setBalance] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [dailyLimit, setDailyLimit] = useState<number>(20);
  const [agriCounts, setAgriCounts] = useState<Record<AgriEntityType, number> | null>(null);
  const [agriCountsLoading, setAgriCountsLoading] = useState(false);
  const isAnveshanUser = !!user?.isAnveshanUser;
  const showPayments = canAccessPayments(user);
  // The wallet card is shown (dimmed, "coming soon") to every non-Anveshan user while wallet access stays locked.
  const showWalletCard = showWalletNav(user);
  const [editWindowSec, setEditWindowSec] = useState<number>(0);
  // Only show the first-time Anveshan welcome modal if the user has never accepted any policy version yet.
  // Returning Anveshan users whose consentGiven was reset by a new policy publish see LegalReconsentModal instead.
  const showAnveshanModal =
    !!user?.isAnveshanUser &&
    user?.consentGiven === false &&
    !user?.acceptedTermsVersion &&
    !user?.acceptedPrivacyVersion;
  const locationState = location.state as { mobileNumber?: string } | null;
  const postOtpMobile = locationState?.mobileNumber
    ? locationState.mobileNumber.replace(/\D/g, "").slice(-10)
    : null;
  const showProfileModal = !!postOtpMobile && !user;
  const shouldShowEditProfile =
    user?.isUserCreatedBySuperAdmin === true &&
    user?.profileCreatedByAdminCompleted !== true;

  const [editWindow, setEditWindow] = useState(false);
  useEffect(() => {
    // Wait until consent is given so ConsentGuard doesn't reject initial dashboard calls.
    if (user?.role === "user" && user.consentGiven === false) {
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    Promise.allSettled([
      questionApi.getMyStats(),
      showPayments ? walletApi.getBalance() : Promise.resolve({ balance: 0 }),
    ])
      .then(([s, w]) => {
        if (!alive) return;
        if (s.status === "fulfilled") {
          const v = s.value as Stats;
          setStats(v);
          setDailyLimit(v.dailyLimit ?? 20);
        }
        if (w.status === "fulfilled") setBalance(w.value.balance ?? 0);
      })
      .catch((e) => console.warn(getErrorMessage(e, "home load")))
      .finally(() => {
        if (alive) setLoading(false);
      });

    if (user && ["admin", "super_admin", "finance"].includes(user.role)) {
      adminApi
        .getConfig()
        .then((res) => {
          if (!alive) return;
          const found = (res.items ?? []).find(
            (c: any) => c.key === "question_edit_window_seconds",
          );
          setEditWindowSec(found?.value ?? 0);
        })
        .catch((e) => console.warn(getErrorMessage(e, "admin config")));
    }

    return () => {
      alive = false;
    };
  }, [user?.consentGiven]);

  // Loads crop, weed, pest and disease submission counts for Anveshan users.
  useEffect(() => {
    if (!isAnveshanUser || user?.consentGiven === false) return;
    let alive = true;
    setAgriCountsLoading(true);
    agriEntityApi
      .getMyCounts()
      .then((counts) => {
        if (alive) setAgriCounts(counts);
      })
      .catch((e) => console.warn(getErrorMessage(e, "agri counts")))
      .finally(() => {
        if (alive) setAgriCountsLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [isAnveshanUser, user?.consentGiven]);

  // Recent submissions, pending count and leaderboard preview (not shown to Anveshan users).
  const [recent, setRecent] = useState<Question[]>([]);
  const [totalAsked, setTotalAsked] = useState<number | null>(null);
  const [pendingCount, setPendingCount] = useState<number | null>(null);
  const [topEntries, setTopEntries] = useState<LeaderboardEntry[]>([]);
  const [myRank, setMyRank] = useState<number | null>(null);
  const [rankTotal, setRankTotal] = useState<number | null>(null);
  const relativeTime = useRelativeTime();

  useEffect(() => {
    if (isAnveshanUser || user?.role !== "user" || user.consentGiven === false) return;
    let alive = true;
    Promise.allSettled([
      questionApi.listMyQuestions({ page: 1, limit: 4 }),
      questionApi.listMyQuestions({ page: 1, limit: 1, status: "pending" }),
      leaderboardApi.getLeaderboard({ limit: 3 }),
    ]).then(([list, pending, board]) => {
      if (!alive) return;
      if (list.status === "fulfilled") {
        setRecent(list.value.items ?? []);
        setTotalAsked(list.value.total ?? 0);
      }
      if (pending.status === "fulfilled") setPendingCount(pending.value.total ?? 0);
      if (board.status === "fulfilled") {
        setTopEntries(board.value.entries ?? []);
        setMyRank(board.value.userRank ?? null);
        setRankTotal(board.value.total ?? null);
      }
    });
    return () => {
      alive = false;
    };
  }, [isAnveshanUser, user?.role, user?.consentGiven]);

  const greeting = (() => {
    const h = new Date().getHours();
    return h < 12
      ? t("home.greeting.morning")
      : h < 17
        ? t("home.greeting.afternoon")
        : t("home.greeting.evening");
  })();
  const name = user?.name?.split(" ")[0] || t("home.farmer");
  const isVerified = user?.verificationStatus === "verified";


  const tierIdx = currentTierIndex(stats?.totalApproved ?? 0);
  const currentTier = TIER_DISPLAY[tierIdx];

  useEffect(() => {
    setEditWindow(shouldShowEditProfile);
  }, [shouldShowEditProfile]);

  const approved = stats?.totalApproved ?? 0;
  const nextTier = REWARD_TIERS[tierIdx + 1];
  const questionsLeft =
    !isAnveshanUser && stats?.remainingToday != null ? stats.remainingToday : null;
  const asking = () => navigate("/home/ask");

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-20 sm:pb-6 lg:space-y-6 lg:pb-6">
      {/* ── Mobile layout (Figma "Home" mobile frame); md and above use the desktop layout below ── */}
      {!isAnveshanUser && (
        <div className="md:hidden">
          <div className="-mx-4 -mt-4 bg-[#0B3B27] px-4 pb-16 pt-1 sm:-mx-6 sm:-mt-6 sm:px-6">
            <p className="text-sm text-[#C4D6CA]">{greeting},</p>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h2 className={cn("text-[26px] font-bold leading-tight text-[#F1F5EE]", FONT_HEADING)}>
                {user?.name || t("home.farmer")}
              </h2>
              {isVerified && (
                <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-bold text-[#F7CE7D]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {t("home.verifiedUser")}
                </span>
              )}
            </div>
          </div>

          <div className="relative -mt-12 space-y-5">
            {showWalletCard && (
              <div
                aria-disabled="true"
                className="relative rounded-2xl border border-border-subtle bg-card p-5 shadow-sm"
              >
                <span className="absolute right-4 top-4 rounded-full bg-warning/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-warning">
                  {t("common.comingSoon")}
                </span>
                <div className="pointer-events-none select-none opacity-50">
                  <div className="flex items-center gap-2">
                    <span className="text-[13px] text-text-secondary">{t("home.walletBalance")}</span>
                    <span className="rounded-full bg-surface-variant px-2.5 py-0.5 text-xs font-bold text-text-secondary">
                      {t(`home.${currentTier.key}`)}
                    </span>
                  </div>
                  <p className={cn("mt-1.5 text-[34px] font-bold leading-none text-foreground", FONT_HEADING)}>
                    {`\u20B9${balance.toFixed(2)}`}
                  </p>
                  <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-variant">
                    <div
                      className="h-full rounded-full bg-primary transition-all duration-700"
                      style={{ width: `${nextTier ? Math.min(100, (approved / nextTier.min) * 100) : 100}%` }}
                    />
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2 text-[13px] text-text-secondary">
                    <span>{t("home.approvedCount", { count: approved })}</span>
                    {nextTier ? (
                      <span>
                        <strong className="font-bold text-foreground">
                          {t("home.moreCount", { count: nextTier.min - approved })}
                        </strong>{" "}
                        {t("home.toTier", { tier: t(`home.${TIER_DISPLAY[tierIdx + 1].key}`) })}
                      </span>
                    ) : (
                      <span>{t("nav.topTierReached")}</span>
                    )}
                  </div>
                  <span className="mt-4 flex h-11 items-center justify-center gap-1 rounded-xl bg-[#E3EFE5] text-[15px] font-bold text-primary dark:bg-primary/20">
                    {t("home.viewWallet")}
                    <ChevronRight className="h-4 w-4" />
                  </span>
                </div>
              </div>
            )}

            <div
              className={cn(
                "rounded-2xl p-5",
                showWalletCard ? "bg-[#0A4A30] text-white" : "border border-border-subtle bg-card text-foreground shadow-sm",
              )}
            >
              <div className="flex items-center justify-between text-[13px] font-bold">
                <span className={showWalletCard ? "text-[#CFE3D4]" : "text-text-secondary"}>{t("home.today")}</span>
                {questionsLeft != null && (
                  <span>{t("home.leftOfLimit", { count: questionsLeft, limit: dailyLimit })}</span>
                )}
              </div>
              <div className="mt-4 flex items-start gap-3">
                <span
                  className={cn(
                    "flex h-11 w-11 shrink-0 items-center justify-center rounded-full",
                    showWalletCard ? "bg-white text-[#0A4A30]" : "bg-[#E3EFE5] text-primary dark:bg-primary/20",
                  )}
                >
                  <Mic className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <h3 className={cn("text-xl font-bold leading-snug", FONT_HEADING)}>
                    {t("home.heroHeadline")}
                  </h3>
                  <p className={cn("mt-0.5 text-sm", showWalletCard ? "text-[#CFE3D4]" : "text-text-secondary")}>
                    {t("home.heroSubtitle")}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={asking}
                className="mt-5 flex h-12 w-full items-center justify-center rounded-xl bg-[#F2B544] text-base font-bold text-[#2B1D00] transition-colors hover:bg-[#f5c262] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
              >
                {t("nav.askQuestion")}
              </button>
            </div>

            <section>
              <h2 className={cn("mb-3 text-lg font-bold text-foreground", FONT_HEADING)}>
                {t("home.quickActionsTitle")}
              </h2>
              <div className="grid grid-cols-2 gap-3">
                <QuickAction
                  to="/home/questions"
                  icon={<ListChecks className="h-[18px] w-[18px]" />}
                  title={t("nav.mySubmissions")}
                  sub={totalAsked == null ? undefined : t("home.questionsCount", { count: totalAsked })}
                />
                <QuickAction
                  to="/home/leaderboard"
                  icon={<Trophy className="h-[18px] w-[18px]" />}
                  title={t("nav.leaderboard")}
                  sub={myRank == null ? undefined : t("home.rankValue", { rank: myRank })}
                />
                <QuickAction
                  to="/home/faqs"
                  icon={<HelpCircle className="h-[18px] w-[18px]" />}
                  title={t("nav.help")}
                  sub={t("home.guidesAnswers")}
                />
                <QuickAction
                  to="/home/reports"
                  icon={<LifeBuoy className="h-[18px] w-[18px]" />}
                  title={t("nav.support")}
                  sub={t("home.raiseTicket")}
                />
              </div>
            </section>

            <section>
              <div className="mb-3 flex items-center justify-between">
                <h2 className={cn("text-lg font-bold text-foreground", FONT_HEADING)}>
                  {t("home.recentSubmissions")}
                </h2>
                <button
                  type="button"
                  onClick={() => navigate("/home/questions")}
                  className="text-sm font-bold text-primary"
                >
                  {t("home.viewAll")}
                </button>
              </div>
              <div className="rounded-2xl border border-border-subtle bg-card px-4">
                {recent.length === 0 ? (
                  <p className="py-6 text-center text-sm text-text-secondary">{t("home.noSubmissions")}</p>
                ) : (
                  <ul className="divide-y divide-border-subtle">
                    {recent.slice(0, 3).map((q) => (
                      <li key={q.id} className="py-4">
                        <p className="line-clamp-2 text-[15px] text-foreground">{q.questionText}</p>
                        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-text-secondary">
                          {q.cropType && (
                            <span className="rounded-md bg-surface-variant px-2 py-0.5">{q.cropType}</span>
                          )}
                          {(q.domains ?? []).slice(0, 1).map((d) => (
                            <span key={d} className="rounded-md bg-surface-variant px-2 py-0.5">{d}</span>
                          ))}
                          <span className="ml-auto text-text-tertiary">{relativeTime(q.submittedAt)}</span>
                        </div>
                        <span
                          className={cn(
                            "mt-2 inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold",
                            STATUS_STYLE[q.status] ?? STATUS_STYLE.pending,
                          )}
                        >
                          {t(statusLabelKey(q.status))}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>

            <section className="rounded-2xl border border-border-subtle bg-card p-4">
              <h2 className={cn("mb-3 text-base font-bold text-foreground", FONT_HEADING)}>
                {t("home.submissionTips")}
              </h2>
              <div className="space-y-3.5">
                <TipRow
                  icon={<Lightbulb className="h-4 w-4" />}
                  title={t("home.aiCheckTitle")}
                  description={t("home.aiCheckTip")}
                />
                <TipRow
                  icon={<Calendar className="h-4 w-4" />}
                  title={t("home.dailyLimitTitle")}
                  description={t("home.dailyLimitTip", { count: dailyLimit })}
                />
                <TipRow
                  icon={<PenLine className="h-4 w-4" />}
                  title={t("home.editWindowTitle")}
                  description={
                    editWindowSec === 0
                      ? t("home.editWindowClosed")
                      : t("home.editWindowTip").replace("{seconds}", String(editWindowSec))
                  }
                />
              </div>
            </section>
          </div>
        </div>
      )}

      {/* ── Desktop layout (and the only layout for Anveshan users) ── */}
      <div className={cn("space-y-5 lg:space-y-6", !isAnveshanUser && "hidden md:block")}>
      {/* ── Hero + wallet ── */}
      <div className={cn("grid gap-4 lg:gap-5", showWalletCard && "lg:grid-cols-[1fr_340px]")}>
        <div className="relative overflow-hidden rounded-2xl bg-[#0B3B27] p-5 text-[#F1F5EE] sm:p-7">
          <svg
            aria-hidden
            className="pointer-events-none absolute inset-x-0 bottom-0 h-40 w-full opacity-[0.14]"
            viewBox="0 0 640 160"
            preserveAspectRatio="none"
            fill="none"
          >
            <path d="M0 150C160 70 320 70 640 150" stroke="#CFE3D4" strokeWidth="2" />
            <path d="M0 110C160 30 320 30 640 110" stroke="#CFE3D4" strokeWidth="2" />
          </svg>
          <div className="relative">
            <div className="flex flex-wrap items-center gap-2 text-[15px] text-[#C4D6CA]">
              <span>
                {greeting}, {name}
              </span>
              {isVerified && (
                <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-bold text-[#F7CE7D]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {t("home.verifiedUser")}
                </span>
              )}
            </div>
            <h2 className={cn("mt-3 max-w-md text-[28px] font-bold leading-tight sm:text-[32px]", FONT_HEADING)}>
              {t("home.heroHeadline")}
            </h2>
            <p className="mt-2 max-w-lg text-[15px] leading-relaxed text-[#C4D6CA]">
              {t("home.heroSubtitle")}
              {showPayments && ` ${t("home.heroRewardNote")}`}
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
              <button
                type="button"
                onClick={asking}
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#F2B544] px-5 text-[15px] font-bold text-[#2B1D00] transition-colors hover:bg-[#f5c262] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
              >
                <Mic className="h-4 w-4" />
                {t("nav.askQuestion")}
              </button>
              {questionsLeft != null && (
                <span className="text-sm text-[#C4D6CA]">
                  {t("home.questionsLeft", { count: questionsLeft, limit: dailyLimit })}
                </span>
              )}
            </div>
            {!isAnveshanUser && tierIdx < 2 && nextTier && (
              <div className="mt-5 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5">
                <div className="h-1.5 w-24 overflow-hidden rounded-full bg-white/15">
                  <div
                    className="h-full rounded-full bg-[#F2B544] transition-all duration-700"
                    style={{ width: `${Math.min(100, (approved / nextTier.min) * 100)}%` }}
                  />
                </div>
                <span className="text-xs font-medium text-[#F7CE7D]">
                  {t("home.toNextTier", {
                    count: nextTier.min - approved,
                    tier: t(`home.${TIER_DISPLAY[tierIdx + 1].key}`),
                  })}
                </span>
              </div>
            )}
            {!isAnveshanUser && tierIdx === 2 && (
              <div className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-[#F7CE7D]">
                <Trophy className="h-3.5 w-3.5" />
                {t("home.topTierUnlocked", { tier: t("home.gold") })}
              </div>
            )}
          </div>
        </div>

        {showWalletCard && (
          <div
            aria-disabled="true"
            className="relative flex flex-col rounded-2xl border border-border-subtle bg-card p-5"
          >
            <span className="absolute right-4 top-4 rounded-full bg-warning/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-warning">
              {t("common.comingSoon")}
            </span>
            <div className="pointer-events-none select-none opacity-50">
              <div className="flex items-center gap-2">
                <span className="text-sm text-text-secondary">{t("home.walletBalance")}</span>
                <span className="rounded-full bg-surface-variant px-2.5 py-0.5 text-xs font-bold text-text-secondary">
                  {t(`home.${currentTier.key}`)}
                </span>
              </div>
              <p className={cn("mt-2 text-[40px] font-bold leading-none text-foreground", FONT_HEADING)}>
                {`\u20B9${balance.toFixed(2)}`}
              </p>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-variant">
                <div
                  className="h-full rounded-full bg-primary transition-all duration-700"
                  style={{ width: `${nextTier ? Math.min(100, (approved / nextTier.min) * 100) : 100}%` }}
                />
              </div>
              <p className="mt-2 text-[13px] text-text-secondary">
                {nextTier
                  ? t("nav.approvalsToNext", {
                      count: nextTier.min - approved,
                      tier: t(`home.${TIER_DISPLAY[tierIdx + 1].key}`),
                    })
                  : t("nav.topTierReached")}
              </p>
              <div className="mt-6 flex gap-3">
                <span className="flex h-11 flex-1 items-center justify-center rounded-xl bg-primary text-[15px] font-bold text-primary-foreground">
                  {t("home.withdraw")}
                </span>
                <span className="flex h-11 flex-1 items-center justify-center rounded-xl border border-border-subtle text-[15px] font-bold text-foreground">
                  {t("home.viewWallet")}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ── Stats ── */}
      {isAnveshanUser ? (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {AGRI_COUNT_CARDS.map(({ type, icon: Icon, labelKey, defaultLabel }) => (
            <StatTile
              key={type}
              icon={<Icon className="h-5 w-5" />}
              label={t(labelKey, defaultLabel)}
              value={agriCountsLoading ? "..." : agriCounts ? `${agriCounts[type]}` : "—"}
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <StatTile
            icon={<ListChecks className="h-5 w-5" />}
            label={t("home.questionsAsked")}
            value={totalAsked == null ? "—" : `${totalAsked}`}
            sub={t("home.todayCount", { count: stats?.dailyCount ?? 0 })}
          />
          <StatTile
            icon={<CheckCircle2 className="h-5 w-5" />}
            label={t("submissions.approved")}
            value={loading ? "..." : `${approved}`}
            sub={
              totalAsked
                ? t("home.approvalRate", { percent: Math.min(100, Math.round((approved / totalAsked) * 100)) })
                : undefined
            }
          />
          <StatTile
            icon={<Clock className="h-5 w-5" />}
            label={t("home.pendingReview")}
            value={pendingCount == null ? "—" : `${pendingCount}`}
          />
          <StatTile
            icon={<Trophy className="h-5 w-5" />}
            label={t("home.yourRank")}
            value={myRank == null ? "—" : `#${myRank}`}
            sub={rankTotal != null ? t("home.ofFarmers", { count: rankTotal }) : undefined}
          />
        </div>
      )}

      {/* ── Recent submissions + side panels ── */}
      {!isAnveshanUser && (
        <div className="grid gap-4 lg:grid-cols-[1fr_380px] lg:gap-5">
          <Panel
            title={t("home.recentSubmissions")}
            action={
              <button
                type="button"
                onClick={() => navigate("/home/questions")}
                className="text-sm font-bold text-primary hover:underline"
              >
                {t("home.viewAll")}
              </button>
            }
          >
            {recent.length === 0 ? (
              <p className="py-6 text-center text-sm text-text-secondary">{t("home.noSubmissions")}</p>
            ) : (
              <ul className="divide-y divide-border-subtle">
                {recent.map((q) => (
                  <li key={q.id} className="flex items-start justify-between gap-3 py-3.5 first:pt-1 last:pb-1">
                    <div className="min-w-0">
                      <p className="line-clamp-2 text-[15px] font-bold text-foreground">{q.questionText}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-text-secondary">
                        {q.cropType && (
                          <span className="rounded-md bg-surface-variant px-2 py-0.5">{q.cropType}</span>
                        )}
                        {(q.domains ?? []).slice(0, 1).map((d) => (
                          <span key={d} className="rounded-md bg-surface-variant px-2 py-0.5">{d}</span>
                        ))}
                        <span className="text-text-tertiary">{relativeTime(q.submittedAt)}</span>
                      </div>
                    </div>
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold",
                        STATUS_STYLE[q.status] ?? STATUS_STYLE.pending,
                      )}
                    >
                      {t(statusLabelKey(q.status))}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <div className="space-y-4 lg:space-y-5">
            <Panel title={t("home.submissionTips")}>
              <div className="space-y-3.5">
                <TipRow
                  icon={<Lightbulb className="h-4 w-4" />}
                  title={t("home.aiCheckTitle")}
                  description={t("home.aiCheckTip")}
                />
                <TipRow
                  icon={<Calendar className="h-4 w-4" />}
                  title={t("home.dailyLimitTitle")}
                  description={t("home.dailyLimitTip", { count: dailyLimit })}
                />
                <TipRow
                  icon={<PenLine className="h-4 w-4" />}
                  title={t("home.editWindowTitle")}
                  description={
                    editWindowSec === 0
                      ? t("home.editWindowClosed")
                      : t("home.editWindowTip").replace("{seconds}", String(editWindowSec))
                  }
                />
              </div>
            </Panel>

            <Panel
              title={t("leaderboard.title")}
              action={
                <button
                  type="button"
                  onClick={() => navigate("/home/leaderboard")}
                  className="text-sm font-bold text-primary hover:underline"
                >
                  {t("home.viewAll")}
                </button>
              }
            >
              {topEntries.length === 0 ? (
                <p className="py-3 text-center text-sm text-text-secondary">—</p>
              ) : (
                <ul className="space-y-1 text-sm">
                  {topEntries.map((e) => (
                    <li
                      key={e.userId}
                      className={cn(
                        "flex items-center justify-between rounded-lg px-2 py-1.5",
                        e.isCurrentUser && "bg-primary/[0.1]",
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <span className="w-6 font-bold text-text-secondary">#{e.rank}</span>
                        <span className={cn("truncate text-foreground", e.isCurrentUser && "font-bold")}>
                          {e.isCurrentUser ? t("home.you") : e.name}
                        </span>
                      </span>
                      <span className="font-bold text-foreground">{e.totalQuestions}</span>
                    </li>
                  ))}
                  {myRank != null && myRank > topEntries.length && (
                    <li className="flex items-center justify-between rounded-lg bg-primary/[0.1] px-2 py-1.5">
                      <span className="flex items-center gap-3">
                        <span className="w-6 font-bold text-text-secondary">#{myRank}</span>
                        <span className="font-bold text-foreground">{t("home.you")}</span>
                      </span>
                      <span className="font-bold text-foreground">{approved}</span>
                    </li>
                  )}
                </ul>
              )}
            </Panel>
          </div>
        </div>
      )}

      </div>

      {showProfileModal ? (
        <CompleteProfileModal open={showProfileModal} mobileNumber={postOtpMobile ?? ""} />
      ) : editWindow && user ? (
        <EditPublicProfileDialog
          open={editWindow}
          onOpenChange={setEditWindow}
          user={user}
          onSaved={updateUser}
        />
      ) : null}

      <AnveshanWelcomeModal
        open={showAnveshanModal}
        user={user}
        onConsentGiven={(updatedUser) => updateUser(updatedUser.user)}
      />
    </div>
  );
}
