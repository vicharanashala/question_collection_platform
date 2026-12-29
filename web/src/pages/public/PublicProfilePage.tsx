/**
 * Public Profile Page — laid out per the Figma "Profile – Web 1" frame:
 *   identity card (avatar, name, stats, tier progress)  |  grid of info cards
 *   (Personal info, Farming, Location, Preferences, Account, Help + Sign out)
 */
import { NewBadge } from "@/components/ui/new-badge";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import {
  authApi,
  leaderboardApi,
  questionApi,
  userApi,
  getErrorMessage,
} from "@/api/client";
import { canAccessPayments } from "@/utils/paymentAccess";
import { Button } from "@/components/ui/button";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { LinkEmailDialog } from "@/components/profile/LinkEmailDialog";
import { LinkEmailButton } from "@/components/profile/LinkEmailButton";
import { VerifiedEmail } from "@/components/profile/VerifiedEmail";
import { DeleteAccountModal } from "@/components/profile/DeleteAccountModal";
import {
  Trophy,
  ChevronRight,
  LogOut,
  Flag,
  ShieldCheck,
  X,
  FileText,
  MessageSquarePlus,
  HelpCircle,
  Moon,
  Sun,
  LifeBuoy,
  RefreshCw,
  Bell,
  Globe,
  CreditCard,
  BadgeCheck,
  Trash2,
} from "lucide-react";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { toast } from "sonner";
import { REWARD_TIERS, categoryLabel } from "@/constants/public";
import { cn, getInitials } from "@/lib/utils";

const FONT_HEADING = "font-['Plus_Jakarta_Sans',system-ui,sans-serif]";
const TIER_KEYS = ["bronze", "silver", "gold"] as const;

function currentTierIndex(approved: number): number {
  for (let i = REWARD_TIERS.length - 1; i >= 0; i--) {
    if (approved >= REWARD_TIERS[i].min) return i;
  }
  return 0;
}

// — Sub-components ———————————————————————————————————

function InfoCard({
  title,
  children,
  className,
}: {
  title: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "md:rounded-2xl md:border md:border-border-subtle md:bg-card md:p-5",
        className,
      )}
    >
      <h2
        className={cn(
          "text-lg font-bold text-foreground max-md:mb-2 max-md:px-1 max-md:text-xs max-md:uppercase max-md:tracking-wide max-md:text-text-secondary",
          FONT_HEADING,
        )}
      >
        {title}
      </h2>
      <div className="max-md:rounded-2xl max-md:border max-md:border-border-subtle max-md:bg-card max-md:px-4 md:mt-2">
        {children}
      </div>
    </section>
  );
}

function InfoRow({
  label,
  value,
  isLast,
}: {
  label: string;
  value: ReactNode;
  isLast?: boolean;
}) {
  if (value == null || value === "") return null;
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-4 py-2.5 text-sm",
        !isLast && "border-b border-border-subtle",
      )}
    >
      <span className="shrink-0 text-text-secondary">{label}</span>
      <span className="min-w-0 truncate text-right font-bold text-foreground">
        {value}
      </span>
    </div>
  );
}

interface LinkRowProps {
  icon: typeof Globe;
  label: string;
  value?: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  badge?: string;
  isLast?: boolean;
  newFeature?: "faq";
}
function LinkRow({
  icon: Icon,
  label,
  value,
  onClick,
  disabled,
  badge,
  isLast,
  newFeature,
}: LinkRowProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex w-full items-center gap-3 py-3 text-left text-sm transition-colors hover:text-primary",
        !isLast && "border-b border-border-subtle",
        disabled && "pointer-events-none",
      )}
    >
      <Icon
        className={cn(
          "h-[18px] w-[18px] shrink-0 text-primary",
          disabled && "opacity-50",
        )}
      />
      <span
        className={cn("font-medium text-foreground", disabled && "opacity-50")}
      >
        {label}
      </span>
      {newFeature && <NewBadge feature={newFeature} />}
      {badge && (
        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
          {badge}
        </span>
      )}
      <span className="flex-1" />
      {value != null && <span className="text-text-secondary">{value}</span>}
      <ChevronRight className="h-4 w-4 shrink-0 text-text-secondary" />
    </button>
  );
}

// — Main page ——————————————————————————————————————————————————————

const em = "\u2014";

export function PublicProfilePage() {
  const { t, i18n } = useTranslation();
  const { user, logout, updateUser } = useAuth();
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();

  const showPayments = canAccessPayments(user);
  const [totalApproved, setTotalApproved] = useState<number>(0);
  const [totalQuestions, setTotalQuestions] = useState<number>(0);
  const [rank, setRank] = useState<number | null>(null);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [refreshingAnveshan, setRefreshingAnveshan] = useState(false);
  const [languageOpen, setLanguageOpen] = useState(false);
  const [linkEmailOpen, setLinkEmailOpen] = useState(false);
  const [deleteAccountOpen, setDeleteAccountOpen] = useState(false);

  const fetchStats = useCallback(async () => {
    const [statsRes, listRes, boardRes] = await Promise.allSettled([
      questionApi.getMyStats(),
      questionApi.listMyQuestions({ limit: 1 }),
      leaderboardApi.getLeaderboard({ limit: 1 }),
    ]);
    setTotalApproved(
      statsRes.status === "fulfilled" ? (statsRes.value.totalApproved ?? 0) : 0,
    );
    setTotalQuestions(
      listRes.status === "fulfilled" ? (listRes.value.total ?? 0) : 0,
    );
    setRank(
      boardRes.status === "fulfilled"
        ? (boardRes.value.userRank ?? null)
        : null,
    );
  }, []);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  if (!user) return null;

  const initials = getInitials(user.name || "", user.mobileNumber);
  const approved = totalApproved ?? 0;
  const tierIdx = currentTierIndex(approved);
  const nextTierIdx = tierIdx < REWARD_TIERS.length - 1 ? tierIdx + 1 : null;
  const remaining =
    nextTierIdx != null
      ? Math.max(0, REWARD_TIERS[nextTierIdx].min - approved)
      : 0;
  const progress =
    nextTierIdx != null
      ? Math.min(
          Math.max(
            (approved - REWARD_TIERS[tierIdx].min) /
              (REWARD_TIERS[nextTierIdx].min - REWARD_TIERS[tierIdx].min),
            0,
          ),
          1,
        )
      : 1;

  const cat = user.category;
  const isAnveshanUser = !!user.isAnveshanUser;
  const isVerified = user.verificationStatus === "verified";
  const memberSince = user.createdAt
    ? new Date(user.createdAt).toLocaleDateString("en-IN", {
        month: "short",
        year: "numeric",
      })
    : null;
  const subtitleParts = [
    cat ? categoryLabel(t, cat) : null,
    memberSince ? t("profileUi.memberSince", { date: memberSince }) : null,
  ].filter(Boolean);
  const contactParts = [user.mobileNumber, user.email].filter(Boolean);
  const langLabel = (i18n.resolvedLanguage || i18n.language || "en")
    .split("-")[0]
    .toUpperCase();

  const handleRefreshAnveshan = async () => {
    if (refreshingAnveshan) return;
    setRefreshingAnveshan(true);
    try {
      const { updatedFields } = await userApi.refreshFromAnveshan();
      if (updatedFields.length > 0) {
        const { user: fresh } = await authApi.me();
        updateUser({ ...fresh });
        toast.success(t("publicProfilePage.profileUpdatedFromAnveshan"));
      } else {
        toast.success(t("publicProfilePage.yourProfileIsAlready"));
      }
    } catch (e) {
      toast.error(getErrorMessage(e, "Could not refresh from Anveshan"));
    } finally {
      setRefreshingAnveshan(false);
    }
  };

  const contactAdmin = () => {
    const email = (
      (import.meta as any).env?.VITE_SUPPORT_EMAIL as string | undefined
    )?.trim();
    if (!email) {
      toast.error(t("publicProfilePage.supportEmailNotConfigured"));
      return;
    }
    window.location.href = `mailto:${email}?subject=${encodeURIComponent("AnnaDatha Support")}`;
  };

  const handleLogout = () => {
    setLogoutOpen(false);
    logout();
    navigate("/login", { replace: true });
  };

  const hasLocation = !!(
    user.state ||
    user.district ||
    user.block ||
    user.village ||
    user.kvk
  );
  const showFarming =
    (cat === "farmer" || cat === "volunteer") &&
    !!(user.farmerIdNumber || user.farmSize || user.cropType || user.season);
  const showEducation =
    cat === "student" &&
    !!(user.courseName || user.collegeName || user.universityName);
  const isOrg = cat === "fpo" || cat === "ngo" || cat === "volunteer";
  const showOrg =
    isOrg &&
    !!(
      user.organizationName ||
      user.organisationType ||
      user.organizationRole ||
      user.numberOfFarmers != null
    );
  const showOrgLoc =
    isOrg &&
    !!(
      (user.organizationState && user.organizationState.length > 0) ||
      user.organizationDistrict ||
      user.organizationBlock ||
      user.organizationVillage
    );

  return (
    <div className="mx-auto max-w-6xl pb-6">
      <div className="grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start">
        {/* ── Identity card ── */}
        <section className="rounded-2xl border border-border-subtle bg-card p-4 md:p-6">
          <div className="flex items-center gap-3 md:flex-col md:gap-0 md:text-center">
            <div
              className={cn(
                "flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#0B3B27] text-xl font-bold text-[#F2B544] md:h-24 md:w-24 md:text-4xl",
                FONT_HEADING,
              )}
            >
              {initials}
            </div>
            <div className="min-w-0 md:contents">
              <h2
                className={cn(
                  "flex items-center gap-2 text-lg font-bold leading-tight text-foreground md:mt-3 md:text-[26px]",
                  FONT_HEADING,
                )}
              >
                <span className="truncate">{user.name || em}</span>
                {isVerified && (
                  <BadgeCheck
                    className="h-5 w-5 shrink-0 text-primary"
                    aria-label={t("status.verified")}
                  />
                )}
              </h2>
              {subtitleParts.length > 0 && (
                <p className="mt-1 text-sm text-text-secondary">
                  {subtitleParts.join(" · ")}
                </p>
              )}
              {contactParts.length > 0 && (
                <p className="text-sm text-text-secondary">
                  {contactParts.join(" · ")}
                </p>
              )}
              {!user.email && (
                <div className="mt-2">
                  <LinkEmailButton onClick={() => setLinkEmailOpen(true)} />
                </div>
              )}
            </div>
          </div>

          {!isAnveshanUser && (
            <div className="mt-5 grid grid-cols-3 border-t border-border-subtle pt-4 text-center">
              {[
                { v: String(totalQuestions), l: t("profile.questions") },
                { v: String(approved), l: t("profileUi.approved") },
                { v: rank == null ? em : `#${rank}`, l: t("profileUi.rank") },
              ].map((s) => (
                <div key={s.l}>
                  <p
                    className={cn(
                      "text-[26px] font-bold leading-none text-foreground",
                      FONT_HEADING,
                    )}
                  >
                    {s.v}
                  </p>
                  <p className="mt-1.5 text-[13px] text-text-secondary">
                    {s.l}
                  </p>
                </div>
              ))}
            </div>
          )}

          {!isAnveshanUser && (
            <div className="mt-4 rounded-xl bg-[#F6F5EF] p-3 dark:bg-surface-variant/40 md:mt-5 md:rounded-none md:border-t md:border-border-subtle md:bg-transparent md:px-0 md:pb-0 md:pt-4 md:dark:bg-transparent">
              <div className="flex items-center justify-between text-sm">
                <span className="font-bold text-foreground">
                  {t(`home.${TIER_KEYS[tierIdx]}`)} {t("profileUi.tier")}
                </span>
                <span className="text-text-secondary">
                  {nextTierIdx != null
                    ? t("profileUi.moreToTier", {
                        count: remaining,
                        tier: t(`home.${TIER_KEYS[nextTierIdx]}`),
                      })
                    : t("profile.maxTierReached")}
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#EFEDE4] dark:bg-surface-variant">
                <div
                  className="h-full rounded-full bg-primary transition-all"
                  style={{ width: `${Math.round(progress * 100)}%` }}
                />
              </div>
            </div>
          )}

          {isAnveshanUser && (
            <Button
              variant="outline"
              onClick={handleRefreshAnveshan}
              disabled={refreshingAnveshan}
              className="mt-5 h-11 w-full rounded-xl font-bold"
            >
              <RefreshCw
                className={cn(
                  "mr-2 h-4 w-4",
                  refreshingAnveshan && "animate-spin",
                )}
                aria-hidden="true"
              />
              {refreshingAnveshan
                ? t("publicProfilePage.refreshing")
                : t("publicProfilePage.refreshFromAnveshan")}
            </Button>
          )}
        </section>

        {/* ── Info cards ── */}
        <div className="grid gap-5 md:grid-cols-2">
          <InfoCard title={t("profile.personalInfo")}>
            <InfoRow
              label={t("profile.age")}
              value={user.age != null ? String(user.age) : null}
            />
            <InfoRow
              label={t("profile.gender")}
              value={
                user.gender ? (
                  <span className="capitalize">{user.gender}</span>
                ) : null
              }
            />
            <InfoRow
              label={t("profile.category")}
              value={cat ? categoryLabel(t, cat) : null}
            />
            <InfoRow
              label="Email"
              value={user.email ? <VerifiedEmail email={user.email} /> : null}
              isLast
            />
            {!user.age && !user.gender && !cat && !user.email && (
              <p className="py-3 text-sm text-text-secondary">
                {t("publicProfilePage.noPersonalInfoSet")}
              </p>
            )}
          </InfoCard>

          {showFarming && (
            <InfoCard
              title={
                cat === "volunteer"
                  ? t("publicProfilePage.agricultureFocus")
                  : t("profile.farming")
              }
            >
              {cat === "farmer" && (
                <InfoRow
                  label="Farmer ID"
                  value={
                    user.farmerIdNumber ? (
                      <span className="font-mono">{user.farmerIdNumber}</span>
                    ) : null
                  }
                />
              )}
              <InfoRow label={t("profile.crop")} value={user.cropType} />
              {cat === "farmer" && (
                <InfoRow
                  label={t("profile.farmSize")}
                  value={
                    user.farmSize
                      ? `${user.farmSize} ${t("profile.acres")}`
                      : null
                  }
                />
              )}
              <InfoRow label={t("profile.season")} value={user.season} isLast />
            </InfoCard>
          )}

          {hasLocation && (
            <InfoCard title={t("profile.location")}>
              <InfoRow label={t("profile.state")} value={user.state} />
              <InfoRow label={t("profile.district")} value={user.district} />
              <InfoRow label={t("profile.block")} value={user.block} />
              <InfoRow label={t("profile.village")} value={user.village} />
              <InfoRow label={t("profile.kvk")} value={user.kvk} isLast />
            </InfoCard>
          )}

          {showEducation && (
            <InfoCard title={t("profile.education")}>
              <InfoRow label={t("profile.course")} value={user.courseName} />
              <InfoRow label={t("profile.college")} value={user.collegeName} />
              <InfoRow
                label={t("profile.university")}
                value={user.universityName}
                isLast
              />
            </InfoCard>
          )}

          {showOrg && (
            <InfoCard title={t("profile.organisationDetails")}>
              <InfoRow
                label={t("profile.orgName")}
                value={user.organizationName}
              />
              <InfoRow
                label={t("profile.orgType")}
                value={user.organisationType}
              />
              <InfoRow
                label={t("profile.orgRole")}
                value={user.organizationRole}
              />
              <InfoRow
                label={t("profile.members")}
                value={
                  user.numberOfFarmers != null
                    ? String(user.numberOfFarmers)
                    : null
                }
                isLast
              />
            </InfoCard>
          )}

          {showOrgLoc && (
            <InfoCard title={t("profile.organisationLocation")}>
              <InfoRow
                label={t("profile.state")}
                value={user.organizationState?.join(", ")}
              />
              <InfoRow
                label={t("profile.district")}
                value={user.organizationDistrict}
              />
              <InfoRow
                label={t("profile.block")}
                value={user.organizationBlock}
              />
              <InfoRow
                label={t("profile.village")}
                value={user.organizationVillage}
                isLast
              />
            </InfoCard>
          )}

          <div className="hidden md:contents">
            <InfoCard title={t("profile.preferences")}>
              <LinkRow
                icon={Globe}
                label={t("profileUi.language")}
                value={langLabel}
                onClick={() => setLanguageOpen(true)}
              />
              <LinkRow
                icon={Bell}
                label={t("nav.notifications")}
                onClick={() => navigate("/home/notifications")}
                isLast
              />
            </InfoCard>

            <InfoCard title={t("profile.account")}>
              {showPayments && (
                <LinkRow
                  icon={CreditCard}
                  label={t("profile.paymentMethods")}
                  onClick={() => navigate("/home/payment-methods")}
                />
              )}
              <LinkRow
                icon={FileText}
                label={t("profile.termsOfService")}
                onClick={() => navigate("/home/terms")}
              />
              <LinkRow
                icon={ShieldCheck}
                label={t("profile.privacyPolicy")}
                onClick={() => navigate("/home/privacy")}
                isLast
              />
            </InfoCard>

            <InfoCard title={t("profileUi.help")}>
              <LinkRow
                icon={HelpCircle}
                label={t("profileUi.helpFaqs")}
                onClick={() => navigate("/home/faqs")}
                newFeature="faq"
              />
              <LinkRow
                icon={LifeBuoy}
                label={t("profileUi.supportTickets")}
                onClick={() => navigate("/home/reports")}
              />
              <LinkRow
                icon={Flag}
                label={t("report.title")}
                onClick={() => navigate("/home/reports")}
              />
              <LinkRow
                icon={MessageSquarePlus}
                label={t("profile.contactAdmin")}
                isLast
                onClick={contactAdmin}
              />
              <button
                type="button"
                onClick={() => setLogoutOpen(true)}
                className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#F0C9C3] bg-card text-sm font-bold text-[#B42318] transition-colors hover:bg-[#FCE4E1]/50 dark:border-rose-900/60 dark:text-rose-300 dark:hover:bg-rose-950/30"
              >
                <LogOut className="h-4 w-4" />
                {t("profile.signOut")}
              </button>
              <button
                type="button"
                onClick={() => setDeleteAccountOpen(true)}
                className="mt-2 flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-border-subtle bg-surface text-xs font-semibold text-rose-600 transition-colors hover:border-rose-300 hover:bg-rose-50/70 dark:text-rose-400 dark:hover:border-rose-900 dark:hover:bg-rose-950/25"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Account
              </button>
            </InfoCard>
          </div>

          <div className="space-y-5 md:hidden">
            <InfoCard title={t("profile.account")}>
              {showPayments && (
                <LinkRow
                  icon={CreditCard}
                  label={t("profile.paymentMethods")}
                  onClick={() => navigate("/home/payment-methods")}
                />
              )}
              <LinkRow
                icon={Globe}
                label={t("profileUi.language")}
                value={langLabel}
                onClick={() => setLanguageOpen(true)}
              />
              {!isAnveshanUser && (
                <LinkRow
                  icon={Bell}
                  label={t("nav.notifications")}
                  onClick={() => navigate("/home/notifications")}
                />
              )}
              {!isAnveshanUser && (
                <LinkRow
                  icon={Trophy}
                  label={t("leaderboard.title")}
                  onClick={() => navigate("/home/leaderboard")}
                />
              )}
              <LinkRow
                icon={theme === "dark" ? Sun : Moon}
                label={t("profile.theme")}
                value={
                  theme === "dark"
                    ? t("profile.themeDark")
                    : t("profile.themeLight")
                }
                onClick={toggleTheme}
                isLast
              />
            </InfoCard>
            <InfoCard title={t("nav.support")}>
              <LinkRow
                icon={HelpCircle}
                label={t("profileUi.helpFaqs")}
                onClick={() => navigate("/home/faqs")}
                newFeature="faq"
              />
              <LinkRow
                icon={LifeBuoy}
                label={t("profileUi.supportTickets")}
                onClick={() => navigate("/home/reports")}
              />
              <LinkRow
                icon={MessageSquarePlus}
                label={t("profile.contactAdmin")}
                onClick={contactAdmin}
              />
              <LinkRow
                icon={FileText}
                label={t("profile.termsOfService")}
                onClick={() => navigate("/home/terms")}
              />
              <LinkRow
                icon={ShieldCheck}
                label={t("profile.privacyPolicy")}
                onClick={() => navigate("/home/privacy")}
                isLast
              />
            </InfoCard>
            <button
              type="button"
              onClick={() => setLogoutOpen(true)}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-[#F0C9C3] bg-card text-sm font-bold text-[#B42318] dark:border-rose-900/60 dark:text-rose-300"
            >
              <LogOut className="h-4 w-4" />
              {t("profile.signOut")}
            </button>
            <button
              type="button"
              onClick={() => setDeleteAccountOpen(true)}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl border border-border-subtle bg-surface text-xs font-semibold text-rose-600 transition-colors hover:border-rose-300 hover:bg-rose-50/70 dark:text-rose-400 dark:hover:border-rose-900 dark:hover:bg-rose-950/25"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete Account
            </button>
          </div>
        </div>
      </div>

      <LanguageSwitcher
        open={languageOpen}
        onClose={() => setLanguageOpen(false)}
      />

      {/* ── Logout dialog ── */}
      <Dialog open={logoutOpen} onOpenChange={setLogoutOpen}>
        <DialogContent
          hideCloseButton
          className="gap-0 overflow-hidden p-0 sm:max-w-md"
        >
          <div className="flex flex-col items-center gap-3 bg-gradient-to-b from-rose-50 to-white px-6 pt-6 pb-5 dark:from-rose-950/40 dark:to-surface">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-rose-100 dark:bg-rose-900/50">
              <LogOut className="h-6 w-6 text-rose-600 dark:text-rose-400" />
            </div>
            <DialogTitle className="text-center text-lg font-bold text-foreground sm:text-xl">
              {t("profile.signOut")}?
            </DialogTitle>
            <p className="text-center text-sm text-text-secondary">
              {t("profile.signOutConfirm")}
            </p>
          </div>
          <div className="flex flex-col gap-2 px-6 pb-6 pt-1 sm:flex-row sm:pt-2">
            <Button
              variant="outline"
              onClick={() => setLogoutOpen(false)}
              className="flex-1 justify-center"
            >
              {t("editProfile.cancel")}
            </Button>
            <Button
              variant="destructive"
              onClick={handleLogout}
              className="flex-1 justify-center gap-2"
            >
              <LogOut className="h-4 w-4" />
              {t("profile.signOutAction")}
            </Button>
          </div>
          <DialogPrimitive.Close className="absolute right-3 top-3 rounded-sm opacity-60 transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-focus sm:right-4 sm:top-4">
            <X className="h-4 w-4 text-text-tertiary" />
            <span className="sr-only">{t("common.close")}</span>
          </DialogPrimitive.Close>
        </DialogContent>
      </Dialog>

      <LinkEmailDialog
        open={linkEmailOpen}
        onOpenChange={setLinkEmailOpen}
        onLinked={(email) => updateUser({ email })}
      />

      <DeleteAccountModal
        open={deleteAccountOpen}
        onOpenChange={setDeleteAccountOpen}
        onDeleted={() => {
          logout();
          navigate("/login", { replace: true });
        }}
      />
    </div>
  );
}
