import { useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Home,
  Mic,
  ListChecks,
  User,
  Wallet,
  Trophy,
  Bell,
  HelpCircle,
  LifeBuoy,
  LogOut,
  FilePenLine,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import { questionApi } from "@/api/client";
import { SignOutDialog } from "@/components/SignOutDialog";
import { ANVESHAN_TAGLINE, RAISE_TICKET_URL, REWARD_TIERS } from "@/constants/public";
import { useQuestionDraft } from "@/hooks/useQuestionDraft";
import { useUnreadNotifications } from "@/hooks/useUnreadNotifications";
import { canAccessPayments, showWalletNav, PAYMENT_ROUTES } from "@/utils/paymentAccess";
import logoMark from "@/assets/annadatha-mark.svg";
import { isPublicNavItemActive } from "./publicNavActive";

interface NavItem {
  to: string;
  labelKey: string;
  icon: LucideIcon;
  end?: boolean;
  /** Hidden for Anveshan users, who have no notifications or leaderboard. */
  hideForAnveshan?: boolean;
}

const mainItems: NavItem[] = [
  { to: "/home", labelKey: "nav.home", icon: Home, end: true },
  { to: "/home/questions", labelKey: "nav.mySubmissions", icon: ListChecks },
  { to: "/home/wallet", labelKey: "nav.wallet", icon: Wallet },
  { to: "/home/leaderboard", labelKey: "nav.leaderboard", icon: Trophy, hideForAnveshan: true },
  { to: "/home/notifications", labelKey: "nav.notifications", icon: Bell, hideForAnveshan: true },
  { to: "/home/profile", labelKey: "nav.profile", icon: User },
];

const TIER_KEYS = ["bronze", "silver", "gold"] as const;

const FONT_HEADING = "font-['Plus_Jakarta_Sans',system-ui,sans-serif]";

const itemClass = (active: boolean) =>
  cn(
    "relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] transition-colors",
    active
      ? "bg-primary/[0.12] font-bold text-primary"
      : "text-text-secondary hover:bg-surface-variant hover:text-foreground",
  );

export function PublicSidebar() {
  const { pathname } = useLocation();
  const { t } = useTranslation();
  const { user } = useAuth();
  const isAnveshanUser = !!user?.isAnveshanUser;
  const showPayments = canAccessPayments(user);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const { hasDraft } = useQuestionDraft();
  const unread = useUnreadNotifications(pathname, !isAnveshanUser);
  const [approved, setApproved] = useState<number | null>(null);

  // Approved count drives the tier card at the bottom (reward tiers do not apply to Anveshan users).
  useEffect(() => {
    if (isAnveshanUser || user?.role !== "user" || user.consentGiven === false) return;
    let alive = true;
    questionApi
      .getMyStats()
      .then((s) => {
        if (alive) setApproved(s.totalApproved ?? 0);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [isAnveshanUser, user?.role, user?.consentGiven]);

  const items = mainItems.filter(
    (item) =>
      (showWalletNav(user) || !PAYMENT_ROUTES.includes(item.to)) &&
      !(isAnveshanUser && item.hideForAnveshan),
  );

  const onAskPage = pathname === "/home/ask" || pathname.startsWith("/home/ask/");

  let tierIdx = 0;
  if (approved != null) {
    for (let i = REWARD_TIERS.length - 1; i >= 0; i--) {
      if (approved >= REWARD_TIERS[i].min) {
        tierIdx = i;
        break;
      }
    }
  }
  const nextTier = REWARD_TIERS[tierIdx + 1];
  const tierName = t(`home.${TIER_KEYS[tierIdx]}`);
  const progress = nextTier && approved != null ? Math.min(100, (approved / nextTier.min) * 100) : 100;

  return (
    <aside className="flex h-full w-60 flex-col border-r border-border-subtle bg-white dark:bg-surface">
      {/* Brand */}
      <div className="flex items-center gap-2.5 px-4 pb-4 pt-5">
        <img src={logoMark} alt="" className="h-8 w-8" draggable={false} />
        <div className="min-w-0">
          <p className={cn("text-[19px] font-bold leading-tight text-foreground", FONT_HEADING)}>
            {t("app.name")}
          </p>
          {isAnveshanUser && (
            <p className="truncate text-[11px] leading-tight text-text-tertiary">{ANVESHAN_TAGLINE}</p>
          )}
        </div>
      </div>

      {/* Primary action */}
      <div className="px-3 pb-3">
        <NavLink
          to="/home/ask"
          className="flex h-11 items-center justify-center gap-2 rounded-xl bg-primary text-[15px] font-bold text-primary-foreground shadow-sm transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          <Mic className="h-4 w-4" />
          {t("nav.askQuestion")}
          {hasDraft && !onAskPage && (
            <FilePenLine aria-label={t("nav.draftQuestion")} className="h-4 w-4 shrink-0 text-amber-300" />
          )}
        </NavLink>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 pb-3">
        {items.map(({ to, labelKey, icon: Icon, end }) => {
          const isActive = isPublicNavItemActive(to, pathname, { end });
          const isWallet = to === "/home/wallet";
          return (
            <NavLink
              key={to}
              to={to}
              end={end}
              tabIndex={isWallet ? -1 : 0}
              onClick={(e) => {
                if (isWallet) e.preventDefault();
              }}
              className={cn(itemClass(isActive), isWallet && "pointer-events-none opacity-50")}
            >
              <Icon className="h-[18px] w-[18px] shrink-0" />
              <span className="flex-1 truncate">{t(labelKey)}</span>
              {isWallet && (
                <span className="rounded bg-warning/10 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-warning">
                  {t("common.comingSoon")}
                </span>
              )}
              {to === "/home/notifications" && unread > 0 && (
                <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#C2410C] px-1 text-xs font-bold leading-none text-white">
                  {unread > 9 ? "9+" : unread}
                </span>
              )}
            </NavLink>
          );
        })}

        <div className="my-3 border-t border-border-subtle" />

        <NavLink to="/home/faqs" className={itemClass(pathname.startsWith("/home/faqs"))}>
          <HelpCircle className="h-[18px] w-[18px] shrink-0" />
          <span className="flex-1 truncate">{t("nav.help")}</span>
        </NavLink>
        <a
          href={RAISE_TICKET_URL}
          target="_blank"
          rel="noopener noreferrer"
          className={itemClass(false)}
        >
          <LifeBuoy className="h-[18px] w-[18px] shrink-0" />
          <span className="flex-1 truncate">{t("nav.support")}</span>
        </a>
        <button
          type="button"
          onClick={() => setLogoutConfirmOpen(true)}
          className={cn(itemClass(false), "w-full text-left hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950/30")}
        >
          <LogOut className="h-[18px] w-[18px] shrink-0" />
          <span className="flex-1 truncate">{t("profile.signOut")}</span>
        </button>
      </nav>

      {/* Tier card */}
      {!isAnveshanUser && approved != null && (
        <div className="m-3 rounded-2xl bg-[#0B3B27] p-3.5 text-[#F1F5EE]">
          <div className="flex items-center justify-between gap-2 text-[13px]">
            <strong className="font-bold">{t("nav.tierLabel", { tier: tierName })}</strong>
            {showPayments && (
              <span className="text-[#C4D6CA]">₹{REWARD_TIERS[tierIdx].reward} / Q</span>
            )}
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/15">
            <div
              className="h-full rounded-full bg-[#F2B544] transition-all duration-700"
              style={{ width: `${progress}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-[#C4D6CA]">
            {nextTier
              ? t("nav.approvalsToNext", {
                  count: nextTier.min - approved,
                  tier: t(`home.${TIER_KEYS[tierIdx + 1]}`),
                })
              : t("nav.topTierReached")}
          </p>
        </div>
      )}

      <SignOutDialog open={logoutConfirmOpen} onOpenChange={setLogoutConfirmOpen} />
    </aside>
  );
}
