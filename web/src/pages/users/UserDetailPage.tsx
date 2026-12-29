import { useState, useEffect, useMemo } from "react";
import { TesterTag } from "@/components/TesterTag";
import { ChangeRoleButton } from "@/components/ChangeRoleButton";
import { StudentIdVerificationCard } from "@/components/users/StudentIdVerificationCard";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { adminApi, getErrorMessage, cache } from "@/api/client";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { UserDetailSkeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DataTable,
  CardView,
  ViewToggle,
  type ColumnDef,
} from "@/components/DataTable";
import { cn, formatDate, formatDateTime, getInitials } from "@/lib/utils";
import {
  ArrowLeft,
  Ban,
  PauseCircle,
  PlayCircle,
  CheckCircle,
  ShieldCheck,
  MapPin,
  Phone,
  Calendar,
  MessageSquare,
  Clock,
  FileText,
  Image,
  ChevronDown,
  Wallet,
  CreditCard,
  Building2,
  Smartphone,
  Leaf,
  Trash2,
  LogOut,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import type {
  User as UserType,
  Question,
  QuestionStatus,
  VerificationDocumentResponse,
  PaymentDetail,
} from "@/types";
import { useTranslation } from 'react-i18next';

interface UserSession {
  isActive: boolean;
  lastActivityAt: string | null;
  browser: string | null;
  os: string | null;
  device: string | null;
}

const OTHER_REJECTION_REASON = "__other__";

const PROFILE_REJECTION_REASONS = [
  "Farmer ID card photo is blurry or unreadable",
  "Entered Farmer ID number or name does not match Farmer ID card",
  "Farmer ID card is cropped, missing details, or appears invalid",
  "Student ID card photo is blurry or unreadable",
  "Profile details (name, college, or course) do not match Student ID card",
  "Student ID card is cropped, missing details, or appears expired/invalid",
  "Incomplete or inaccurate personal details",
  "Invalid or mismatched location details (State / District / Block / Village)",
  "Missing or invalid KVK / crop information",
  "Invalid or incomplete organization / college details",
  "Duplicate or suspicious account",
];

// ─── Status badge helpers ──────────────────────────────────────────────────────

function VerificationBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    verified: { label: "Verified", cls: "bg-emerald-500 text-white" },
    pending: { label: "Pending Review", cls: "bg-amber-500 text-white" },
    manual_review: { label: "Manual Review", cls: "bg-blue-500 text-white" },
    rejected: { label: "Rejected", cls: "bg-rose-600 text-white" },
    suspended: { label: "Suspended", cls: "bg-amber-500 text-white" },
    banned: { label: "Banned", cls: "bg-red-600 text-white" },
  };
  const { label, cls } = map[status] ?? { label: status, cls: "bg-muted" };
  return (
    <span
      className={cn(
        "inline-block rounded-full px-2.5 py-0.5 text-[11px] sm:text-xs font-semibold capitalize",
        cls,
      )}
    >
      {label}
    </span>
  );
}

function QuestionStatusBadge({ status }: { status: QuestionStatus }) {
  const map: Record<
    QuestionStatus,
    { label: string; dot: string; cls: string }
  > = {
    pending: { label: "Pending", dot: "bg-amber-500", cls: "text-amber-600" },

    held: { label: "Held", dot: "bg-orange-400", cls: "text-orange-500" },
    approved: {
      label: "Approved",
      dot: "bg-emerald-500",
      cls: "text-emerald-600",
    },
    rejected: { label: "Rejected", dot: "bg-red-600", cls: "text-red-600" },
    moved_to_final: {
      label: "Published",
      dot: "bg-purple-500",
      cls: "text-purple-500",
    },
  };
  const { label, dot, cls } = map[status] ?? {
    label: status,
    dot: "bg-muted",
    cls: "text-muted-foreground",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-[11px] sm:text-[11px] sm:text-xs font-medium",
        cls,
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", dot)} />
      {label}
    </span>
  );
}

function PaymentStatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; dot: string; cls: string }> = {
    pending: { label: "Pending", dot: "bg-amber-500", cls: "text-amber-600" },
    in_progress: {
      label: "In Progress",
      dot: "bg-blue-500",
      cls: "text-blue-600",
    },
    verified: {
      label: "Verified",
      dot: "bg-emerald-500",
      cls: "text-emerald-600",
    },
    failed: { label: "Failed", dot: "bg-red-600", cls: "text-red-600" },
  };
  const { label, dot, cls } = map[status] ?? {
    label: status,
    dot: "bg-muted",
    cls: "text-muted-foreground",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-medium",
        cls,
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", dot)} />
      {label}
    </span>
  );
}

// ─── Stats strip ───────────────────────────────────────────────────────────────

function StatsStrip({ questions }: { questions: Question[] }) {
  const counts = useMemo(
    () => ({
      total: questions.length,
      approved: questions.filter((q) => q.status === "approved").length,
      rejected: questions.filter((q) => q.status === "rejected").length,
      pending: questions.filter((q) => ["pending", "held"].includes(q.status))
        .length,
    }),
    [questions],
  );

  const items = [
    {
      label: "Total Questions",
      value: counts.total,
      icon: FileText,
      bg: "bg-blue-50 dark:bg-blue-950/40",
      text: "text-blue-600 dark:text-blue-400",
    },
    {
      label: "Approved",
      value: counts.approved,
      icon: CheckCircle,
      bg: "bg-emerald-50 dark:bg-emerald-950/40",
      text: "text-emerald-600 dark:text-emerald-400",
    },
    {
      label: "Pending",
      value: counts.pending,
      icon: Clock,
      bg: "bg-amber-50 dark:bg-amber-950/40",
      text: "text-amber-600 dark:text-amber-400",
    },
    {
      label: "Rejected",
      value: counts.rejected,
      icon: Ban,
      bg: "bg-red-50 dark:bg-red-950/40",
      text: "text-red-600 dark:text-red-400",
    },
  ];

  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      {items.map(({ label, value, icon: Icon, bg, text }) => (
        <Card key={label} className={cn("border-0", bg)}>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-[11px] sm:text-[11px] sm:text-xs font-medium text-muted-foreground">
                {label}
              </p>
              <p
                className={cn("mt-1 text-xl sm:text-2xl font-extrabold", text)}
              >
                {value}
              </p>
            </div>
            <Icon className={cn("h-6 w-6 opacity-60", text)} />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

// ─── Questions table columns ───────────────────────────────────────────────────

function buildQuestionColumns(): ColumnDef<Question>[] {
  return [
    {
      key: "questionText",
      header: "Question",
      width: "280px",
      sortable: false,
      render: (q) => (
        <span className="text-xs sm:text-xs sm:text-sm text-foreground line-clamp-2 leading-relaxed">
          {q.questionText}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      width: "120px",
      sortable: false,
      render: (q) => <QuestionStatusBadge status={q.status} />,
    },
    {
      key: "domains",
      header: "Category",
      width: "180px",
      sortable: false,
      filterable: true,
      filterOptions: [], // derived from data
      render: (q) => (
        <span className="text-[11px] sm:text-[11px] sm:text-xs text-muted-foreground bg-muted px-1.5 py-0.5 rounded capitalize">
          {(q.domains ?? []).join(", ") || "-"}
        </span>
      ),
    },
    {
      key: "season",
      header: "Season",
      width: "90px",
      sortable: false,
      filterable: true,
      filterOptions: [],
      render: (q) => (
        <span className="text-[11px] sm:text-[11px] sm:text-xs text-muted-foreground capitalize">
          {q.season || "-"}
        </span>
      ),
    },
    {
      key: "cropType",
      header: "Crop",
      width: "100px",
      sortable: false,
      render: (q) => (
        <span className="text-[11px] sm:text-[11px] sm:text-xs text-muted-foreground capitalize">
          {q.cropType || "-"}
        </span>
      ),
    },
    {
      key: "submittedAt",
      header: "Submitted",
      width: "110px",
      sortable: true,
      render: (q) => (
        <span className="text-[11px] sm:text-[11px] sm:text-xs text-muted-foreground">
          {formatDate(q.submittedAt) ?? "-"}
        </span>
      ),
    },
    {
      key: "mediaUrls",
      header: "Media",
      width: "80px",
      render: (q) =>
        q.mediaUrls && q.mediaUrls.length > 0 ? (
          <a
            href={q.mediaUrls[0]}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-[11px] sm:text-[11px] sm:text-xs text-blue-600 hover:underline"
            onClick={(e) => e.stopPropagation()}
          >
            <Image className="h-3 w-3" />
            {q.mediaUrls.length > 1 ? `${q.mediaUrls.length}` : ""}
          </a>
        ) : (
          <span className="text-[11px] sm:text-[11px] sm:text-xs text-muted-foreground">
            -
          </span>
        ),
    },
  ];
}

function buildQuestionCardColumns(): ColumnDef<Question>[] {
  return [
    {
      key: "questionText",
      header: "Question",
      render: (q) => (
        <span className="text-xs sm:text-xs sm:text-sm font-medium text-foreground line-clamp-2">
          {q.questionText}
        </span>
      ),
    },
    {
      key: "submittedAt",
      header: "Submitted",
      render: (q) => (
        <span className="text-[11px] sm:text-[11px] sm:text-xs text-muted-foreground">
          {formatDate(q.submittedAt) ?? "-"}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (q) => <QuestionStatusBadge status={q.status} />,
    },
    {
      key: "domains",
      header: "Category",
      render: (q) => (
        <span className="text-[11px] sm:text-[11px] sm:text-xs bg-muted text-muted-foreground px-1.5 py-0.5 rounded capitalize">
          {(q.domains ?? []).join(", ") || "-"}
        </span>
      ),
    },

    {
      key: "season",
      header: "Season",
      render: (q) => (
        <span className="text-[11px] sm:text-[11px] sm:text-xs text-muted-foreground capitalize">
          {q.season || "-"}
        </span>
      ),
    },
    {
      key: "cropType",
      header: "Crop",
      render: (q) => (
        <span className="text-[11px] sm:text-[11px] sm:text-xs text-muted-foreground capitalize">
          {q.cropType || "-"}
        </span>
      ),
    },
  ];
}

// ─── Account detail rows ───────────────────────────────────────────────────────

interface DetailRowProps {
  label: string;
  value: React.ReactNode;
}
function DetailRow({ label, value }: DetailRowProps) {
  return (
    <div className="flex items-center justify-between py-2.5 border-b border-border/60 last:border-0">
      <span className="text-[11px] sm:text-[11px] sm:text-xs text-muted-foreground">
        {label}
      </span>
      <span className="text-[11px] sm:text-[11px] sm:text-xs font-medium text-foreground text-right max-w-[180px] truncate capitalize">
        {value}
      </span>
    </div>
  );
}

// ─── Main page ─────────────────────────────────────────────────────────────────

export function UserDetailPage() {
  const { t } = useTranslation();
  const { userId } = useParams<{ userId: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user: currentUser } = useAuth();
  const isSuperAdmin = currentUser?.role === "super_admin";
  const isAdminOrSuperAdmin =
    currentUser?.role === "admin" || currentUser?.role === "super_admin";

  const [user, setUser] = useState<UserType | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [paymentDetails, setPaymentDetails] = useState<PaymentDetail[]>([]);
  const [crops, setCrops] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);

  const [accountCollapsed, setAccountCollapsed] = useState(true);
  const [cropsCollapsed, setCropsCollapsed] = useState(true);
  const [paymentCollapsed, setPaymentCollapsed] = useState(false);
  const [suspendModalOpen, setSuspendModalOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");

  const [session, setSession] = useState<UserSession | null>(null);
  const [revokeModalOpen, setRevokeModalOpen] = useState(false);

  const isDeleted = !!user?.isDeleted;

  const [suspendAction, setSuspendAction] = useState<"suspend" | "ban">(
    "suspend",
  );
  const [suspendReason, setSuspendReason] = useState("");
  const [suspendUntil, setSuspendUntil] = useState("");

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState<"unsuspend" | "unban">(
    "unsuspend",
  );
  const [verifyModalOpen, setVerifyModalOpen] = useState(false);
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [rejectReasonPreset, setRejectReasonPreset] = useState("");
  const [rejectRemarks, setRejectRemarks] = useState("");
  const [rejectError, setRejectError] = useState("");
  const [verificationDoc, setVerificationDoc] =
    useState<VerificationDocumentResponse | null>(null);
  const [loadingVerificationDoc, setLoadingVerificationDoc] = useState(false);

  // Questions view state
  const [qView, setQView] = useState<"table" | "card">("table");
  const [qSearch, setQSearch] = useState("");
  const [qPage, setQPage] = useState(1);
  const Q_PAGE_SIZE = 10;
  const Q_CARD_PAGE_SIZE = 9;

  const tableColumns = useMemo(() => buildQuestionColumns(), []);
  const cardColumns = useMemo(() => buildQuestionCardColumns(), []);

  // Filtered + paginated questions
  const filteredQuestions = useMemo(() => {
    if (!qSearch.trim()) return questions;
    const term = qSearch.toLowerCase();
    return questions.filter(
      (q) =>
        q.questionText.toLowerCase().includes(term) ||
        (q.domains ?? []).join(" ").toLowerCase().includes(term) ||
        q.cropType.toLowerCase().includes(term) ||
        q.status.includes(term),
    );
  }, [questions, qSearch]);

  const activePageSize = qView === "card" ? Q_CARD_PAGE_SIZE : Q_PAGE_SIZE;
  const totalPages = Math.max(
    1,
    Math.ceil(filteredQuestions.length / activePageSize),
  );
  const paginatedQuestions = useMemo(
    () =>
      filteredQuestions.slice(
        (qPage - 1) * activePageSize,
        qPage * activePageSize,
      ),
    [filteredQuestions, qPage, activePageSize],
  );

  async function loadSession() {
    if (!userId || !isSuperAdmin) return;
    try {
      setSession(await adminApi.getUserSession(userId));
    } catch {
      setSession(null); // no badge or button if the lookup fails
    }
  }

  useEffect(() => {
    loadSession();
  }, [userId, isSuperAdmin]);

  async function loadVerificationDoc() {
    if (!userId || !isSuperAdmin) return;
    setLoadingVerificationDoc(true);
    try {
      const doc = await adminApi.getUserVerificationDocument(userId);
      setVerificationDoc(doc);
    } catch {
      setVerificationDoc(null);
    } finally {
      setLoadingVerificationDoc(false);
    }
  }

  useEffect(() => {
    if (
      isSuperAdmin &&
      (user?.category === "student" || user?.category === "farmer") &&
      userId
    ) {
      void loadVerificationDoc();
    } else {
      setVerificationDoc(null);
    }
  }, [
    userId,
    isSuperAdmin,
    user?.category,
    user?.studentIdCardUploadedAt,
    user?.farmerIdCardUploadedAt,
  ]);

  async function handleRevokeSession() {
    if (!userId) return;
    setActionLoading(true);
    try {
      const res = await adminApi.revokeUserSession(userId);
      toast.success(
        res.revoked ? "User logged out" : "User had no active session",
      );
      setRevokeModalOpen(false);
      setSession((s) =>
        s ? { ...s, isActive: false, lastActivityAt: null } : s,
      );
    } catch (e) {
      toast.error(getErrorMessage(e, "Failed to log out user"));
    } finally {
      setActionLoading(false);
    }
  }

  // Centralized user refetch — bust the user detail cache so fresh data always loads
  async function refreshUser() {
    cache.invalidate(`/admin/users/${userId}`);
    try {
      const r = await adminApi.getUserDetail(userId);
      setUser(r.user as UserType);
      setQuestions(r.questions as Question[]);
      setPaymentDetails((r as any).paymentDetails ?? []);
      setCrops((r.user as any)?.crops ?? []);
    } catch {
      setTimeout(async () => {
        try {
          const r = await adminApi.getUserDetail(userId);
          setUser(r.user as UserType);
          setQuestions(r.questions as Question[]);
        } catch {
          /* give up */
        }
      }, 500);
    }
  }

  useEffect(() => {
    if (!userId) return;
    setLoading(true);
    refreshUser()
      .catch((e) => toast.error(getErrorMessage(e, "Failed to load user")))
      .finally(() => setLoading(false));
  }, [userId]);

  // Anveshan users have their own review page; ?classic=1 opens this account page instead.
  useEffect(() => {
    if (user?.isAnveshanUser && !searchParams.has("classic"))
      navigate(`/users/${user.id}/anveshan`, { replace: true });
  }, [user, searchParams, navigate]);

  // Reset page when search changes
  useEffect(() => {
    setQPage(1);
  }, [qSearch]);

  const isSuspended = user?.verificationStatus === "suspended";
  const isBanned = user?.verificationStatus === "banned";
  const isLocked = isSuspended || isBanned;
  const isPending = user?.verificationStatus === "pending";
  const isRejected = user?.verificationStatus === "rejected";
  const canReviewProfile =
    isAdminOrSuperAdmin &&
    user?.role !== "super_admin" &&
    !isDeleted &&
    !isLocked;

  async function handleVerify() {
    if (!userId) return;
    setActionLoading(true);
    try {
      await adminApi.verifyUser(userId);
      toast.success(t('userDetailPage.userVerified'));
      setVerifyModalOpen(false);
      const r = await adminApi.getUserDetail(userId);
      setUser(r.user as UserType);
    } catch (e) {
      toast.error(getErrorMessage(e, "Failed to verify user"));
    } finally {
      setActionLoading(false);
    }
  }

  async function handleReject() {
    if (!userId) return;
    if (!rejectReasonPreset) {
      setRejectError("Please select a rejection reason.");
      return;
    }
    const remarks = rejectRemarks.trim();
    if (rejectReasonPreset === OTHER_REJECTION_REASON && remarks.length < 3) {
      setRejectError("Please enter custom remarks (at least 3 characters).");
      return;
    }
    const combinedReason =
      rejectReasonPreset === OTHER_REJECTION_REASON
        ? remarks
        : remarks
          ? `${rejectReasonPreset} — ${remarks}`
          : rejectReasonPreset;
    if (combinedReason.length > 500) {
      setRejectError("Combined rejection reason and remarks must be 500 characters or fewer.");
      return;
    }
    setRejectError("");
    setActionLoading(true);
    try {
      await adminApi.rejectUser(userId, combinedReason);
      toast.success("User profile rejected");
      setRejectModalOpen(false);
      setRejectReasonPreset("");
      setRejectRemarks("");
      await refreshUser();
    } catch (e) {
      toast.error(getErrorMessage(e, "Failed to reject user profile"));
    } finally {
      setActionLoading(false);
    }
  }

  // async function handleDelete() {
  //   if (!userId) return;
  //   setActionLoading(true);
  //   try {
  //     const res = await adminApi.deleteUser(userId);
  //     toast.success(res.message ?? "User deleted");
  //     cache.invalidate(`/admin/users/${userId}`);
  //     setDeleteModalOpen(false);
  //   } catch (e) {
  //     // Shows backend messages like "User has pending or processing withdrawals..."
  //     toast.error(getErrorMessage(e, "Failed to delete user"));
  //   } finally {
  //     setActionLoading(false);
  //   }
  // }

  async function handleDelete() {
    if (!userId) return;
    setActionLoading(true);
    try {
      const res = await adminApi.deleteUser(userId);
      toast.success(res.message ?? "User permanently anonymised");
      setDeleteModalOpen(false);
      await refreshUser(); // reload so isDeleted becomes true
    } catch (e) {
      toast.error(getErrorMessage(e, "Failed to delete user"));
    } finally {
      setActionLoading(false);
    }
  }

  // Compute which fields are missing / incomplete before verification
  const missingFields = useMemo(() => {
    if (!user) return [];
    const missing: string[] = [];
    if (!user.name || user.name.trim().length < 2)
      missing.push("Name (missing or too short)");
    if (!user.category) missing.push("Category");
    // Block, village are only required for farmers
    if (user.category === "farmer" && !user.block) missing.push("Block");
    if (user.category === "farmer" && !user.village) missing.push("Village");
    if (user.category === "farmer" && !user.farmSize) missing.push("Farm size");
    if (user.category === "farmer" && (!user.crops || user.crops.length === 0))
      missing.push("Crops");
    if (user.category === "farmer" && !user.farmerIdNumber)
      missing.push("Farmer ID Number");
    if (user.category === "farmer" && !user.hasFarmerIdCard)
      missing.push("Farmer ID Card");
    if (user.category === "student" && !user.courseName)
      missing.push("Course");
    if (user.category === "student" && !user.collegeName)
      missing.push("College");
    if (user.category === "student" && !user.hasStudentIdCard)
      missing.push("Student ID Card");
    // Org fields required for fpo / volunteer / ngo
    if (
      ["fpo", "volunteer", "ngo"].includes(user.category ?? "") &&
      !user.organisationType
    ) {
      missing.push("Organisation Type");
    }
    if (
      ["fpo", "volunteer", "ngo"].includes(user.category ?? "") &&
      !user.organizationName
    ) {
      missing.push("Organisation Name");
    }
    if (
      ["fpo", "volunteer", "ngo"].includes(user.category ?? "") &&
      !user.organizationRole
    ) {
      missing.push("Role in Organisation");
    }
    if (!user.consentGiven) missing.push("Consent not given");
    return missing;
  }, [user]);

  async function handleSuspendBan() {
    if (!userId || !suspendReason.trim()) {
      toast.error(t('userDetailPage.pleaseProvideReason'));
      return;
    }
    setActionLoading(true);
    try {
      await adminApi.suspendUser(userId, {
        action: suspendAction,
        reason: suspendReason,
        suspendedUntil: suspendUntil || undefined,
      });
      toast.success(suspendAction === "ban" ? "User banned" : "User suspended");
      setSuspendModalOpen(false);
      await refreshUser();
    } catch (e) {
      toast.error(getErrorMessage(e, `Failed to ${suspendAction}`));
    } finally {
      setActionLoading(false);
    }
  }

  // async function loadAuditHistory() {
  //   setAuditCollapsed(false);
  //   toast.info(
  //     t('withdrawalDetailModal.entitySpecificAuditHistory'),
  //   );
  // }

  async function handleReinstate() {
    if (!userId) return;
    setActionLoading(true);
    try {
      await adminApi.unsuspendUser(userId);
      toast.success(isBanned ? "User unbanned" : "Suspension lifted");
      setConfirmOpen(false);
      await refreshUser();
    } catch (e) {
      toast.error(getErrorMessage(e, "Failed to reinstate"));
      // Backend succeeded but state update failed — force a fresh fetch
      await refreshUser();
    } finally {
      setActionLoading(false);
    }
  }

  if (loading) {
    return <UserDetailSkeleton />;
  }

  if (!user) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-4">
        <p className="text-muted-foreground">{t('userDetailPage.userNotFound')}</p>
        <Button variant="outline" onClick={() => navigate("/users")}>
          <ArrowLeft className="h-4 w-4" /> {t('anveshanUserDetailPage.backToUsers')}
        </Button>
      </div>
    );
  }

  const initials = getInitials(user.name || "", user.mobileNumber);
  const avatarBg = isBanned
    ? "bg-red-600"
    : isSuspended
      ? "bg-amber-500"
      : "bg-blue-600";

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 space-y-5">
      {/* Back navigation */}
      <button
        onClick={() => navigate("/users")}
        className="flex items-center gap-2 text-xs sm:text-xs sm:text-sm text-muted-foreground hover:text-foreground transition-colors"
      >
        <ArrowLeft className="h-4 w-4" /> {t('anveshanUserDetailPage.backToUsers')}
      </button>

      {/* Hero card */}
      <Card className="border-0 shadow-sm overflow-hidden">
        <CardContent className="p-6">
          <div className="flex items-start gap-5">
            {/* Avatar */}
            <div
              className={cn(
                "flex h-16 w-16 shrink-0 items-center justify-center rounded-full text-lg sm:text-xl font-black text-white ring-2 ring-primary/20",
                avatarBg,
              )}
            >
              {initials}
            </div>

            {/* Identity + badges */}
            <div className="flex-1 min-w-0">
              <div className="flex items-start justify-between flex-wrap gap-3">
                <div>
                  <h2 className="text-lg sm:text-xl font-extrabold text-foreground">
                    {user.name || "Unnamed User"}
                  </h2>
                  {user.username && (
                    <p className="text-xs sm:text-xs sm:text-sm text-text-tertiary mt-0.5">
                      @{user.username}
                    </p>
                  )}
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <VerificationBadge status={user.verificationStatus} />
                    {isDeleted && (
                      <span
                        className="inline-block rounded-full bg-gray-700 px-2.5 py-0.5 text-[11px] sm:text-xs font-semibold text-white"
                        title="Account permanently anonymised under the DPDP Act, 2023"
                      >
                        Deleted &amp; Anonymised
                      </span>
                    )}
                    <Badge variant="secondary" className="capitalize">
                      {user.role.replace("_", " ")}
                    </Badge>

                    {user.isTester && <TesterTag />}
                    {user.category && (
                      <Badge variant="outline" className="capitalize">
                        {user.category}
                      </Badge>
                    )}
                  </div>
                </div>

                {/* Action buttons */}
                {(canReviewProfile || (isSuperAdmin && user.role !== "super_admin")) && (
                  <div className="flex flex-wrap gap-2">
                    {isSuperAdmin && user.role !== "super_admin" && session?.isActive && !isDeleted && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="gap-1.5"
                        onClick={() => setRevokeModalOpen(true)}
                      >
                        <LogOut className="h-4 w-4" /> {t('userDetailPage.logOutUser2')}
                      </Button>
                    )}

                    {!isDeleted && (
                      <ChangeRoleButton
                        userId={user.id}
                        userName={user.name}
                        currentRole={user.role}
                        onChanged={async () => {
                          await refreshUser();
                          await loadSession();
                        }}
                      />
                    )}

                    {canReviewProfile && (isPending || user.verificationStatus === "manual_review" || isRejected) && (
                      <Button
                        size="sm"
                        className="bg-emerald-500 hover:bg-emerald-600 gap-1.5 text-white"
                        onClick={() => setVerifyModalOpen(true)}
                      >
                        <CheckCircle className="h-4 w-4" /> {t('userDetailPage.verify')}
                      </Button>
                    )}

                    {canReviewProfile && (isPending || user.verificationStatus === "manual_review") && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="gap-1.5 text-rose-600 border-rose-300 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-400 dark:hover:bg-rose-950/40"
                        onClick={() => {
                          setRejectReasonPreset("");
                          setRejectRemarks("");
                          setRejectError("");
                          setRejectModalOpen(true);
                        }}
                      >
                        <XCircle className="h-4 w-4" /> Reject
                      </Button>
                    )}

                    {isSuperAdmin && user.role !== "super_admin" && (isDeleted ? (
                      <span className="inline-flex items-center gap-1.5 rounded-md border border-border-default bg-muted/50 px-2.5 py-1.5 text-xs text-text-secondary">
                        Permanently anonymised &middot; Cannot be restored
                      </span>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        className="gap-1.5 text-red-700 border-red-400 hover:bg-red-50 dark:border-red-800 dark:text-red-400 dark:hover:bg-red-950/40"
                        onClick={() => {
                          setDeleteConfirmText("");
                          setDeleteModalOpen(true);
                        }}
                      >
                        <Trash2 className="h-4 w-4" /> {t('audio.delete')}
                      </Button>
                    ))}

                    {isSuperAdmin && user.role !== "super_admin" && !isLocked && !isDeleted && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          className="gap-1.5 text-amber-600 border-amber-300 hover:bg-amber-50 dark:border-amber-700 dark:text-amber-400 dark:hover:bg-amber-950/40"
                          onClick={() => {
                            setSuspendAction("suspend");
                            setSuspendModalOpen(true);
                          }}
                        >
                          <PauseCircle className="h-4 w-4" /> {t('userDetailPage.suspend')}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="gap-1.5 text-red-600 border-red-300 hover:bg-red-50 dark:border-red-700 dark:text-red-400 dark:hover:bg-red-950/40"
                          onClick={() => {
                            setSuspendAction("ban");
                            setSuspendModalOpen(true);
                          }}
                        >
                          <Ban className="h-4 w-4" /> Ban
                        </Button>
                      </>
                    )}
                    {isSuperAdmin && user.role !== "super_admin" && isLocked && !isDeleted && (
                      <Button
                        size="sm"
                        className="gap-1.5 text-white"
                        style={
                          isBanned
                            ? { backgroundColor: "#16a34a" }
                            : { backgroundColor: "#d97706" }
                        }
                        onClick={() => {
                          setConfirmAction(isBanned ? "unban" : "unsuspend");
                          setConfirmOpen(true);
                        }}
                      >
                        <PlayCircle className="h-4 w-4" />{" "}
                        {isBanned ? t('userDetailPage.unban') : t('userDetailPage.liftSuspension')}
                      </Button>
                    )}
                  </div>
                )}
              </div>

              {/* Quick contact */}
              <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs sm:text-xs sm:text-sm text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <Phone className="h-3.5 w-3.5" /> {user.mobileNumber}
                </span>
                <span className="flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5" />
                  {[user.district, user.state].filter(Boolean).join(", ") ||
                    "-"}
                </span>
                <span className="flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5" />
                  Joined {formatDate(user.createdAt) ?? "-"}
                </span>
                {user.lastLoginAt && (
                  <span className="flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5" />
                    Last seen {formatDateTime(user.lastLoginAt)}
                  </span>
                )}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Lock alert card */}
      {isLocked && (
        <Card
          className={cn(
            "border-2",
            isBanned
              ? "border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/30"
              : "border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30",
          )}
        >
          <CardContent className="p-4 flex items-start gap-3">
            {isBanned ? (
              <Ban className="h-5 w-5 text-red-600 mt-0.5 shrink-0" />
            ) : (
              <PauseCircle className="h-5 w-5 text-amber-600 mt-0.5 shrink-0" />
            )}
            <div className="flex-1">
              <p className="font-semibold text-foreground">
                {isBanned ? t('userDetailPage.permanentlyBanned') : t('otp.accountSuspended')}
              </p>
              {(user.suspendedReason ?? user.bannedReason) && (
                <p className="mt-1 text-xs sm:text-xs sm:text-sm italic text-muted-foreground">
                  "{user.suspendedReason ?? user.bannedReason}"
                </p>
              )}
              <div className="mt-2 flex flex-wrap gap-4 text-[11px] sm:text-[11px] sm:text-xs text-muted-foreground">
                <span>
                  {isBanned ? t('profile.banned') : t('profile.suspended')}{" "}
                  {formatDate(isBanned ? user.bannedAt : user.suspendedAt)}
                </span>
                {!isBanned && user.suspendedUntil && (
                  <span>{t('userDetailPage.until', { value1: formatDate(user.suspendedUntil) })}</span>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Rejection alert card */}
      {isRejected && (
        <Card className="border-2 border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30">
          <CardContent className="p-4 flex items-start gap-3">
            <XCircle className="h-5 w-5 text-rose-600 mt-0.5 shrink-0" />
            <div className="flex-1">
              <p className="font-semibold text-foreground">Profile Rejected</p>
              {user.rejectionReason && (
                <p className="mt-1 text-xs sm:text-sm italic text-muted-foreground">
                  "{user.rejectionReason}"
                </p>
              )}
              {user.rejectedAt && (
                <p className="mt-2 text-[11px] sm:text-xs text-muted-foreground">
                  Rejected {formatDate(user.rejectedAt)} — awaiting user resubmission
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Stats strip - only show when there are questions */}
      {questions.length > 0 && <StatsStrip questions={questions} />}

      {/* Account + Questions - stacked vertically */}
      <div className="flex flex-col gap-4">
        {/* Account details card */}
        <Card>
          <CardHeader className="p-0">
            <button
              className={cn(
                "flex items-center justify-center w-full cursor-pointer transition-all duration-200 py-3",
                !accountCollapsed && "justify-between px-2",
              )}
              onClick={() => setAccountCollapsed((c) => !c)}
              aria-expanded={!accountCollapsed}
            >
              <div
                className={cn(
                  "flex items-center gap-2",
                  accountCollapsed ? "" : "",
                )}
              >
                {!accountCollapsed ? (
                  <ShieldCheck className="h-4 w-4 text-blue-600" />
                ) : (
                  <ShieldCheck className="h-4 w-4 text-blue-600" />
                )}
                <CardTitle className="text-xs sm:text-xs sm:text-sm font-semibold">{t('userDetailPage.accountDetails')}</CardTitle>
              </div>
              <ChevronDown
                className={cn(
                  "h-4 w-4 text-muted-foreground shrink-0 transition-transform duration-200",
                  accountCollapsed ? "-rotate-90" : "",
                )}
              />
            </button>
          </CardHeader>
          <div
            className={cn(
              "grid transition-all duration-200",
              accountCollapsed
                ? "grid-rows-[0fr] opacity-0"
                : "grid-rows-[1fr] opacity-100",
            )}
          >
            <div className="overflow-hidden">
            <CardContent className="pt-4 pb-5 space-y-5">
              {/* Personal Info */}
              <div className="space-y-1">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground mb-2">{t('profile.personalInfo')}</p>
                <div className="grid grid-cols-2 gap-x-6 gap-y-0">
                  <DetailRow
                    label={t('speech.stt.language')}
                    value={user.languagePreference || "-"}
                  />
                  <DetailRow label={t('profile.completion.fieldCategory')} value={user.category ?? "-"} />
                  {user.age && (
                    <DetailRow label={t('age')} value={user.age.toString()} />
                  )}
                  {user.gender && (
                    <DetailRow label={t('profile.gender')} value={user.gender} />
                  )}
                  {user.organisationType && (
                    <DetailRow
                      label={t('profile.orgType')}
                      value={user.organisationType}
                    />
                  )}
                </div>
              </div>

              {/* Personal Location */}
              <div className="space-y-1">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground mb-2">{t('userDetailPage.personalLocation')}</p>
                <div className="grid grid-cols-2 gap-x-6 gap-y-0">
                  <DetailRow label={t('admin.state')} value={user.state || "-"} />
                  <DetailRow label={t('auth.district')} value={user.district || "-"} />
                  <DetailRow label={t('block')} value={user.block ?? "-"} />
                  <DetailRow label={t('village')} value={user.village ?? "-"} />
                  <DetailRow label={t('profile.kvk')} value={user.kvk ?? "—"} />
                </div>
              </div>

              {/* Organisation */}
              {(user.organizationName ||
                user.organizationRole ||
                (user.organizationState && user.organizationState.length > 0) ||
                user.organizationDistrict ||
                user.organizationBlock ||
                user.organizationVillage) && (
                <div className="space-y-1">
                  <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground mb-2">{t('profile.completion.fieldOrganisationName')}</p>
                  <div className="grid grid-cols-2 gap-x-6 gap-y-0">
                    {user.organizationName && (
                      <DetailRow label={t('auth.name')} value={user.organizationName} />
                    )}
                    {user.organizationRole && (
                      <DetailRow label={t('profile.completion.fieldRole')} value={user.organizationRole} />
                    )}
                    <DetailRow
                      label={t('userDetailPage.orgState')}
                      value={
                        user.organizationState &&
                        user.organizationState.length > 0
                          ? user.organizationState.join(", ")
                          : "-"
                      }
                    />
                    <DetailRow
                      label={t('userDetailPage.orgDistrict')}
                      value={user.organizationDistrict ?? "-"}
                    />
                    <DetailRow
                      label={t('userDetailPage.orgBlock')}
                      value={user.organizationBlock ?? "-"}
                    />
                    <DetailRow
                      label={t('userDetailPage.orgVillage')}
                      value={user.organizationVillage ?? "-"}
                    />
                    {user.numberOfFarmers != null && (
                      <DetailRow
                        label={t('profile.members')}
                        value={user.numberOfFarmers.toString()}
                      />
                    )}
                  </div>
                </div>
              )}

              {/* Category-specific */}
              {user.category === "farmer" && (
                <div className="space-y-3">
                  <div className="space-y-1">
                    <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground mb-2">{t('profile.farming')}</p>
                    <div className="grid grid-cols-2 gap-x-6 gap-y-0">
                      {user.farmerIdNumber && (
                        <DetailRow
                          label="Farmer ID"
                          value={
                            <span className="font-mono">
                              {user.farmerIdNumber}
                            </span>
                          }
                        />
                      )}
                      {user.farmSize && (
                        <DetailRow
                          label={t('profile.completion.fieldFarmSize')}
                          value={`${user.farmSize} acres`}
                        />
                      )}
                      {user.cropType && (
                        <DetailRow label={t('profile.crop')} value={user.cropType} />
                      )}
                      {user.season && (
                        <DetailRow label={t('profile.season')} value={user.season} />
                      )}
                    </div>
                  </div>
                  {isSuperAdmin && (
                    <StudentIdVerificationCard
                      mode="farmer"
                      document={verificationDoc}
                      loading={loadingVerificationDoc}
                      photoOnly
                      farmerProfile={{
                        name: user.name,
                        farmerIdNumber: user.farmerIdNumber,
                        state: user.state,
                        district: user.district,
                        village: user.village,
                        hasFarmerIdCard: user.hasFarmerIdCard,
                      }}
                    />
                  )}
                </div>
              )}
              {user.category === "student" && (
                <div className="space-y-3">
                  <div className="space-y-1">
                    <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground mb-2">{t('profile.education')}</p>
                    <div className="grid grid-cols-2 gap-x-6 gap-y-0">
                      {user.courseName && (
                        <DetailRow label={t('profile.course')} value={user.courseName} />
                      )}
                      {user.collegeName && (
                        <DetailRow label={t('profile.college')} value={user.collegeName} />
                      )}
                      {user.universityName && (
                        <DetailRow
                          label={t('profile.completion.fieldUniversityName')}
                          value={user.universityName}
                        />
                      )}
                    </div>
                  </div>
                  {isSuperAdmin && (
                    <StudentIdVerificationCard
                      document={verificationDoc}
                      loading={loadingVerificationDoc}
                      photoOnly
                      studentProfile={{
                        name: user.name,
                        courseName: user.courseName,
                        collegeName: user.collegeName,
                        universityName: user.universityName,
                        hasStudentIdCard: user.hasStudentIdCard,
                      }}
                    />
                  )}
                </div>
              )}

              {/* Account */}
              <div className="space-y-1">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground mb-2">{t('profile.account')}</p>
                <div className="grid grid-cols-2 gap-x-6 gap-y-0">
                  <DetailRow
                    label={t('profilePage.joined')}
                    value={formatDate(user.createdAt) ?? "-"}
                  />
                  <DetailRow
                    label={t('profilePage.lastLogin')}
                    value={
                      user.lastLoginAt
                        ? formatDateTime(user.lastLoginAt)
                        : "Never"
                    }
                  />
                </div>
              </div>
            </CardContent>
            </div>
          </div>
        </Card>

        {/* Crops card */}
        {user.category === "farmer" && (
          <Card>
            <CardHeader className="p-0">
              <button
                className={cn(
                  "flex items-center justify-between w-full cursor-pointer transition-all duration-200 py-3 px-6",
                )}
                onClick={() => setCropsCollapsed((c) => !c)}
                aria-expanded={!cropsCollapsed}
              >
                <div className="flex items-center gap-2">
                  <Leaf className="h-4 w-4 text-green-600" />
                  <CardTitle className="text-xs sm:text-xs sm:text-sm font-semibold">{t('profile.completion.fieldCrops')}</CardTitle>
                  {crops.length > 0 && (
                    <Badge
                      variant="secondary"
                      className="text-[11px] sm:text-[11px] sm:text-xs"
                    >
                      {crops.length}
                    </Badge>
                  )}
                </div>
                <ChevronDown
                  className={cn(
                    "h-4 w-4 text-muted-foreground shrink-0 transition-transform duration-200",
                    cropsCollapsed ? "-rotate-90" : "",
                  )}
                />
              </button>
            </CardHeader>
            <div
              className={cn(
                "overflow-hidden transition-all duration-200",
                cropsCollapsed
                  ? "max-h-0 opacity-0"
                  : "max-h-[600px] opacity-100",
              )}
            >
              <CardContent className="pt-2">
                {crops.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-8 gap-2 text-muted-foreground">
                    <Leaf className="h-7 w-7 opacity-25" />
                    <p className="text-[11px] sm:text-[11px] sm:text-xs">{t('userDetailPage.noCropsAdded')}</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {crops.map((cropName, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between py-2 border-b border-border/60 last:border-0"
                      >
                        <p className="text-xs sm:text-xs sm:text-sm font-medium text-foreground">
                          {cropName}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </div>
          </Card>
        )}

        {/* Payment Methods card */}
        <Card>
          <CardHeader className="p-0">
            <button
              className={cn(
                "flex items-center justify-between w-full cursor-pointer transition-all duration-200 py-3 px-6",
              )}
              onClick={() => setPaymentCollapsed((c) => !c)}
              aria-expanded={!paymentCollapsed}
            >
              <div className="flex items-center gap-2">
                <Wallet className="h-4 w-4 text-blue-600" />
                <CardTitle className="text-xs sm:text-xs sm:text-sm font-semibold">{t('profile.paymentMethods')}</CardTitle>
                {paymentDetails.length > 0 && (
                  <Badge
                    variant="secondary"
                    className="text-[11px] sm:text-[11px] sm:text-xs"
                  >
                    {paymentDetails.length}
                  </Badge>
                )}
              </div>
              <ChevronDown
                className={cn(
                  "h-4 w-4 text-muted-foreground shrink-0 transition-transform duration-200",
                  paymentCollapsed ? "-rotate-90" : "",
                )}
              />
            </button>
          </CardHeader>
          <div
            className={cn(
              "overflow-hidden transition-all duration-200",
              paymentCollapsed
                ? "max-h-0 opacity-0"
                : "max-h-[600px] opacity-100",
            )}
          >
            <CardContent className="pt-2">
              {paymentDetails.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-8 gap-2 text-muted-foreground">
                  <CreditCard className="h-7 w-7 opacity-25" />
                  <p className="text-[11px] sm:text-[11px] sm:text-xs">{t('userDetailPage.noPaymentMethodsAdded')}</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {paymentDetails.map((pd) => (
                    <div
                      key={pd.id}
                      className="flex items-start justify-between py-3 border-b border-border/60 last:border-0 gap-4"
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[11px] sm:text-[11px] sm:text-xs font-semibold text-foreground">
                            {pd.payoutMethod === "bank_transfer" ? (
                              <span className="flex items-center gap-1.5">
                                <Building2 className="h-3.5 w-3.5" />
                                {pd.bankName ?? "Bank Account"}
                              </span>
                            ) : (
                              <span className="flex items-center gap-1.5">
                                <Smartphone className="h-3.5 w-3.5" />
                                {t('wallet.withdrawal.upi')}
                              </span>
                            )}
                          </span>
                          <PaymentStatusBadge status={pd.status} />
                        </div>
                        <p className="text-[11px] sm:text-[11px] sm:text-xs text-muted-foreground mt-1">
                          {pd.displayValue}
                          {pd.payoutMethod === "bank_transfer" && pd.ifsc && (
                            <span className="ml-2">{t('userDetailPage.ifsc', { ifsc: pd.ifsc })}</span>
                          )}
                        </p>
                        {pd.accountHolderName && (
                          <p className="text-[11px] sm:text-[11px] sm:text-xs text-muted-foreground capitalize">
                            {pd.accountHolderName}
                          </p>
                        )}
                        <p className="text-[11px] sm:text-[11px] sm:text-xs text-muted-foreground mt-0.5">
                          Added {formatDate(pd.createdAt) ?? "-"}
                          {pd.verifiedAt && (
                            <span className="ml-2 text-emerald-600">{t('userDetailPage.verified', { value1: formatDate(pd.verifiedAt) })}</span>
                          )}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </div>
        </Card>

        {/* Questions card */}
        <Card>
          <CardHeader className="pb-0">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-blue-600" />
                <CardTitle className="text-xs sm:text-xs sm:text-sm font-semibold">{t('pageTitle.questions')}</CardTitle>
                <Badge
                  variant="secondary"
                  className="text-[11px] sm:text-[11px] sm:text-xs"
                >
                  {questions.length}
                </Badge>
              </div>
              {questions.length > 0 && (
                <ViewToggle
                  view={qView}
                  onChange={(v) => {
                    setQView(v);
                    setQPage(1);
                  }}
                />
              )}
            </div>
          </CardHeader>
          <CardContent className="pt-4">
            {questions.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-14 gap-3 border border-dashed border-border rounded-xl">
                <MessageSquare className="h-10 w-10 text-muted-foreground/40" />
                <div className="text-center">
                  <p className="text-xs sm:text-xs sm:text-sm font-medium text-foreground">{t('submissions.noSubmissions')}</p>
                  <p className="text-[11px] sm:text-[11px] sm:text-xs text-muted-foreground mt-1">{t('userDetailPage.questionsFromThisUser')}</p>
                </div>
              </div>
            ) : qView === "table" ? (
              <DataTable
                data={paginatedQuestions}
                columns={tableColumns}
                loading={false}
                page={qPage}
                totalPages={totalPages}
                totalCount={filteredQuestions.length}
                searchValue={qSearch}
                onSearchChange={setQSearch}
                onPageChange={setQPage}
                SkeletonRows={Q_PAGE_SIZE}
                emptyMessage="No questions match your filter"
              />
            ) : (
              <CardView
                data={paginatedQuestions}
                columns={cardColumns}
                loading={false}
                page={qPage}
                totalPages={totalPages}
                totalCount={filteredQuestions.length}
                onPageChange={setQPage}
                SkeletonRows={Q_CARD_PAGE_SIZE}
                emptyMessage="No questions match your filter"
              />
            )}
          </CardContent>
        </Card>
      </div>

      {/* Audit History - super_admin only */}

      {/* Suspend / Ban dialog */}
      <Dialog open={suspendModalOpen} onOpenChange={setSuspendModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {suspendAction === "ban" ? t('userDetailPage.banUser') : t('userDetailPage.suspendUser')}
            </DialogTitle>
            <DialogDescription>
              {suspendAction === "ban"
                ? t('userDetailPage.thisWillPermanentlyPrevent')
                : t('userDetailPage.theUserWillBe')}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="reason">{t('userDetailPage.reason')}</Label>
              <Input
                id="reason"
                placeholder={t('userDetailPage.enterReasonForThis')}
                value={suspendReason}
                onChange={(e) => setSuspendReason(e.target.value)}
              />
            </div>
            {suspendAction === "suspend" && (
              <div className="space-y-2">
                <Label htmlFor="until">{t('userDetailPage.suspendUntil')}</Label>
                <Input
                  id="until"
                  type="date"
                  value={suspendUntil}
                  onChange={(e) => setSuspendUntil(e.target.value)}
                />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setSuspendModalOpen(false)}
            >{t('common.cancel')}</Button>
            <Button
              style={
                suspendModalOpen === false
                  ? {}
                  : suspendAction === "ban"
                    ? { backgroundColor: "#dc2626" }
                    : { backgroundColor: "#d97706" }
              }
              onClick={handleSuspendBan}
              disabled={actionLoading || !suspendReason.trim()}
            >
              {actionLoading
                ? t('wallet.withdrawal.processing')
                : suspendAction === "ban"
                  ? "Ban User"
                  : "Suspend User"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm reinstate dialog */}
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {confirmAction === "unban" ? t('userDetailPage.unbanUser') : t('userDetailPage.liftSuspension2')}
            </DialogTitle>
            <DialogDescription>
              This will restore {user.name || user.mobileNumber}&apos;s access
              to the platform.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>{t('common.cancel')}</Button>
            <Button onClick={handleReinstate} disabled={actionLoading}>
              {actionLoading
                ? t('wallet.withdrawal.processing')
                : confirmAction === "unban"
                  ? "Unban User"
                  : "Lift Suspension"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Verify confirmation dialog */}
      <Dialog open={verifyModalOpen} onOpenChange={setVerifyModalOpen}>
        <DialogContent
          className={cn(
            "max-h-[85vh] overflow-y-auto",
            user?.category === "student" || user?.category === "farmer"
              ? "max-w-3xl p-4 sm:p-5"
              : "p-2",
          )}
        >
          <DialogHeader>
            <DialogTitle>{t('admin.verifyUser')}</DialogTitle>
            <DialogDescription>{t('userDetailPage.reviewThisUserAccount')}</DialogDescription>
          </DialogHeader>

          {user && (
            <div className="space-y-5 py-2">
              {user.category === "student" && isSuperAdmin && (
                <StudentIdVerificationCard
                  mode="student"
                  document={verificationDoc}
                  loading={loadingVerificationDoc}
                  compact
                  studentProfile={{
                    name: user.name,
                    courseName: user.courseName,
                    collegeName: user.collegeName,
                    universityName: user.universityName,
                    hasStudentIdCard: user.hasStudentIdCard,
                  }}
                />
              )}
              {user.category === "farmer" && isSuperAdmin && (
                <StudentIdVerificationCard
                  mode="farmer"
                  document={verificationDoc}
                  loading={loadingVerificationDoc}
                  compact
                  farmerProfile={{
                    name: user.name,
                    farmerIdNumber: user.farmerIdNumber,
                    state: user.state,
                    district: user.district,
                    village: user.village,
                    hasFarmerIdCard: user.hasFarmerIdCard,
                  }}
                />
              )}
              {/* Missing fields warning */}
              {missingFields.length > 0 && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-800 p-3 space-y-1">
                  <p className="text-[11px] sm:text-[11px] sm:text-xs font-semibold text-amber-700 dark:text-amber-400 uppercase tracking-wide">{t('userDetailPage.missingIncompleteFields')}</p>
                  {missingFields.map((f) => (
                    <p
                      key={f}
                      className="text-[11px] sm:text-[11px] sm:text-xs text-amber-600 dark:text-amber-500 flex items-center gap-1.5"
                    >
                      <span className="inline-block h-1.5 w-1.5 rounded-full bg-amber-400" />
                      {f}
                    </p>
                  ))}
                </div>
              )}

              {/* Section: Basic Info */}
              <div className="space-y-1">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground mb-2">{t('userDetailPage.basicInfo')}</p>
                <div className="rounded-lg border border-border">
                  {[
                    { label: "Name", value: user.name || "—" },
                    ...(user.username
                      ? [{ label: "Username", value: "@" + user.username }]
                      : []),
                    { label: "Mobile", value: user.mobileNumber },
                    { label: "Category", value: user.category || "—" },
                    { label: "Language", value: user.languagePreference },
                    {
                      label: "Consent Given",
                      value: user.consentGiven ? "Yes" : "No",
                    },
                    { label: "Age", value: user.age?.toString() || "—" },
                    { label: "Gender", value: user.gender || "—" },
                  ].map(({ label, value }) => (
                    <div
                      key={label}
                      className="flex items-center justify-between px-3 py-2.5 border-b border-border/60 last:border-0"
                    >
                      <span className="text-[11px] sm:text-[11px] sm:text-xs text-muted-foreground">
                        {label}
                      </span>
                      <span
                        className={cn(
                          "text-[11px] sm:text-xs font-medium",
                          value === "—"
                            ? "text-muted-foreground/60"
                            : "text-foreground",
                        )}
                      >
                        {value}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Section: Personal Location */}
              <div className="space-y-1">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground mb-2">{t('userDetailPage.personalLocation')}</p>
                <div className="rounded-lg border border-border">
                  {[
                    { label: "State", value: user.state || "—" },
                    { label: "District", value: user.district || "—" },
                    { label: "Block", value: user.block || "—" },
                    { label: "Village", value: user.village || "—" },
                    ...(user.category === "farmer"
                      ? [{ label: "KVK", value: user.kvk || "—" }]
                      : []),
                  ].map(({ label, value }) => (
                    <div
                      key={label}
                      className="flex items-center justify-between px-3 py-2.5 border-b border-border/60 last:border-0"
                    >
                      <span className="text-[11px] sm:text-[11px] sm:text-xs text-muted-foreground">
                        {label}
                      </span>
                      <span
                        className={cn(
                          "text-[11px] sm:text-xs font-medium",
                          value === "—"
                            ? "text-muted-foreground/60"
                            : "text-foreground",
                        )}
                      >
                        {value}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Section: Farmer-specific */}
              {user.category === "farmer" && (
                <div className="space-y-1">
                  <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground mb-2">{t('profile.farming')}</p>
                  <div className="rounded-lg border border-border">
                    {[
                      {
                        label: "Farmer ID",
                        value: user.farmerIdNumber || "—",
                      },
                      {
                        label: "Farm Size",
                        value: user.farmSize ? `${user.farmSize} acres` : "—",
                      },
                      { label: "Crop", value: user.cropType || "—" },
                      { label: "Season", value: user.season || "—" },
                      {
                        label: "Crops",
                        value: user.crops?.length ? user.crops.join(", ") : "—",
                      },
                    ].map(({ label, value }) => (
                      <div
                        key={label}
                        className="flex items-center justify-between px-3 py-2.5 border-b border-border/60 last:border-0"
                      >
                        <span className="text-[11px] sm:text-[11px] sm:text-xs text-muted-foreground">
                          {label}
                        </span>
                        <span
                          className={cn(
                            "text-[11px] sm:text-xs font-medium",
                            value === "—"
                              ? "text-muted-foreground/60"
                              : "text-foreground",
                          )}
                        >
                          {value}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Section: Organisation */}
              {["fpo", "volunteer", "ngo"].includes(user.category ?? "") && (
                <div className="space-y-1">
                  <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground mb-2">{t('profile.completion.fieldOrganisationName')}</p>
                  <div className="rounded-lg border border-border">
                    {[
                      {
                        label: "Org. Type",
                        value: user.organisationType || "—",
                      },
                      { label: "Name", value: user.organizationName || "—" },
                      { label: "Role", value: user.organizationRole || "—" },
                      {
                        label: "Org. State(s)",
                        value:
                          user.organizationState &&
                          user.organizationState.length > 0
                            ? user.organizationState.join(", ")
                            : "—",
                      },
                      {
                        label: "Org. District",
                        value: user.organizationDistrict || "—",
                      },
                      {
                        label: "Org. Block",
                        value: user.organizationBlock || "—",
                      },
                      {
                        label: "Org. Village",
                        value: user.organizationVillage || "—",
                      },
                    ].map(({ label, value }) => (
                      <div
                        key={label}
                        className="flex items-center justify-between px-3 py-2.5 border-b border-border/60 last:border-0"
                      >
                        <span className="text-[11px] sm:text-[11px] sm:text-xs text-muted-foreground">
                          {label}
                        </span>
                        <span
                          className={cn(
                            "text-[11px] sm:text-xs font-medium",
                            value === "—"
                              ? "text-muted-foreground/60"
                              : "text-foreground",
                          )}
                        >
                          {value}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Section: Student */}
              {user.category === "student" && (
                <div className="space-y-1">
                  <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground mb-2">{t('profile.education')}</p>
                  <div className="rounded-lg border border-border">
                    {[
                      { label: "Course", value: user.courseName || "—" },
                      { label: "College", value: user.collegeName || "—" },
                      {
                        label: "University",
                        value: user.universityName || "—",
                      },
                    ].map(({ label, value }) => (
                      <div
                        key={label}
                        className="flex items-center justify-between px-3 py-2.5 border-b border-border/60 last:border-0"
                      >
                        <span className="text-[11px] sm:text-[11px] sm:text-xs text-muted-foreground">
                          {label}
                        </span>
                        <span
                          className={cn(
                            "text-[11px] sm:text-xs font-medium",
                            value === "—"
                              ? "text-muted-foreground/60"
                              : "text-foreground",
                          )}
                        >
                          {value}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Section: Account */}
              <div className="space-y-1">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground mb-2">{t('profile.account')}</p>
                <div className="rounded-lg border border-border">
                  {[
                    {
                      label: "Verification Status",
                      value: user.verificationStatus,
                    },
                    {
                      label: "Created At",
                      value: formatDate(user.createdAt) || "—",
                    },
                    {
                      label: "Last Login",
                      value: user.lastLoginAt
                        ? formatDateTime(user.lastLoginAt)
                        : "—",
                    },
                  ].map(({ label, value }) => (
                    <div
                      key={label}
                      className="flex items-center justify-between px-3 py-2.5 border-b border-border/60 last:border-0"
                    >
                      <span className="text-[11px] sm:text-[11px] sm:text-xs text-muted-foreground">
                        {label}
                      </span>
                      <span
                        className={cn(
                          "text-[11px] sm:text-xs font-medium",
                          value === "—"
                            ? "text-muted-foreground/60"
                            : "text-foreground",
                        )}
                      >
                        {value}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setVerifyModalOpen(false)}>{t('common.cancel')}</Button>
            <Button
              className="bg-emerald-500 hover:bg-emerald-600 text-white"
              onClick={handleVerify}
              disabled={actionLoading}
            >
              {actionLoading ? t('userDetailPage.verifying') : t('userDetailPage.confirmVerify')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reject profile dialog */}
      <Dialog
        open={rejectModalOpen}
        onOpenChange={(open) => {
          setRejectModalOpen(open);
          if (!open) {
            setRejectReasonPreset("");
            setRejectRemarks("");
            setRejectError("");
          }
        }}
      >
        <DialogContent className="p-5 sm:p-6 gap-4">
          <DialogHeader className="pr-6">
            <DialogTitle>Reject User Profile</DialogTitle>
            <DialogDescription>
              Select a rejection reason and add any remarks explaining what {user.name || user.mobileNumber} needs to fix before resubmitting.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-1">
            <div className="space-y-2">
              <Label htmlFor="reject-reason-preset">Rejection Reason *</Label>
              <Select
                value={rejectReasonPreset}
                onValueChange={(value) => {
                  setRejectReasonPreset(value);
                  setRejectError("");
                }}
              >
                <SelectTrigger id="reject-reason-preset" className="w-full">
                  <SelectValue placeholder="Select a reason..." />
                </SelectTrigger>
                <SelectContent>
                  {PROFILE_REJECTION_REASONS.map((reason) => (
                    <SelectItem key={reason} value={reason}>
                      {reason}
                    </SelectItem>
                  ))}
                  <SelectItem value={OTHER_REJECTION_REASON}>
                    Other (specify in remarks)
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="reject-remarks">
                Custom Remarks{" "}
                {rejectReasonPreset === OTHER_REJECTION_REASON ? (
                  <span className="text-rose-600">*</span>
                ) : (
                  <span className="text-xs font-normal text-muted-foreground">(optional)</span>
                )}
              </Label>
              <Textarea
                id="reject-remarks"
                rows={3}
                maxLength={400}
                placeholder={
                  rejectReasonPreset === OTHER_REJECTION_REASON
                    ? "Enter the specific rejection reason..."
                    : "Add additional details or instructions for the user..."
                }
                value={rejectRemarks}
                onChange={(e) => {
                  setRejectRemarks(e.target.value);
                  if (rejectError) setRejectError("");
                }}
              />
            </div>
            {rejectError && (
              <p role="alert" className="text-xs text-rose-600">
                {rejectError}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setRejectModalOpen(false)}
              disabled={actionLoading}
            >
              {t('common.cancel')}
            </Button>
            <Button
              variant="destructive"
              onClick={handleReject}
              disabled={
                actionLoading ||
                !rejectReasonPreset ||
                (rejectReasonPreset === OTHER_REJECTION_REASON &&
                  rejectRemarks.trim().length < 3)
              }
            >
              {actionLoading ? "Rejecting..." : "Confirm Reject"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteModalOpen} onOpenChange={setDeleteModalOpen}>
        <DialogContent className="p-4">
          <DialogHeader>
            <DialogTitle>{t('userDetailPage.deleteUser')}</DialogTitle>
            <DialogDescription asChild>
              <div className="space-y-2 text-sm text-text-secondary">
                <p>
                  This will <strong className="text-text-primary">permanently anonymise</strong>{" "}
                  {user.name || user.mobileNumber} under the DPDP Act, 2023.{" "}
                  <strong className="text-red-600 dark:text-red-400">
                    This action cannot be undone and the account cannot be restored.
                  </strong>
                </p>
                <ul className="list-disc pl-5 space-y-1 text-xs">
                  <li>
                    <strong>Erased immediately:</strong> Personal identity (name, mobile number, email, village/block, profile details), bank/UPI payout details, notifications, and active login sessions.
                  </li>
                  <li>
                    <strong>Retained in anonymised form:</strong> Non-personal agricultural submissions (questions, crop/pest/weed/disease records, and de-linked AI training audio) with personal identity, device info, and exact GPS stripped.
                  </li>
                  <li>
                    <strong>180-day statutory hold:</strong> A minimal cancellation record is kept in the compliance vault for 180 days per IT Rules 2021 and auto-purged automatically.
                  </li>
                </ul>
              </div>
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="delete-confirm">{t('userDetailPage.typeDeleteToConfirm')}</Label>
            <Input
              id="delete-confirm"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder={t('userDetailPage.delete')}
              autoComplete="off"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteModalOpen(false)}>{t('common.cancel')}</Button>
            <Button
              style={{ backgroundColor: "#dc2626" }}
              className="text-white"
              onClick={handleDelete}
              disabled={actionLoading || deleteConfirmText !== "DELETE"}
            >
              {actionLoading ? t('userDetailPage.deleting') : "Permanently Delete & Anonymise"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={revokeModalOpen} onOpenChange={setRevokeModalOpen}>
        <DialogContent className="p-4">
          <DialogHeader>
            <DialogTitle>{t('userDetailPage.logOutUser')}</DialogTitle>
            <DialogDescription>
              {user.name || user.mobileNumber} will be signed out
              {session?.browser || session?.os
                ? ` (${[session.browser, session.os].filter(Boolean).join(" on ")})`
                : ""}{" "}
              and will have to log in again with an OTP.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRevokeModalOpen(false)}>{t('common.cancel')}</Button>
            <Button
              style={{ backgroundColor: "#dc2626" }}
              className="text-white"
              onClick={handleRevokeSession}
              disabled={actionLoading}
            >
              {actionLoading ? t('userDetailPage.loggingOut') : t('userDetailPage.logOutUser2')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
