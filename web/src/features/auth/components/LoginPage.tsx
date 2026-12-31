import { useState, useEffect, useRef } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { ANVESHAN_PLATFORM_URL, ANVESHAN_TAGLINE } from "@/config/public";
import { motion, AnimatePresence } from "framer-motion";
import { authApi, getErrorMessage, setRegistrationToken } from "@/services/api";
import { useAuth } from "@/stores/AuthContext";
import { useTheme } from "@/stores/ThemeContext";
import { Button } from "@/components/atoms/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/atoms/dialog";
import { cn } from "@/lib/utils";
import {
  Loader2,
  ArrowLeft,
  ArrowRight,
  Clock,
  Smartphone,
  Mic,
  MicVocal,
  Languages,
  Globe,
  CreditCard,
  Landmark,
  Sun,
  Moon,
  Sprout,
  Camera,
  Award,
  Mail,
  AlertCircle,
  ExternalLink,
} from "lucide-react";
import markUrl from "@/assets/annadatha-mark-light.svg";
import loginWavesUrl from "@/assets/login-waves.svg";
import { LegalDocumentModal } from "@/shared/components/legal-document-modal";
import { toast } from "sonner";
import { useTranslation } from 'react-i18next';

// ─── Resend countdown ──────────────────────────────────────────────────────

const RESEND_COOLDOWN = 30;

function useCountdown(initial = 0) {
  const [secs, setSecs] = useState(initial);
  const [active, setActive] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const start = (from = RESEND_COOLDOWN) => {
    setSecs(from);
    setActive(true);
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setSecs((s) => {
        if (s <= 1) {
          clearInterval(timerRef.current!);
          setActive(false);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
  };

  const stop = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    setActive(false);
    setSecs(0);
  };

  useEffect(
    () => () => {
      if (timerRef.current) clearInterval(timerRef.current);
    },
    [],
  );

  return { secs, active, start, stop };
}

// ─── Branding panel features ───────────────────────────────────────────────

const LANGUAGES_FEATURE = {
  icon: Languages,
  heading: "22 Indian Languages",
  body: "Full support for Assamese, Bengali, Gujarati, Kannada, Malayalam, Marathi, Odia, Punjabi, Tamil, Telugu, and more.",
};

const FEATURES = [
  {
    icon: Mic,
    heading: "Voice & text",
    body: "Speak or type your question",
  },
  {
    icon: Globe,
    heading: "22 Indian languages",
    body: "Hindi, Tamil, Telugu and more",
  },
  {
    icon: CreditCard,
    heading: "Rewards for unique questions",
    body: "₹1 to ₹10 per approved question",
  },
  {
    icon: Landmark,
    heading: "Paid to UPI or bank",
    body: "Withdraw from ₹100",
  },
];

// Shown instead of FEATURES when the page is opened with ?isAnveshan=true.
const ANVESHAN_FEATURES = [
  {
    icon: MicVocal,
    heading: "Voice & Text Questions",
    body: "Record the questions farmers raise during your visit, by voice or text, in their own language.",
  },
  {
    icon: Sprout,
    heading: "Crop, Weed, Pest & Disease Records",
    body: "Document local names alongside English and botanical names, with links to supporting sources.",
  },
  {
    icon: Camera,
    heading: "Field Photos",
    body: "Capture photos directly in the field during your visit to support every record you submit.",
  },
  {
    icon: Award,
    heading: "Track Your Milestone",
    body: "Follow your progress towards the Anveshan milestone as you submit questions and records.",
  },
  LANGUAGES_FEATURE,
];

// ─── Shared styling (AnnaDatha login design) ───────────────────────────────

const FONT_HEADING = "font-['Plus_Jakarta_Sans',system-ui,sans-serif]";
const PRIMARY_BUTTON =
  "h-14 w-full gap-2 rounded-xl text-base font-bold sm:text-base";

function formatCountdown(secs: number) {
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
}

function ThemeToggle({
  theme,
  onToggle,
  className,
}: {
  theme: string;
  onToggle: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
      className={cn(
        "flex h-11 w-11 items-center justify-center rounded-xl border transition-colors",
        className,
      )}
    >
      {theme === "light" ? (
        <Moon className="h-[18px] w-[18px]" />
      ) : (
        <Sun className="h-[18px] w-[18px]" />
      )}
    </button>
  );
}

// ─── Step 1: Mobile number ─────────────────────────────────────────────────

function StepMobile({
  mobile,
  setMobile,
  loading,
  onSubmit,
  onUseEmail,
}: {
  mobile: string;
  setMobile: (v: string) => void;
  loading: boolean;
  onSubmit: (e: React.FormEvent) => void;
  onUseEmail: () => void;
}) {
  const { t } = useTranslation();
  return (
    <form onSubmit={onSubmit}>
      <label
        htmlFor="login-mobile"
        className="mb-2 block text-sm font-bold text-[#14201A] dark:text-[hsl(var(--text))]"
      >
        {t('loginPhone.mobileNumber')}
      </label>
      <div className="flex h-[58px] overflow-hidden rounded-xl border border-[#E4E2D8] bg-white transition-shadow focus-within:border-primary focus-within:ring-4 focus-within:ring-primary/15 dark:border-[hsl(var(--border-subtle))] dark:bg-[hsl(var(--surface))]">
        <div className="flex items-center border-r border-[#E4E2D8] bg-[#F1F5EE] px-5 text-base font-bold text-[#36413B] dark:border-[hsl(var(--border-subtle))] dark:bg-[hsl(var(--surface-variant))] dark:text-[hsl(var(--text-secondary))]">
          +91
        </div>
        <input
          id="login-mobile"
          type="tel"
          inputMode="tel"
          placeholder={t('loginPage.10DigitNumber')}
          value={mobile}
          onChange={(e) =>
            setMobile(e.target.value.replace(/\D/g, "").slice(0, 10))
          }
          className="min-w-0 flex-1 bg-transparent px-4 text-[17px] text-[#14201A] outline-none placeholder:text-[#6B746E] dark:text-[hsl(var(--text))]"
          maxLength={10}
          autoComplete="tel"
        />
      </div>
      <p className="mt-2 text-[13px] text-[#6B746E] dark:text-[hsl(var(--text-tertiary))]">
        Use the number registered with your account.
      </p>

      <Button
        type="submit"
        size="lg"
        className={cn(PRIMARY_BUTTON, "mt-5")}
        disabled={loading}
      >
        {loading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" /> Sending OTP...
          </>
        ) : (
          <>
            {t('loginPhone.sendOtp')} <ArrowRight className="h-[18px] w-[18px]" />
          </>
        )}
      </Button>

      <div className="my-4 flex items-center gap-4 text-[13px] text-[#6B746E] dark:text-[hsl(var(--text-tertiary))]">
        <span className="h-px flex-1 bg-[#E4E2D8] dark:bg-[hsl(var(--border-subtle))]" />
        or
        <span className="h-px flex-1 bg-[#E4E2D8] dark:bg-[hsl(var(--border-subtle))]" />
      </div>

      <Button
        type="button"
        variant="outline"
        onClick={onUseEmail}
        disabled={loading}
        className="h-[52px] w-full gap-2.5 rounded-xl border-[#E4E2D8] bg-white text-[15px] font-bold text-[#14201A] hover:bg-white/70 sm:text-[15px] dark:border-[hsl(var(--border-subtle))] dark:bg-[hsl(var(--surface))] dark:text-[hsl(var(--text))] dark:hover:bg-[hsl(var(--surface-variant))]"
      >
        <Mail className="h-[18px] w-[18px]" aria-hidden="true" />
        Continue with email
      </Button>
    </form>
  );
}

// ─── Step 2: OTP ───────────────────────────────────────────────────────────

function StepOtp({
  otp,
  setOtp,
  loading,
  countdown,
  onSubmit,
  onResend,
  onUseEmail,
}: {
  otp: string;
  setOtp: (v: string) => void;
  loading: boolean;
  countdown: ReturnType<typeof useCountdown>;
  onSubmit: (e: React.FormEvent) => void;
  onResend: () => void;
  onUseEmail?: () => void;
}) {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);

  // Focus input on mount
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const digits = otp.padEnd(6, " ").split("");
  const activeIndex = Math.min(otp.length, 5);

  return (
    <form onSubmit={onSubmit}>
      {/* OTP boxes */}
      <label className="mb-2 block text-sm font-bold text-[#14201A] dark:text-[hsl(var(--text))]">
        {t('loginPage.oneTimePassword')}
      </label>
      <div className="grid grid-cols-6 gap-2 sm:gap-3">
        {digits.map((d, i) => {
          const filled = d !== " ";
          const active = i === activeIndex;
          return (
            <button
              key={i}
              type="button"
              onClick={() => inputRef.current?.focus()}
              className={cn(
                "flex h-14 items-center justify-center rounded-xl border text-2xl font-bold text-[#14201A] transition-shadow focus:outline-none dark:text-[hsl(var(--text))]",
                active
                  ? "border-primary bg-white ring-4 ring-primary/15 dark:bg-[hsl(var(--surface))]"
                  : filled
                    ? "border-[#E4E2D8] bg-white dark:border-[hsl(var(--border-subtle))] dark:bg-[hsl(var(--surface))]"
                    : "border-[#E4E2D8] bg-[#FAF9F5] dark:border-[hsl(var(--border-subtle))] dark:bg-[hsl(var(--surface-variant))]",
              )}
            >
              {filled ? d : ""}
            </button>
          );
        })}
      </div>
      <input
        ref={inputRef}
        type="tel"
        inputMode="numeric"
        pattern="[0-9]*"
        name="otp"
        value={otp}
        onChange={(e) =>
          setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))
        }
        autoComplete="one-time-code"
        className="sr-only"
        maxLength={6}
      />

      {/* Resend row */}
      <div className="mt-4 flex items-center justify-between text-sm">
        <span className="flex items-center gap-1.5 text-[13px] text-[#55605A] dark:text-[hsl(var(--text-secondary))]">
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          {countdown.active ? (
            <>
              Resend code in{" "}
              <strong className="font-bold text-[#14201A] dark:text-[hsl(var(--text))]">
                {formatCountdown(countdown.secs)}
              </strong>
            </>
          ) : (
            t('loginPage.didnReceiveItResend')
          )}
        </span>
        <button
          type="button"
          onClick={onResend}
          disabled={countdown.active || loading}
          className={cn(
            "text-[13px] font-bold transition-colors",
            countdown.active
              ? "cursor-not-allowed text-[#7A827C]"
              : "text-primary hover:underline dark:text-emerald-300",
          )}
        >
          {t('auth.resendOtp')}
        </button>
      </div>

      <Button
        type="submit"
        size="lg"
        className={cn(PRIMARY_BUTTON, "mt-5")}
        disabled={loading || otp.length < 6}
      >
        {loading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" /> {t('userDetailPage.verifying')}
          </>
        ) : (
          "Verify & continue"
        )}
      </Button>

      {/* SMS can be accepted by the gateway and still never arrive, so the email code is always offered. */}
      {onUseEmail && (
        <div className="mt-4 flex items-center gap-3 rounded-xl border border-[#F2B544]/50 bg-[#FFF6DD] px-4 py-3 text-sm text-[#5C3D00] dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200">
          <Mail className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            SMS not arriving?{" "}
            <button
              type="button"
              onClick={onUseEmail}
              disabled={loading}
              className="font-bold underline underline-offset-2 hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {t('loginPage.getthecodebyemailinstead')}
            </button>
          </span>
        </div>
      )}
    </form>
  );
}

// ─── Main ──────────────────────────────────────────────────────────────────

// Mobile OTP failures that an email OTP can work around: SMS delivery that failed
// or timed out, and the per-number OTP request limit.
const EMAIL_FALLBACK_ERROR_CODES = new Set(["OTP_DELIVERY_FAILED", "OTP_RATE_LIMITED"]);
const EMAIL_FALLBACK_STATUSES = new Set([408, 429]);

// Returns true when the email login fallback is worth offering for an OTP request error.
function canUseEmailFallback(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const { status, data } = err as { status?: number; data?: { code?: string } };
  return (
    (status !== undefined && EMAIL_FALLBACK_STATUSES.has(status)) ||
    (data?.code !== undefined && EMAIL_FALLBACK_ERROR_CODES.has(data.code))
  );
}

export function LoginPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isAnveshanLogin = searchParams.get("isAnveshan") === "true";
  const brandFeatures = isAnveshanLogin ? ANVESHAN_FEATURES : FEATURES;
  const { login } = useAuth();
  const { theme, toggleTheme } = useTheme();

  const [step, setStep] = useState<1 | 2>(1);
  const [otpDelivery, setOtpDelivery] = useState<"phone" | "email">("phone");
  const location = useLocation();
  // "Check again" on the Anveshan phase gate returns here with the number filled in.
  const prefilledMobile = (location.state as { mobileNumber?: string } | null)?.mobileNumber ?? "";
  const [mobile, setMobile] = useState(prefilledMobile);
  const [otp, setOtp] = useState("");
  const [loading, setLoading] = useState(false);
  const [emailFallbackOpen, setEmailFallbackOpen] = useState(false);
  // True when the user picked "Continue with email" instead of SMS failing first.
  const [emailChosenFirst, setEmailChosenFirst] = useState(false);
  const [emailFallbackLoading, setEmailFallbackLoading] = useState(false);
  // Masked address from the server, shown on the code screen.
  const [linkedEmail, setLinkedEmail] = useState("");
  const [emailFallbackError, setEmailFallbackError] = useState("");
  // Masked address the dialog offers to send the code to, looked up when it opens.
  const [fallbackEmail, setFallbackEmail] = useState("");
  const [fallbackEmailLoading, setFallbackEmailLoading] = useState(false);
  // Anveshan candidate whose email is only used after the Ground Truth Module.
  const [anveshanPhasePending, setAnveshanPhasePending] = useState(false);
  const sendEmailCodeRef = useRef<HTMLButtonElement>(null);
  const countdown = useCountdown();
  const [legalDoc, setLegalDoc] = useState<"terms" | "privacy" | null>(null);

  async function handleSendOtp(e?: React.FormEvent) {
    e?.preventDefault();
    const cleaned = mobile.replace(/\D/g, "").slice(0, 10);
    if (!/^[6-9]\d{9}$/.test(cleaned)) {
      toast.error(t('loginPage.mobileNumberMustBe'));
      return;
    }
    setLoading(true);
    try {
      const res = await authApi.requestOtp(cleaned, false);
      if (res.otp) console.log(`[OTP] ${res.otp} for +91 ${cleaned}`);
      setOtpDelivery("phone");
      setStep(2);
      countdown.start();
      toast.success(t('loginPage.otpSentToYour'));
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to send OTP"));
      if (canUseEmailFallback(err)) {
        setEmailChosenFirst(false);
        setEmailFallbackOpen(true);
      }
    } finally {
      setLoading(false);
    }
  }

  // "Continue with email" on the first screen: needs a valid number to look up the linked email.
  function handleChooseEmail() {
    const cleaned = mobile.replace(/\D/g, "").slice(0, 10);
    if (!/^[6-9]\d{9}$/.test(cleaned)) {
      toast.error(t('loginPage.mobileNumberMustBe'));
      return;
    }
    setEmailChosenFirst(true);
    setEmailFallbackOpen(true);
  }

  // Leaves the email option: tries the SMS again from the first screen, or returns to the
  // SMS code screen when a code was already sent.
  function handleContinueWithPhone() {
    setEmailFallbackOpen(false);
    setEmailFallbackError("");
    setAnveshanPhasePending(false);
    if (step === 1) void handleSendOtp();
  }

  // Shows why the email option is unavailable inside the dialog, or as a toast for other errors.
  function showEmailFallbackError(err: unknown, fallbackMessage: string) {
    const code = (err as { data?: { code?: string } })?.data?.code;
    if (code === "EMAIL_NOT_LINKED") {
      setEmailFallbackError(getErrorMessage(err, "No email is linked with this account."));
    } else if (code === "ANVESHAN_PHASE_PENDING") {
      setAnveshanPhasePending(true);
    } else {
      toast.error(getErrorMessage(err, fallbackMessage));
    }
  }

  // Looks up the masked linked email each time the dialog opens, before any code is sent.
  useEffect(() => {
    if (!emailFallbackOpen) return;
    let cancelled = false;
    setFallbackEmail("");
    setEmailFallbackError("");
    setAnveshanPhasePending(false);
    setFallbackEmailLoading(true);
    authApi
      .previewEmailLoginFallback(mobile)
      .then(({ maskedEmail }) => {
        if (!cancelled) setFallbackEmail(maskedEmail);
      })
      .catch((err: unknown) => {
        if (!cancelled) showEmailFallbackError(err, "Unable to check the linked email");
      })
      .finally(() => {
        if (!cancelled) setFallbackEmailLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // Runs only when the dialog opens; the number cannot change while it is open.
  }, [emailFallbackOpen]);

  async function handleEmailFallback() {
    setEmailFallbackLoading(true);
    setEmailFallbackError("");
    setAnveshanPhasePending(false);
    try {
      const { maskedEmail } = await authApi.requestEmailLoginFallback(mobile);
      setLinkedEmail(maskedEmail ?? "your linked email");
      setEmailFallbackOpen(false);
      setOtpDelivery("email");
      setOtp("");
      setStep(2);
      countdown.start();
      toast.success(`OTP sent to ${maskedEmail ?? "your linked email"}`);
    } catch (err) {
      showEmailFallbackError(err, "Unable to send an email OTP");
    } finally {
      setEmailFallbackLoading(false);
    }
  }

  // async function handleVerifyOtp(e: React.FormEvent) {
  //   e.preventDefault();
  //   const cleaned = otp.replace(/\D/g, "").slice(0, 6);
  //   if (cleaned.length !== 6) {
  //     toast.error("Enter the 6-digit OTP");
  //     return;
  //   }
  //   setLoading(true);
  //   try {
  //     const res = await authApi.verifyOtp(mobile, cleaned);

  //     if ("requiresRegistration" in res && res.requiresRegistration) {
  //       if (res.role === "user") {
  //         navigate("/home", { state: { mobileNumber: mobile }, replace: true });
  //       } else {
  //         toast.error(
  //           "Your account is not yet activated. Please contact your administrator.",
  //         );
  //       }
  //       return;
  //     }

  //     const tokens = res.tokens!;
  //     const user = res.user!;
  //     login(
  //       { accessToken: tokens.accessToken, refreshToken: tokens.refreshToken },
  //       { ...user, token: tokens.accessToken },
  //     );

  //     if (user.role === "user") {
  //       toast.success("Welcome back!");
  //       navigate("/home", { replace: true });
  //     } else {
  //       toast.success("Welcome back!");
  //       navigate("/dashboard", { replace: true });
  //     }
  //   } catch (err) {
  //     toast.error(getErrorMessage(err, "Invalid OTP"));
  //     setOtp("");
  //   } finally {
  //     setLoading(false);
  //   }
  // }


  async function handleVerifyOtp(e: React.FormEvent) {
  e.preventDefault();
  const cleaned = otp.replace(/\D/g, "").slice(0, 6);
  if (cleaned.length !== 6) {
    toast.error(t('loginPage.enterTheDigitOtp'));
    return;
  }
  setLoading(true);
  try {
    // An email OTP from the fallback signs in through the same flow as an SMS OTP.
    const res =
      otpDelivery === "email"
        ? await authApi.verifyEmailLoginFallback(mobile, cleaned)
        : await authApi.verifyOtp(mobile, cleaned);

    if ("requiresRegistration" in res && res.requiresRegistration) {
      if (res.tempToken) {
        setRegistrationToken(res.tempToken);
      }
      if (res.anveshanPhaseInfo && !res.anveshanPhaseInfo.eligible) {
        navigate("/home/anveshan-phase-gate", {
          state: { ...res.anveshanPhaseInfo, mobileNumber: mobile, tempToken: res.tempToken },
          replace: true,
        });
        return;
      }
      if (res.role === "user") {
        navigate("/home", { state: { mobileNumber: mobile, tempToken: res.tempToken }, replace: true });
      } else {
        toast.error(
          t('loginPage.yourAccountIsNot'),
        );
      }
      return;
    }

    const tokens = res.tokens!;
    const user = res.user!;
    login(
      { accessToken: tokens.accessToken, refreshToken: tokens.refreshToken },
      { ...user, token: tokens.accessToken },
    );

    if (res.anveshanPhaseInfo && !res.anveshanPhaseInfo.eligible) {
      navigate("/home/anveshan-phase-gate", {
        state: { ...res.anveshanPhaseInfo, mobileNumber: mobile },
        replace: true,
      });
      return;
    }

    if (user.role === "user") {
      toast.success(t('loginPage.welcomeBack'));
      navigate("/home", { replace: true });
    } else {
      toast.success(t('loginPage.welcomeBack'));
      navigate("/dashboard", { replace: true });
    }
  } catch (err) {
    toast.error(getErrorMessage(err, "Invalid OTP"));
    setOtp("");
  } finally {
    setLoading(false);
  }
}

  async function handleResend() {
    if (countdown.active) return;
    setOtp("");
    setLoading(true);
    try {
      if (otpDelivery === "email") {
        const { maskedEmail } = await authApi.requestEmailLoginFallback(mobile);
        setLinkedEmail(maskedEmail ?? "your linked email");
      } else {
        const res = await authApi.requestOtp(mobile, false);
        if (res.otp) console.log(`[OTP] ${res.otp} for +91 ${mobile}`);
      }
      countdown.start();
      toast.success(t('loginPage.newOtpSent'));
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to resend OTP"));
    } finally {
      setLoading(false);
    }
  }

  function handleBack() {
    setStep(1);
    setOtp("");
    setOtpDelivery("phone");
    countdown.stop();
  }

  const otpTarget = otpDelivery === "phone" ? `+91 ${mobile}` : linkedEmail;

  return (
    <div className="relative flex min-h-screen w-screen flex-col bg-[#0B3B27] lg:h-screen lg:flex-row lg:overflow-hidden lg:bg-[#F6F5EF] dark:lg:bg-background">
      {/* ── Mobile header (brand + headline) ──────────────────────────── */}
      <header className="relative overflow-hidden px-6 pb-14 pt-6 text-[#F1F5EE] lg:hidden">
        <img
          src={loginWavesUrl}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 top-6 w-[640px] max-w-none opacity-[0.14]"
        />
        <div className="relative flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img src={markUrl} alt="" className="h-11 w-11" draggable={false} />
            <span className={cn(FONT_HEADING, "text-xl font-bold")}>{t('app.name')}</span>
          </div>
          <ThemeToggle
            theme={theme}
            onToggle={toggleTheme}
            className="border-white/25 bg-white/10 text-[#F1F5EE] hover:bg-white/20"
          />
        </div>
        <h1 className={cn(FONT_HEADING, "relative mt-7 text-[28px] font-bold leading-tight")}>
          Submit questions.
          <br />
          Earn rewards.
        </h1>
        <p className="relative mt-2 max-w-xs text-[15px] leading-snug text-[#C4D6CA]">
          {isAnveshanLogin ? ANVESHAN_TAGLINE : "Unique questions earn ₹1–₹10 each, in 22 Indian languages."}
        </p>
      </header>

      {/* ── Desktop brand panel ───────────────────────────────────────── */}
      <aside className="relative hidden w-1/2 shrink-0 flex-col overflow-hidden bg-[#0B3B27] px-14 py-12 text-[#F1F5EE] lg:flex">
        <img
          src={loginWavesUrl}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute left-[18%] top-[51%] w-[640px] max-w-none opacity-[0.14]"
        />

        <div className="relative flex items-center gap-3">
          <img src={markUrl} alt="" className="h-11 w-11" draggable={false} />
          <span className={cn(FONT_HEADING, "text-[22px] font-bold")}>{t('app.name')}</span>
        </div>

        <div className="relative flex flex-1 flex-col justify-center py-10">
          <p className="text-[13px] font-bold uppercase tracking-wide text-[#F2B544]">
            {isAnveshanLogin ? ANVESHAN_TAGLINE : "Question collection platform"}
          </p>
          <h1 className={cn(FONT_HEADING, "mt-5 text-[44px] font-bold leading-[1.15]")}>
            Your farming questions
            <br />
            are worth rewards.
          </h1>
          <p className="mt-6 max-w-md text-[17px] leading-relaxed text-[#C4D6CA]">
            Submit the questions you face in the field, by voice or text, in your own language. Every unique question
            that gets approved earns you money.
          </p>

          <ul className="mt-10 grid max-w-xl grid-cols-2 gap-4">
            {brandFeatures.map(({ icon: Icon, heading, body }) => (
              <li
                key={heading}
                className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/[0.06] p-4"
              >
                <Icon className="mt-0.5 h-[18px] w-[18px] shrink-0 text-[#F2B544]" aria-hidden="true" />
                <div>
                  <p className="text-[15px] font-bold leading-tight">{heading}</p>
                  <p className="mt-1 text-[13px] leading-snug text-[#B9CBBF]">{body}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-[13px] text-[#9FB5A7]">
          &copy; {new Date().getFullYear()} {isAnveshanLogin ? t('anveshanCompletionScreen.annadathaAnveshan') : t('app.name')} · Built for India's farmers
        </p>
      </aside>

      {/* ── Form panel ────────────────────────────────────────────────── */}
      <section className="relative -mt-8 flex flex-1 flex-col rounded-t-[32px] bg-[#F6F5EF] px-6 pb-6 pt-8 dark:bg-background lg:mt-0 lg:rounded-none lg:px-14 lg:py-8">
        {/* Top row: back link (step 2) + theme toggle (desktop) */}
        <div className={cn("min-h-11 items-center justify-between", step === 2 ? "flex" : "hidden lg:flex")}>
          {step === 2 ? (
            <button
              type="button"
              onClick={handleBack}
              className="inline-flex items-center gap-2 text-sm text-[#14201A] hover:underline dark:text-[hsl(var(--text))]"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" /> {t('common.back')}
            </button>
          ) : (
            <span />
          )}
          <ThemeToggle
            theme={theme}
            onToggle={toggleTheme}
            className="hidden border-[#E4E2D8] bg-white text-[#14201A] hover:bg-white/70 dark:border-[hsl(var(--border-subtle))] dark:bg-[hsl(var(--surface))] dark:text-[hsl(var(--text))] lg:flex"
          />
        </div>

        <main className="flex flex-1 flex-col lg:items-center lg:justify-center">
          <div className="flex w-full max-w-[420px] flex-1 flex-col lg:flex-none">
            <AnimatePresence mode="wait">
              <motion.div
                key={step}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.14 }}
              >
                {step === 1 ? (
                  <>
                    <h2 className={cn(FONT_HEADING, "text-2xl font-bold text-[#14201A] dark:text-[hsl(var(--text))] lg:text-[32px]")}>
                      Welcome back
                    </h2>
                    <p className="mb-6 mt-1 text-[15px] text-[#55605A] dark:text-[hsl(var(--text-secondary))] lg:text-base">
                      Sign in with your mobile number. We'll text you a one-time code.
                    </p>
                    <StepMobile
                      mobile={mobile}
                      setMobile={setMobile}
                      loading={loading}
                      onSubmit={handleSendOtp}
                      onUseEmail={handleChooseEmail}
                    />
                  </>
                ) : (
                  <>
                    <span
                      aria-hidden="true"
                      className="mb-5 flex h-[52px] w-[52px] items-center justify-center rounded-xl bg-primary/[0.12] text-primary dark:text-emerald-300"
                    >
                      {otpDelivery === "phone" ? <Smartphone className="h-6 w-6" /> : <Mail className="h-6 w-6" />}
                    </span>
                    <h2 className={cn(FONT_HEADING, "text-2xl font-bold text-[#14201A] dark:text-[hsl(var(--text))] lg:text-[32px]")}>
                      Enter verification code
                    </h2>
                    <p className="mt-1 text-[15px] text-[#55605A] dark:text-[hsl(var(--text-secondary))] lg:text-base">
                      {otpDelivery === "phone" ? "We sent a 6-digit code by SMS to " : "We sent a 6-digit code to "}
                      <strong className="font-bold text-[#14201A] dark:text-[hsl(var(--text))]">{otpTarget}</strong>.
                    </p>
                    <button
                      type="button"
                      onClick={handleBack}
                      className="mb-6 mt-0.5 text-[15px] font-bold text-primary underline underline-offset-2 dark:text-emerald-300 lg:text-base"
                    >
                      {t('loginPage.change')}
                    </button>
                    <StepOtp
                      otp={otp}
                      setOtp={setOtp}
                      loading={loading}
                      countdown={countdown}
                      onSubmit={handleVerifyOtp}
                      onResend={handleResend}
                      onUseEmail={otpDelivery === "phone" ? () => setEmailFallbackOpen(true) : undefined}
                    />
                  </>
                )}
              </motion.div>
            </AnimatePresence>

            {/* Legal (step 1 only — step 2 has it in the footer) */}
            {step === 1 && (
              <p className="mt-auto pt-8 text-center text-xs text-[#55605A] dark:text-[hsl(var(--text-tertiary))] lg:mt-0 lg:text-left lg:text-[13px]">
                By continuing you agree to our{" "}
                <button
                  type="button"
                  onClick={() => setLegalDoc("terms")}
                  className="text-primary underline underline-offset-2 dark:text-emerald-300"
                >{t('loginPage.terms')}</button>{" "}
                and{" "}
                <button
                  type="button"
                  onClick={() => setLegalDoc("privacy")}
                  className="text-primary underline underline-offset-2 dark:text-emerald-300"
                >{t('profile.privacyPolicy')}</button>.
              </p>
            )}
          </div>
        </main>

        {/* Footer links */}
        <footer className="flex items-center justify-center gap-6 pt-6 text-[13px] text-[#55605A] dark:text-[hsl(var(--text-secondary))]">
          {step === 2 && (
            <>
              <button type="button" onClick={() => setLegalDoc("terms")} className="hover:underline">
                {t('loginPage.terms')}
              </button>
              <button type="button" onClick={() => setLegalDoc("privacy")} className="hover:underline">
                {t('profile.privacyPolicy')}
              </button>
            </>
          )}
          <Link to={isAnveshanLogin ? "/login" : "/login?isAnveshan=true"} className="hover:underline">
            {isAnveshanLogin ? "Back to farmer login" : "Field researcher (Anveshan) login"}
          </Link>
        </footer>
      </section>

      {/* Legal document modals */}
      <LegalDocumentModal
        type={legalDoc ?? "terms"}
        open={legalDoc !== null}
        onOpenChange={(open) => !open && setLegalDoc(null)}
      />

      <Dialog
        open={emailFallbackOpen}
        onOpenChange={(open) => {
          setEmailFallbackOpen(open);
          if (!open) {
            setEmailFallbackError("");
            setAnveshanPhasePending(false);
          }
        }}
      >
        <DialogContent
          className="gap-0 overflow-hidden p-0 sm:max-w-md"
          // Focus the main action, so Enter sends the email code.
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            sendEmailCodeRef.current?.focus();
          }}
        >
          <div className="px-5 pb-6 pt-7 sm:px-6">
            <DialogHeader className="items-center space-y-1 text-center">
              <span
                aria-hidden="true"
                className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary ring-8 ring-primary/5 dark:text-emerald-300"
              >
                <Mail className="h-5 w-5" />
              </span>
              <DialogTitle className="text-lg sm:text-xl">Get your code by email</DialogTitle>
              <DialogDescription className="max-w-sm text-sm leading-relaxed">
                {step === 2
                  ? "SMS not arriving? "
                  : emailChosenFirst
                    ? ""
                    : `We could not send an SMS to +91 ${mobile} right now. `}
                We can send the sign-in code to the email linked to this account instead.
              </DialogDescription>
            </DialogHeader>
            {fallbackEmailLoading && (
              <div
                role="status"
                className="mx-auto mt-5 flex h-11 max-w-xs items-center justify-center gap-2 rounded-lg border border-border-subtle bg-surface-variant/40 text-sm text-text-secondary"
              >
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Checking linked email
              </div>
            )}
            {!fallbackEmailLoading && fallbackEmail && (
              <div className="mx-auto mt-5 flex max-w-xs items-center gap-3 rounded-lg border border-border-subtle bg-surface-variant/40 px-3 py-2.5">
                <Mail className="h-4 w-4 shrink-0 text-primary dark:text-emerald-300" aria-hidden="true" />
                <div className="min-w-0 text-left">
                  <p className="text-xs text-text-tertiary">Code will be sent to</p>
                  <p className="truncate text-sm font-medium text-text">{fallbackEmail}</p>
                </div>
              </div>
            )}
            {emailFallbackError && (
              <div
                role="alert"
                className="mt-5 flex items-start gap-2 rounded-lg border border-amber-300/60 bg-amber-50 px-3 py-2.5 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{emailFallbackError} You can link one from your profile after you sign in.</span>
              </div>
            )}
            {anveshanPhasePending && (
              <div
                role="alert"
                className="mt-5 rounded-lg border border-primary/25 bg-primary/5 px-3 py-3 text-sm text-text dark:border-emerald-400/30"
              >
                <div className="flex items-start gap-2">
                  <Sprout className="mt-0.5 h-4 w-4 shrink-0 text-primary dark:text-emerald-300" aria-hidden="true" />
                  <p className="leading-relaxed">
                    Your account needs to be in the <strong>{ANVESHAN_TAGLINE}</strong> on the Anveshan platform to
                    receive sign-in codes by email.
                  </p>
                </div>
                <a
                  href={ANVESHAN_PLATFORM_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ml-6 mt-3 inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                >
                  Go to Anveshan
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
              </div>
            )}
          </div>
          <div className="flex flex-col-reverse gap-2 border-t border-border-subtle bg-surface-variant/40 px-5 py-4 sm:flex-row sm:justify-end sm:px-6">
            <Button variant="outline" className="h-10" onClick={handleContinueWithPhone} disabled={emailFallbackLoading}>
              <Smartphone className="h-4 w-4" aria-hidden="true" />
              Continue with phone
            </Button>
            <Button
              ref={sendEmailCodeRef}
              className="h-10 min-w-44"
              onClick={() => void handleEmailFallback()}
              disabled={
                emailFallbackLoading || fallbackEmailLoading || !fallbackEmail || !!emailFallbackError || anveshanPhasePending
              }
            >
              {emailFallbackLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Mail className="h-4 w-4" aria-hidden="true" />
              )}
              {emailFallbackLoading ? "Sending code" : "Send code to email"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
