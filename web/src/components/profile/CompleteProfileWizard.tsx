/**
 * Complete-profile wizard (self-contained).
 *
 * Extracted from the legacy `PublicRegisterPage` so it can be hosted
 * inside a Dialog modal on the `/home` dashboard instead of being a
 * standalone full-screen page. The wizard has 4 steps:
 *   1. Category (Farmer / FPO / Student / Volunteer / NGO)
 *   2. Location (State → District → Block → Village → KVK)
 *   3. About-you (Name / Username / Gender / Age / category-specific fields)
 *   4. Language + consent (final submission)
 *
 * The wizard is responsible for:
 *   • managing its own form state + LGD cascading loaders
 *   • calling `authApi.register(payload)`
 *   • `login(...)` so the public user is authenticated immediately
 *   • navigating to `/home/verification-pending` on success
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { authApi, lgdApi, getErrorMessage, clearRegistrationToken } from "@/api/client";
import type {
  LgdDistrict,
  LgdKvk,
  LgdSubDistrict,
  LgdVillage,
} from "@/api/client";
import { useAuth } from "@/context/AuthContext";
import { StudentIdUploadField } from "@/components/profile/StudentIdUploadField";
import { FarmerIdUploadField } from "@/components/profile/FarmerIdUploadField";
import type {
  FarmerIdExtractedFields,
  FarmerIdUploadResponse,
  StudentIdExtractedFields,
  StudentIdUploadResponse,
} from "@/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  SearchableSelect,
  MultiSearchableSelect,
} from "@/components/ui/multi-searchable-select";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  CheckCircle2,
  Leaf,
  Users,
  GraduationCap,
  HandHeart,
  Building2,
  Loader2,
  ArrowLeft,
  ArrowRight,
  User as UserIcon,
  Check,
  Languages,
  Sparkles,
  Clock,
  Gift,
  Bell,
  Mail,
} from "lucide-react";
import { toast } from "sonner";
import { BrandLogo } from "@/components/BrandLogo";
import { CropImage } from "@/components/CropImage";
import { CropPickerModal } from "@/components/ui/crop-picker-modal";
import { LegalDocumentModal } from "@/components/ui/legal-document-modal";
import {
  LANGUAGES,
  USER_CATEGORIES,
  GENDER_OPTIONS,
  SUPPORTED_STATES,
  CROPS,
  COURSE_OPTIONS,
  ORG_TYPE_OPTIONS,
  SEASONS,
} from "@/constants/public";
import type { UserCategory } from "@/types";
import { LogOut } from "lucide-react";
import { SignOutDialog } from "@/components/SignOutDialog";
import { useLanguage } from "@/hooks/useLanguage";
import type { SupportedLanguageCode } from "@/i18n";
import {
  clearProfileDraft,
  getProfileDraft,
  saveProfileDraft,
} from "@/utils/profileDraft";
import { useTranslation } from 'react-i18next';
const TOTAL_STEPS = 4;
const STEP_KEYS = [
  "Tell us about yourself",
  "Where are you from?",
  "About you",
  "Language & Consent",
];
export const OTHER_VALUE = "__other__";
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMAIL_OTP_RESEND_SECONDS = 30;

interface WizardFormState {
  category: UserCategory | "";
  state: string;
  district: string;
  districtCode: string;
  block: string;
  village: string;
  kvk: string;
  name: string;
  username: string;
  email: string;
  emailVerified: boolean;
  gender: "" | "male" | "female" | "other";
  age: string;
  farmSize: string;
  cropType: string[];
  farmerIdNumber: string;
  farmerIdCardUrl: string;
  courseName: string;
  courseNameOther: string;
  collegeName: string;
  universityName: string;
  studentIdCardUrl: string;
  organisationType: string;
  organisationTypeOther: string;
  organizationName: string;
  organizationRole: string;
  numberOfFarmers: string;
  /** Multi-select: the user may operate in more than one Indian state. */
  organizationState: string[];
  organizationBlock: string;
  organizationVillage: string;
  season: string;
  volunteerCropType: string[];
  languagePreference: string;
  consentGiven: boolean;
}

const INITIAL_FORM: WizardFormState = {
  category: "",
  state: "",
  district: "",
  districtCode: "",
  block: "",
  village: "",
  kvk: "",
  name: "",
  username: "",
  email: "",
  emailVerified: false,
  gender: "",
  age: "",
  farmSize: "",
  cropType: [],
  farmerIdNumber: "",
  farmerIdCardUrl: "",
  courseName: "",
  courseNameOther: "",
  collegeName: "",
  universityName: "",
  studentIdCardUrl: "",
  organisationType: "",
  organisationTypeOther: "",
  organizationName: "",
  organizationRole: "",
  numberOfFarmers: "",
  organizationState: [],
  organizationBlock: "",
  organizationVillage: "",
  season: "",
  volunteerCropType: [],
  languagePreference: "en",
  consentGiven: false,
};

interface WizardDraft {
  mobileNumber: string;
  step: 1 | 2 | 3 | 4;
  form: WizardFormState;
  districtFreeText: boolean;
  blockFreeText: boolean;
  villageFreeText: boolean;
  kvkFreeText: boolean;
}

function readDraft(mobileNumber: string): WizardDraft | null {
  const draft = getProfileDraft<WizardDraft>();
  return draft && draft.mobileNumber === mobileNumber ? draft : null;
}

type SetField =<K extends keyof WizardFormState>(
  k: K,
  v: WizardFormState[K],
) => void;

function CategoryIcon({
  value,
  className,
}: {
  value: UserCategory;
  className?: string;
}) {
  const map: Record<UserCategory, JSX.Element> = {
    farmer: <Leaf className={className} />,
    fpo: <Users className={className} />,
    student: <GraduationCap className={className} />,
    volunteer: <HandHeart className={className} />,
    ngo: <Building2 className={className} />,
  };
  return map[value] ?? <UserIcon className={className} />;
}

interface WizardFormStateProps {
  form: WizardFormState;
  errors: Record<string, string>;
  usernameStatus: "idle" | "checking" | "available" | "taken";
  usernameSuggestions: string[];
  districts: LgdDistrict[];
  blocks: LgdSubDistrict[];
  villages: LgdVillage[];
  kvks: LgdKvk[];
  loadingDistricts: boolean;
  loadingBlocks: boolean;
  loadingVillages: boolean;
  loadingKvks: boolean;
  organizationDistricts: LgdDistrict[];
  loadingOrganizationDistricts: boolean;
  loadOrganizationDistricts: (stateName: string) => Promise<void>;
  setField: SetField;
  loadDistricts: (stateName: string) => Promise<void>;
  loadBlocks: (districtCode: string) => Promise<void>;
  loadVillages: (blockCode: string) => Promise<void>;
  loadKvks: (districtCode: string) => Promise<void>;
  cropPickerOpen: boolean;
  setCropPickerOpen: (open: boolean) => void;
  volunteerCropPickerOpen: boolean;
  setVolunteerCropPickerOpen: (open: boolean) => void;
  setLegalModal: (type: "terms" | "privacy" | null) => void;
  districtFreeText: boolean;
  setDistrictFreeText: (v: boolean) => void;
  blockFreeText: boolean;
  setBlockFreeText: (v: boolean) => void;
  villageFreeText: boolean;
  setVillageFreeText: (v: boolean) => void;
  kvkFreeText: boolean;
  setKvkFreeText: (v: boolean) => void;
  /**
   * Switch the whole app's i18n language immediately (and persist to
   * localStorage `appLanguage`). Called from Step 4's language <Select> so the
   * entire UI re-renders in the chosen language as soon as the user picks
   * one — not just on form submit.
   */
  setLanguage: (code: SupportedLanguageCode) => Promise<void>;
  crops: Crop[];
  emailOtpSent: boolean;
  emailOtp: string;
  setEmailOtp: (v: string) => void;
  sendingEmailOtp: boolean;
  verifyingEmailOtp: boolean;
  emailResendSeconds: number;
  onSendEmailOtp: () => Promise<void>;
  onVerifyEmailOtp: () => Promise<void>;
  onChangeEmail: () => void;
  onEmailInputChange: (value: string) => void;
  studentIdPreviewUrl: string | null;
  studentIdOcr: StudentIdUploadResponse["ocr"] | null;
  onStudentIdUploaded: (res: StudentIdUploadResponse) => void;
  onApplyDetectedStudentFields: (fields: StudentIdExtractedFields) => void;
  farmerIdPreviewUrl: string | null;
  farmerIdOcr: FarmerIdUploadResponse["ocr"] | null;
  onFarmerIdUploaded: (res: FarmerIdUploadResponse) => void;
  onApplyDetectedFarmerFields: (fields: FarmerIdExtractedFields) => void;
}

const REGISTRATION_CATEGORIES = USER_CATEGORIES.filter(
  (c) => c.value === "farmer" || c.value === "student",
);

function Step1({ form, errors, setField }: WizardFormStateProps) {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <p className="text-xs sm:text-xs sm:text-sm text-muted-foreground">{t('completeProfileWizard.pickTheOptionThat')}</p>
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3">
        {REGISTRATION_CATEGORIES.map((c) => {
          const active = form.category === c.value;
          return (
            <button
              key={c.value}
              type="button"
              onClick={() => setField("category", c.value)}
              className={cn(
                "flex items-center gap-2.5 sm:gap-3 rounded-xl border-2 px-3 py-2.5 sm:px-4 sm:py-3.5 text-left transition-all",
                active
                  ? `${c.ring} border-emerald-300 bg-emerald-50/60 dark:border-emerald-700 dark:bg-emerald-950/20 shadow-sm`
                  : "border-border hover:border-emerald-200 hover:shadow-sm",
              )}
            >
              <div
                className={cn(
                  "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg sm:h-11 sm:w-11 sm:rounded-xl",
                  active ? c.iconBg.replace("text-", "bg-") : c.iconBg,
                  active ? c.iconColor : c.iconColor,
                )}
              >
                <CategoryIcon
                  value={c.value}
                  className="h-4 w-4 sm:h-5 sm:w-5"
                />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs sm:text-xs sm:text-sm font-semibold text-foreground leading-tight">
                  {c.label}
                </p>
                <p className="mt-0.5 text-[11px] sm:text-[11px] sm:text-xs text-muted-foreground leading-snug">
                  {c.description}
                </p>
              </div>
              {active && (
                <CheckCircle2 className="h-4 w-4 sm:h-5 sm:w-5 text-emerald-600 shrink-0" />
              )}
            </button>
          );
        })}
      </div>
      {errors.category && (
        <p className="text-xs sm:text-xs sm:text-sm text-destructive">
          {errors.category}
        </p>
      )}
    </div>
  );
}

function Step2({
  form,
  errors,
  districts,
  blocks,
  villages,
  kvks,
  loadingDistricts,
  loadingBlocks,
  loadingVillages,
  loadingKvks,
  setField,
  loadDistricts,
  loadBlocks,
  loadVillages,
  loadKvks,
  districtFreeText,
  setDistrictFreeText,
  blockFreeText,
  setBlockFreeText,
  villageFreeText,
  setVillageFreeText,
  kvkFreeText,
  setKvkFreeText,
}: WizardFormStateProps) {
  const { t } = useTranslation();
  // Free-text entry replaces the list only while the backend has no options for that field.
  const districtManual = districtFreeText && districts.length === 0;
  const blockManual = blockFreeText && blocks.length === 0;
  const villageManual = villageFreeText && villages.length === 0;
  const kvkManual = kvkFreeText && kvks.length === 0;
  return (
    <div className="space-y-4">
      <p className="text-xs sm:text-xs sm:text-sm text-muted-foreground">{t('completeProfileWizard.weLlUseThis')}</p>

      {/* State */}
      <div className="space-y-1.5">
        <Label>
          State <span className="text-destructive">*</span>
        </Label>
        <SearchableSelect
          items={SUPPORTED_STATES.map((s) => ({
            value: s.value,
            label: s.label,
          }))}
          value={form.state}
          onValueChange={(v) => {
            setField("state", v);
            setField("district", "");
            setField("districtCode", "");
            loadDistricts(v);
          }}
          placeholder={t('completeProfileWizard.searchState')}
          disabled={loadingDistricts}
          loading={loadingDistricts}
        />
        {errors.state && (
          <p className="text-xs sm:text-xs sm:text-sm text-destructive">
            {errors.state}
          </p>
        )}
      </div>

      {/* District */}
      <div className="space-y-1.5">
        <Label>
          District <span className="text-destructive">*</span>
        </Label>
        {/* Free-text input when backend returned no data */}
        {districtManual ? (
          <Input
            value={form.district}
            onChange={(e) => setField("district", e.target.value)}
            placeholder={t('completeProfileWizard.typeDistrictName')}
            className="bg-surface dark:bg-surface"
          />
        ) : (
          <SearchableSelect
            items={districts.map((d) => ({ value: d.name, label: d.name }))}
            value={form.district}
            onValueChange={(v) => {
              const d = districts.find((x) => x.name === v);
              setField("district", v);
              setField("districtCode", d?.code ?? "");
              loadBlocks(d?.code ?? "");
            }}
            placeholder={!form.state ? t('completeProfileWizard.chooseStateFirst') : t('completeProfileWizard.searchDistrict')}
            disabled={!form.state || loadingDistricts}
            loading={loadingDistricts}
            allowFreeText={
              !districtFreeText &&
              districts.length === 0 &&
              !loadingDistricts &&
              !!form.state
            }
            onFreeTextEntry={() => {
              setDistrictFreeText(true);
              setField("district", "");
            }}
          />
        )}
        {errors.district && (
          <p className="text-xs sm:text-xs sm:text-sm text-destructive">
            {errors.district}
          </p>
        )}
      </div>

      {/* Block — farmers only */}
      {form.category === "farmer" && (
        <div className="space-y-1.5">
          <Label>
            Block <span className="text-destructive">*</span>
          </Label>
          {/* Free-text input when backend returned no data */}
          {blockManual ? (
            <Input
              value={form.block}
              onChange={(e) => setField("block", e.target.value)}
              placeholder={t('completeProfileWizard.typeBlockName')}
              className="bg-surface dark:bg-surface"
            />
          ) : (
            <SearchableSelect
              items={blocks.map((b) => ({ value: b.name, label: b.name }))}
              value={form.block}
              onValueChange={(v) => {
                const block = blocks.find((b) => b.name === v);
                setField("block", v);
                loadVillages(block?.code ?? "");
                loadKvks(form.districtCode);
              }}
              placeholder={
                !form.district ? t('completeProfileWizard.chooseDistrictFirst') : t('completeProfileWizard.searchBlock')
              }
              disabled={!form.district || loadingBlocks}
              loading={loadingBlocks}
              allowFreeText={
                !blockFreeText &&
                blocks.length === 0 &&
                !loadingBlocks &&
                !!form.district
              }
              onFreeTextEntry={() => {
                setBlockFreeText(true);
                setField("block", "");
              }}
            />
          )}
          {errors.block && (
            <p className="text-xs sm:text-xs sm:text-sm text-destructive">
              {errors.block}
            </p>
          )}
        </div>
      )}

      {/* Village + KVK — farmers with block selected */}
      {form.category === "farmer" && form.block && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>
              Village <span className="text-destructive">*</span>
            </Label>
            {/* Free-text input when backend returned no data */}
            {villageManual ? (
              <Input
                value={form.village}
                onChange={(e) => setField("village", e.target.value)}
                placeholder={t('completeProfileWizard.typeVillageName')}
                className="bg-surface dark:bg-surface"
              />
            ) : (
              <SearchableSelect
                items={villages.map((v) => ({ value: v.name, label: v.name }))}
                value={form.village}
                onValueChange={(v) => setField("village", v)}
                placeholder={t('completeProfileWizard.searchVillage')}
                disabled={loadingVillages}
                loading={loadingVillages}
                allowFreeText={
                  !villageFreeText &&
                  villages.length === 0 &&
                  !loadingVillages &&
                  !!form.block
                }
                onFreeTextEntry={() => {
                  setVillageFreeText(true);
                  setField("village", "");
                }}
              />
            )}
            {errors.village && (
              <p className="text-xs sm:text-xs sm:text-sm text-destructive">
                {errors.village}
              </p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label>
              Nearest KVK <span className="text-destructive">*</span>
            </Label>
            {/* Free-text input when backend returned no data */}
            {kvkManual ? (
              <Input
                value={form.kvk}
                onChange={(e) => setField("kvk", e.target.value)}
                placeholder={t('completeProfileWizard.typeKvkName')}
                className="bg-surface dark:bg-surface"
              />
            ) : (
              <SearchableSelect
                items={kvks.map((k) => ({ value: k.address, label: k.address }))}
                value={form.kvk}
                onValueChange={(v) => setField("kvk", v)}
                placeholder={t('completeProfileWizard.searchKvk')}
                disabled={loadingKvks}
                loading={loadingKvks}
                allowFreeText={
                  !kvkFreeText &&
                  kvks.length === 0 &&
                  !loadingKvks &&
                  !!form.block
                }
                onFreeTextEntry={() => {
                  setKvkFreeText(true);
                  setField("kvk", "");
                }}
              />
            )}
            {errors.kvk && (
              <p className="text-xs sm:text-xs sm:text-sm text-destructive">
                {errors.kvk}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

interface Crop {
  _id: string;
  name: string;
  imageUrl?: string | null;
  scientificName?: string;
}

function Step3({
  form,
  errors,
  usernameStatus,
  usernameSuggestions,
  setField,
  cropPickerOpen,
  setCropPickerOpen,
  volunteerCropPickerOpen,
  setVolunteerCropPickerOpen,
  crops,
  emailOtpSent,
  emailOtp,
  setEmailOtp,
  sendingEmailOtp,
  verifyingEmailOtp,
  emailResendSeconds,
  onSendEmailOtp,
  onVerifyEmailOtp,
  onChangeEmail,
  onEmailInputChange,
  studentIdPreviewUrl,
  studentIdOcr,
  onStudentIdUploaded,
  onApplyDetectedStudentFields,
  farmerIdPreviewUrl,
  farmerIdOcr,
  onFarmerIdUploaded,
  onApplyDetectedFarmerFields,
}: WizardFormStateProps) {
  const { t } = useTranslation();

  

  const visibleCrops = useMemo(() => {
    const excludedCrops = new Set([
      "Agricultural Field",
      "Agricultural Seasons",
      "Alkaline pH Soil",
      "All",
      "All Crops",
    ]);

    return crops
      .slice(0, 9)
      .filter((crop) => !excludedCrops.has(crop.name))
      .map((crop) => ({
        value: crop.name,
        label: crop.name,
        imageUrl: crop.imageUrl,
        _id: crop._id,
      }));
  }, [crops]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>
            Full name <span className="text-rose-600">*</span>
          </Label>
          <Input
            value={form.name}
            onChange={(e) => setField("name", e.target.value)}
            maxLength={80}
            placeholder={t('completeProfileWizard.yourName')}
          />
          {errors.name && (
            <p className="text-[11px] sm:text-[11px] sm:text-xs text-rose-600">
              {errors.name}
            </p>
          )}
        </div>
        <div className="space-y-1.5">
          <Label>
            Username <span className="text-rose-600">*</span>
          </Label>
          <div className="relative">
            <Input
              value={form.username}
              onChange={(e) =>
                setField(
                  "username",
                  e.target.value.replace(/[^a-zA-Z0-9_]/g, "").toLowerCase(),
                )
              }
              maxLength={20}
              placeholder={t('completeProfileWizard.ramKr')}
              className={cn(
                "pr-8",
                usernameStatus === "available" &&
                  "border-emerald-400 bg-emerald-50/50",
              )}
            />
            {usernameStatus === "available" && (
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-emerald-500">
                <svg className="h-4 w-4" viewBox="0 0 12 12" fill="none">
                  <path
                    d="M2 6l3 3 5-5"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
            )}
          </div>
          {errors.username && (
            <p className="text-[11px] sm:text-[11px] sm:text-xs text-rose-600">
              {errors.username}
            </p>
          )}
          {usernameStatus === "taken" && (
            <div className="space-y-1">
              <p className="text-[11px] sm:text-[11px] sm:text-xs text-rose-600">{t('completeProfileWizard.takenTryOneOf')}</p>
              <div className="flex flex-wrap gap-1.5">
                {usernameSuggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setField("username", s)}
                    className="rounded-full border border-emerald-200 px-2 py-0.5 text-[11px] sm:text-[11px] sm:text-xs text-emerald-700 hover:bg-emerald-50"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Email address + inline OTP verification */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor="wizard-email">
            Email address <span className="text-rose-600">*</span>
          </Label>
          {form.emailVerified && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
              <CheckCircle2 className="h-3 w-3" />
              Verified
            </span>
          )}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="wizard-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              value={form.email}
              disabled={form.emailVerified || sendingEmailOtp || verifyingEmailOtp}
              onChange={(e) => onEmailInputChange(e.target.value)}
              placeholder="name@example.com"
              className={cn(
                "pl-9",
                form.emailVerified && "border-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/20",
              )}
            />
          </div>
          {form.emailVerified ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onChangeEmail}
              className="h-10 shrink-0"
            >
              Change
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={sendingEmailOtp || !EMAIL_PATTERN.test(form.email.trim()) || (emailOtpSent && emailResendSeconds > 0)}
              onClick={() => void onSendEmailOtp()}
              className="h-10 shrink-0 border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300"
            >
              {sendingEmailOtp && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
              {emailOtpSent
                ? emailResendSeconds > 0
                  ? `Resend in ${emailResendSeconds}s`
                  : "Resend OTP"
                : "Send OTP"}
            </Button>
          )}
        </div>

        {emailOtpSent && !form.emailVerified && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-3 space-y-2 dark:border-emerald-900/60 dark:bg-emerald-950/20">
            <p className="text-[11px] sm:text-xs text-muted-foreground">
              Enter the 6-digit verification code sent to{" "}
              <span className="font-medium text-foreground break-all">{form.email.trim().toLowerCase()}</span>.
            </p>
            <div className="flex items-center gap-2">
              <Input
                id="wizard-email-otp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={emailOtp}
                disabled={verifyingEmailOtp}
                onChange={(e) => setEmailOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="Enter 6-digit OTP"
                className="font-mono tracking-widest"
              />
              <Button
                type="button"
                size="sm"
                disabled={verifyingEmailOtp || emailOtp.length !== 6}
                onClick={() => void onVerifyEmailOtp()}
                className="h-10 shrink-0 bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                {verifyingEmailOtp && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                Verify
              </Button>
            </div>
          </div>
        )}

        {errors.email && (
          <p className="text-[11px] sm:text-[11px] sm:text-xs text-rose-600">
            {errors.email}
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>
            Gender <span className="text-rose-600">*</span>
          </Label>
          <Select
            value={form.gender}
            onValueChange={(v) => setField("gender", v as any)}
          >
            <SelectTrigger>
              <SelectValue placeholder={t('completeProfileWizard.choose')} />
            </SelectTrigger>
            <SelectContent>
              {GENDER_OPTIONS.map((g) => (
                <SelectItem key={g.value} value={g.value}>
                  {g.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {errors.gender && (
            <p className="text-[11px] sm:text-[11px] sm:text-xs text-rose-600">
              {errors.gender}
            </p>
          )}
        </div>
        <div className="space-y-1.5">
          <Label>
            Age <span className="text-rose-600">*</span>
          </Label>
          <Input
            type="number"
            min={1}
            max={120}
            value={form.age}
            onChange={(e) => setField("age", e.target.value)}
            placeholder={t('completeProfileWizard.28')}
          />
          {errors.age && (
            <p className="text-[11px] sm:text-[11px] sm:text-xs text-rose-600">
              {errors.age}
            </p>
          )}
        </div>
      </div>
      {form.category === "farmer" && (
        <>
          <div className="space-y-1.5">
            <Label>
              Farm size (acres) <span className="text-rose-600">*</span>
            </Label>
            <Input
              inputMode="decimal"
              value={form.farmSize}
              onChange={(e) => {
                const v = e.target.value.replace(/[^0-9.]/g, "");
                const parts = v.split(".");
                setField(
                  "farmSize",
                  parts.length > 2
                    ? `${parts[0]}.${parts.slice(1).join("")}`
                    : v,
                );
              }}
              placeholder="e.g. 2.5"
            />
            {errors.farmSize && (
              <p className="text-[11px] sm:text-[11px] sm:text-xs text-rose-600">
                {errors.farmSize}
              </p>
            )}
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>
                Primary crops <span className="text-rose-600">*</span>
              </Label>
              {form.cropType.length > 0 && (
                <span className="text-[11px] sm:text-[11px] sm:text-xs text-emerald-600 font-medium">{t('completeProfileWizard.selected', { length: form.cropType.length })}</span>
              )}
            </div>

            {/* Always-visible grid of 10 crop images */}
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
              {visibleCrops.map((crop) => {
                const selected = form.cropType.includes(crop.value);
                return (
                  <button
                    key={crop._id}
                    type="button"
                    onClick={() =>
                      setField(
                        "cropType",
                        selected
                          ? form.cropType.filter((x) => x !== crop.value)
                          : [...form.cropType, crop.value],
                      )
                    }
                    className={cn(
                      "relative flex flex-col items-center gap-1 rounded-lg border-2 p-1.5 transition-all",
                      selected
                        ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30"
                        : "border-transparent hover:border-emerald-200",
                    )}
                    aria-pressed={selected}
                  >
                    <div className="relative h-14 w-14 overflow-hidden rounded-full">
                      <CropImage
                        name={crop.value}
                        imageUrl={crop.imageUrl}
                        className="h-full w-full rounded-full object-cover"
                      />
                      {selected && (
                        <div className="absolute inset-0 flex items-center justify-center rounded-full bg-black/20">
                          <CheckCircle2 className="h-5 w-5 text-white" />
                        </div>
                      )}
                    </div>
                    <span
                      className={cn(
                        "line-clamp-2 text-center text-[10px] leading-tight",
                        selected
                          ? "font-semibold text-emerald-700 dark:text-emerald-300"
                          : "text-muted-foreground",
                      )}
                    >
                      {crop.value}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Selected crops summary + modal trigger */}
            {form.cropType.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {form.cropType.map((c) => (
                  <span
                    key={c}
                    className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] sm:text-[11px] sm:text-xs font-medium text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                  >
                    {c}
                    <button
                      type="button"
                      onClick={() =>
                        setField(
                          "cropType",
                          form.cropType.filter((x) => x !== c),
                        )
                      }
                      className="ml-0.5 leading-none hover:text-rose-500"
                      aria-label={t('completeProfileWizard.remove', { c })}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}

            {/* See all crops */}
            <button
              type="button"
              onClick={() => setCropPickerOpen(true)}
              className="flex w-full items-center justify-center rounded-md border border-border-subtle py-2 text-[11px] sm:text-[11px] sm:text-xs font-medium text-muted-foreground hover:border-emerald-400 hover:text-emerald-600"
            >{t('completeProfileWizard.seeAllCrops', { length: CROPS.length })}</button>

            <CropPickerModal
              open={cropPickerOpen}
              onOpenChange={setCropPickerOpen}
              selected={form.cropType}
              onSelectionChange={(crops) => setField("cropType", crops)}
              crops={crops}
            />

            {errors.cropType && (
              <p className="text-[11px] sm:text-[11px] sm:text-xs text-rose-600">
                {errors.cropType}
              </p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label>
              Farmer ID Number <span className="text-rose-600">*</span>
            </Label>
            <Input
              value={form.farmerIdNumber}
              maxLength={30}
              onChange={(e) =>
                setField(
                  "farmerIdNumber",
                  e.target.value.replace(/[^a-zA-Z0-9-\s]/g, "").toUpperCase(),
                )
              }
              placeholder="e.g. 12345678901 (11-digit AgriStack / Kisan ID)"
              className="font-mono tracking-wide"
            />
            {errors.farmerIdNumber && (
              <p className="text-[11px] sm:text-[11px] sm:text-xs text-rose-600">
                {errors.farmerIdNumber}
              </p>
            )}
          </div>
          <FarmerIdUploadField
            value={form.farmerIdCardUrl}
            previewUrl={farmerIdPreviewUrl}
            ocr={farmerIdOcr}
            error={errors.farmerIdCardUrl}
            required
            onUpload={(file) => authApi.uploadRegistrationFarmerId(file)}
            onUploaded={onFarmerIdUploaded}
            onApplyDetected={onApplyDetectedFarmerFields}
          />
        </>
      )}
      {form.category === "student" && (
        <>
          <div className="space-y-1.5">
            <Label>
              Course <span className="text-rose-600">*</span>
            </Label>
            <Select
              value={form.courseName}
              onValueChange={(v) => setField("courseName", v)}
            >
              <SelectTrigger>
                <SelectValue placeholder={t('completeProfileWizard.chooseCourse')} />
              </SelectTrigger>
              <SelectContent>
                {COURSE_OPTIONS.map((c) => (
                  <SelectItem key={c.value} value={c.value}>
                    {c.label}
                  </SelectItem>
                ))}
                <SelectItem value={OTHER_VALUE}>{t('completeProfileWizard.other')}</SelectItem>
              </SelectContent>
            </Select>
            {errors.courseName && (
              <p className="text-[11px] sm:text-[11px] sm:text-xs text-rose-600">
                {errors.courseName}
              </p>
            )}
            {form.courseName === OTHER_VALUE && (
              <Input
                className="mt-2"
                value={form.courseNameOther}
                onChange={(e) => setField("courseNameOther", e.target.value)}
                placeholder={t('completeProfileWizard.enterCourseName')}
              />
            )}
            {errors.courseNameOther && (
              <p className="text-[11px] sm:text-[11px] sm:text-xs text-rose-600">
                {errors.courseNameOther}
              </p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label>
              College name <span className="text-rose-600">*</span>
            </Label>
            <Input
              value={form.collegeName}
              onChange={(e) => setField("collegeName", e.target.value)}
              placeholder={t('completeProfileWizard.collegeInstitution')}
            />
            {errors.collegeName && (
              <p className="text-[11px] sm:text-[11px] sm:text-xs text-rose-600">
                {errors.collegeName}
              </p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label>{t('profile.completion.fieldUniversityName')}</Label>
            <Input
              value={form.universityName}
              onChange={(e) => setField("universityName", e.target.value)}
              placeholder={t('completeProfileWizard.optional')}
            />
            {errors.universityName && (
              <p className="text-[11px] sm:text-[11px] sm:text-xs text-rose-600">
                {errors.universityName}
              </p>
            )}
          </div>
          <StudentIdUploadField
            value={form.studentIdCardUrl}
            previewUrl={studentIdPreviewUrl}
            ocr={studentIdOcr}
            error={errors.studentIdCardUrl}
            required
            onUpload={(file) => authApi.uploadRegistrationStudentId(file)}
            onUploaded={onStudentIdUploaded}
            onApplyDetected={onApplyDetectedStudentFields}
          />
        </>
      )}
      {(form.category === "fpo" ||
        form.category === "ngo" ||
        form.category === "volunteer") && (
        <>
          <div className="space-y-1.5">
            <Label>
              Organisation type <span className="text-rose-600">*</span>
            </Label>
            <Select
              value={form.organisationType}
              onValueChange={(v) => setField("organisationType", v)}
            >
              <SelectTrigger>
                <SelectValue placeholder={t('completeProfileWizard.chooseType')} />
              </SelectTrigger>
              <SelectContent>
                {ORG_TYPE_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
                <SelectItem value={OTHER_VALUE}>{t('completeProfileWizard.other')}</SelectItem>
              </SelectContent>
            </Select>
            {errors.organisationType && (
              <p className="text-[11px] sm:text-[11px] sm:text-xs text-rose-600">
                {errors.organisationType}
              </p>
            )}
            {form.organisationType === OTHER_VALUE && (
              <Input
                className="mt-2"
                value={form.organisationTypeOther}
                onChange={(e) =>
                  setField("organisationTypeOther", e.target.value)
                }
                placeholder={t('completeProfileWizard.specifyOrganisationType')}
              />
            )}
            {errors.organisationTypeOther && (
              <p className="text-[11px] sm:text-[11px] sm:text-xs text-rose-600">
                {errors.organisationTypeOther}
              </p>
            )}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>
                Organisation name <span className="text-rose-600">*</span>
              </Label>
              <Input
                value={form.organizationName}
                onChange={(e) => setField("organizationName", e.target.value)}
                placeholder={t('completeProfileWizard.registeredName')}
              />
              {errors.organizationName && (
                <p className="text-[11px] sm:text-[11px] sm:text-xs text-rose-600">
                  {errors.organizationName}
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label>
                Your role <span className="text-rose-600">*</span>
              </Label>
              <Input
                value={form.organizationRole}
                onChange={(e) => setField("organizationRole", e.target.value)}
                placeholder={t('completeProfileWizard.ceoFieldOfficer')}
              />
              {errors.organizationRole && (
                <p className="text-[11px] sm:text-[11px] sm:text-xs text-rose-600">
                  {errors.organizationRole}
                </p>
              )}
            </div>
          </div>
          {(form.category === "fpo" || form.category === "ngo") && (
            <div className="space-y-1.5">
              <Label>
                Number of farmers served{" "}
                <span className="text-rose-600">*</span>
              </Label>
              <Input
                type="number"
                min={0}
                value={form.numberOfFarmers}
                onChange={(e) => setField("numberOfFarmers", e.target.value)}
                placeholder={t('completeProfileWizard.approx')}
              />
              {errors.numberOfFarmers && (
                <p className="text-[11px] sm:text-[11px] sm:text-xs text-rose-600">
                  {errors.numberOfFarmers}
                </p>
              )}
            </div>
          )}
          <div className="space-y-1.5">
            <Label>
              Operating state(s) <span className="text-rose-600">*</span>
            </Label>
            <MultiSearchableSelect
              items={SUPPORTED_STATES.map((s) => ({
                value: s.value,
                label: s.label,
              }))}
              values={form.organizationState}
              onValuesChange={(v) => setField("organizationState", v)}
              placeholder={t('completeProfileWizard.searchStates')}
              helperText={t('completeProfileWizard.selectAllStatesWhere')}
            />
            {errors.organizationState && (
              <p className="text-[11px] sm:text-[11px] sm:text-xs text-rose-600">
                {errors.organizationState}
              </p>
            )}
          </div>
          {form.category === "volunteer" && (
            <div className="space-y-3">
              {/* Season first */}
              <div className="space-y-1.5">
                <Label>{t('profile.season')}</Label>
                <Select
                  value={form.season}
                  onValueChange={(v) => setField("season", v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={t('completeProfileWizard.optional')} />
                  </SelectTrigger>
                  <SelectContent>
                    {SEASONS.map((s) => (
                      <SelectItem key={s.value} value={s.value}>
                        {s.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Crop focus label sits BELOW Season (stacked layout) */}
              <div className="flex items-center justify-between">
                <Label>{t('completeProfileWizard.cropFocus')}</Label>
                {form.volunteerCropType.length > 0 && (
                  <span className="text-[11px] sm:text-[11px] sm:text-xs font-normal text-emerald-600">{t('completeProfileWizard.selected', { length: form.volunteerCropType.length })}</span>
                )}
              </div>

              {/* Always-visible grid of crop images (matches Primary crops UX) */}
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {visibleCrops.map((crop) => {
                  const selected = form.cropType.includes(crop.value);
                  return (
                    <button
                      key={crop._id}
                      type="button"
                      onClick={() =>
                        setField(
                          "cropType",
                          selected
                            ? form.cropType.filter((x) => x !== crop.value)
                            : [...form.cropType, crop.value],
                        )
                      }
                      className={cn(
                        "relative flex flex-col items-center gap-1 rounded-lg border-2 p-1.5 transition-all",
                        selected
                          ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30"
                          : "border-transparent hover:border-emerald-200",
                      )}
                      aria-pressed={selected}
                    >
                      <div className="relative h-14 w-14 overflow-hidden rounded-full">
                        <CropImage
                          name={crop.value}
                          imageUrl={crop.imageUrl}
                          className="h-full w-full rounded-full object-cover"
                        />
                        {selected && (
                          <div className="absolute inset-0 flex items-center justify-center rounded-full bg-black/20">
                            <CheckCircle2 className="h-5 w-5 text-white" />
                          </div>
                        )}
                      </div>
                      <span
                        className={cn(
                          "line-clamp-2 text-center text-[10px] leading-tight",
                          selected
                            ? "font-semibold text-emerald-700 dark:text-emerald-300"
                            : "text-muted-foreground",
                        )}
                      >
                        {crop.value}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Selected crops summary (chips) */}
              {form.volunteerCropType.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {form.volunteerCropType.map((c) => (
                    <span
                      key={c}
                      className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] sm:text-[11px] sm:text-xs font-medium text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                    >
                      {c}
                      <button
                        type="button"
                        onClick={() =>
                          setField(
                            "volunteerCropType",
                            form.volunteerCropType.filter((x) => x !== c),
                          )
                        }
                        className="ml-0.5 leading-none hover:text-rose-500"
                        aria-label={t('completeProfileWizard.remove', { c })}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {/* See all crops → opens the search-able grid modal */}
              <button
                type="button"
                onClick={() => setVolunteerCropPickerOpen(true)}
                className="flex w-full items-center justify-center rounded-md border border-border-subtle py-2 text-[11px] sm:text-[11px] sm:text-xs font-medium text-muted-foreground hover:border-emerald-400 hover:text-emerald-600"
              >{t('completeProfileWizard.seeAllCrops', { length: crops.length })}</button>

              <CropPickerModal
                open={volunteerCropPickerOpen}
                onOpenChange={setVolunteerCropPickerOpen}
                selected={form.volunteerCropType}
                onSelectionChange={(crops) =>
                  setField("volunteerCropType", crops)
                }
                crops={crops}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Step4({
  form,
  errors,
  setField,
  setLegalModal,
  setLanguage,
}: WizardFormStateProps) {
  const { t } = useTranslation();
  // When the user picks a language, switch the whole app to that language
  // immediately (i18n.changeLanguage + localStorage persistence + <html dir/lang>
  // sync are all handled by `setLanguage`/the i18n config). This is the live
  // preview — the user's choice is still sent to the backend on Submit.
  const handleLanguageChange = (v: string) => {
    setField("languagePreference", v);
    // LANGUAGES is a superset of SupportedLanguageCode — every wizard entry
    // is a supported code, so the cast is safe. `setLanguage` itself is
    // idempotent for unknown codes (it just calls i18n.changeLanguage).
    void setLanguage(v as SupportedLanguageCode);
  };

  return (
    <div className="space-y-2 sm:space-y-3">
      {/* ── Language card ── */}
      <div className="rounded-xl border border-border bg-surface p-3 sm:p-4">
        <div className="flex items-center gap-2 mb-2 sm:mb-3">
          <div className="flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-900 dark:text-emerald-300">
            <Languages className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
          </div>
          <p className="text-xs sm:text-xs sm:text-sm font-semibold text-foreground">{t('completeProfileWizard.preferredLanguage')}</p>
        </div>
        <Select
          value={form.languagePreference}
          onValueChange={handleLanguageChange}
        >
          <SelectTrigger>
            <SelectValue placeholder={t('completeProfileWizard.chooseLanguage')} />
          </SelectTrigger>
          <SelectContent>
            {LANGUAGES.map((l) => (
              <SelectItem key={l.code} value={l.code}>
                {l.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {errors.languagePreference && (
          <p className="mt-1.5 text-[11px] sm:text-[11px] sm:text-xs text-rose-600">
            {errors.languagePreference}
          </p>
        )}
      </div>

      {/* ── Consent card ── */}
      <div
        className={cn(
          "rounded-xl border p-3 sm:p-4 transition-colors",
          form.consentGiven
            ? "border-emerald-300 bg-emerald-50/40"
            : "border-border bg-surface",
        )}
      >
        <div className="flex items-start gap-3">
          {/* Custom checkbox */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setField("consentGiven", !form.consentGiven);
            }}
            className={cn(
              "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border-2 transition-all",
              form.consentGiven
                ? "border-emerald-500 bg-emerald-500"
                : "border-border-subtle bg-surface hover:border-emerald-400",
            )}
          >
            {form.consentGiven && <Check className="h-3 w-3 text-white" />}
          </button>

          <div className="flex-1 space-y-1.5 sm:space-y-2">
            <p className="text-xs sm:text-xs sm:text-sm font-medium text-foreground leading-snug">
              I have read and agree to the{" "}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLegalModal("terms");
                }}
                className="text-emerald-600 underline underline-offset-2 hover:text-emerald-700"
              >{t('profile.termsOfService')}</button>{" "}
              and{" "}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLegalModal("privacy");
                }}
                className="text-emerald-600 underline underline-offset-2 hover:text-emerald-700"
              >{t('profile.privacyPolicy')}</button>
            </p>
            <p className="text-[11px] sm:text-[11px] sm:text-xs text-muted-foreground leading-relaxed">{t('completeProfileWizard.agreeThatTheInformation')}</p>
          </div>
        </div>
        {errors.consentGiven && (
          <p className="mt-1.5 text-[11px] sm:text-[11px] sm:text-xs text-rose-600">
            {errors.consentGiven}
          </p>
        )}
      </div>

      {/* ── What happens next card ── */}
      <div className="rounded-xl border border-border bg-surface p-3 sm:p-4">
        <div className="flex items-center gap-2 mb-2 sm:mb-3">
          <div className="flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center rounded-full bg-blue-100 text-blue-600 dark:bg-blue-900 dark:text-blue-300">
            <Sparkles className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
          </div>
          <p className="text-xs sm:text-xs sm:text-sm font-semibold text-foreground">{t('completeProfileWizard.whatHappensNext')}</p>
        </div>
        <ul className="space-y-2 sm:space-y-2.5">
          {[
            {
              icon: <Clock className="h-3 w-3 sm:h-3.5 sm:w-3.5" />,
              text: "Your account will go through a quick verification (usually within 24 hours).",
            },
            {
              icon: <Gift className="h-3 w-3 sm:h-3.5 sm:w-3.5" />,
              text: "Once verified you can ask questions, earn rewards, and access expert answers.",
            },
            {
              icon: <Bell className="h-3 w-3 sm:h-3.5 sm:w-3.5" />,
              text: "You'll receive an email notification once your account verification is complete.",
            },
          ].map((item, i) => (
            <li key={i} className="flex items-start gap-2">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-50 text-blue-500 dark:bg-blue-950 dark:text-blue-400">
                {item.icon}
              </span>
              <span className="text-[11px] sm:text-[11px] sm:text-xs text-muted-foreground leading-relaxed">
                {item.text}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function StepIndicator({ step }: { step: 1 | 2 | 3 | 4 }) {
  return (
    <div className="relative flex items-start">
      {/* Track runs between the first and last circle centres (each step cell is 1/total wide) */}
      <div
        className="absolute top-[13px] h-0.5 bg-border"
        style={{
          left: `${50 / STEP_KEYS.length}%`,
          right: `${50 / STEP_KEYS.length}%`,
        }}
      >
        <div
          className="h-full bg-emerald-500 transition-[width] duration-300"
          style={{ width: `${((step - 1) / (STEP_KEYS.length - 1)) * 100}%` }}
        />
      </div>
      {STEP_KEYS.map((label, idx) => {
        const n = idx + 1;
        const isDone = n < step;
        const isActive = n === step;
        return (
          <div
            key={label}
            aria-current={isActive ? "step" : undefined}
            className="relative z-10 flex flex-1 flex-col items-center"
          >
            <div
              className={cn(
                "flex h-7 w-7 items-center justify-center rounded-full text-[11px] sm:text-[11px] sm:text-xs font-bold ring-2 ring-transparent",
                isDone
                  ? "bg-emerald-500 text-white ring-emerald-100 dark:ring-emerald-950"
                  : isActive
                    ? "bg-emerald-600 text-white ring-emerald-200 dark:ring-emerald-800"
                    : "bg-muted text-muted-foreground",
              )}
            >
              {isDone ? <CheckCircle2 className="h-4 w-4" /> : n}
            </div>
            <span
              className={cn(
                "mt-1.5 whitespace-nowrap text-[11px] leading-tight hidden sm:block text-center",
                isActive
                  ? "font-semibold text-foreground"
                  : "text-muted-foreground",
              )}
            >
              {label}
            </span>
          </div>
        );
      })}
    </div>
  );
}

interface CompleteProfileWizardProps {
  /** Mobile number being registered (required by `authApi.register`). */
  mobileNumber: string;
  /**
   * Back-button handler. When omitted, the Back button is hidden on step 1
   * (i.e. when the wizard is the only thing the user can see).
   */
  onBack?: () => void;
}

export function CompleteProfileWizard({
  mobileNumber,
  onBack,
}: CompleteProfileWizardProps) {
  const { t } = useTranslation();
  const { login } = useAuth();
  const { language: activeLanguage, setLanguage } = useLanguage();

  const [initialDraft] = useState(() => readDraft(mobileNumber));
  const [step, setStep] = useState<1 | 2 | 3 | 4>(initialDraft?.step ?? 1);
  const [cropPickerOpen, setCropPickerOpen] = useState(false);
  const [volunteerCropPickerOpen, setVolunteerCropPickerOpen] = useState(false);
  const [studentIdPreviewUrl, setStudentIdPreviewUrl] = useState<string | null>(
    null,
  );
  const [studentIdOcr, setStudentIdOcr] =
    useState<StudentIdUploadResponse["ocr"] | null>(null);
  const [farmerIdPreviewUrl, setFarmerIdPreviewUrl] = useState<string | null>(
    null,
  );
  const [farmerIdOcr, setFarmerIdOcr] =
    useState<FarmerIdUploadResponse["ocr"] | null>(null);
  const [legalModal, setLegalModal] = useState<"terms" | "privacy" | null>(
    null,
  );
  const directionRef = useRef<1 | -1>(1);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(false);
  // Seed the language preference from the currently active i18n language so a
  // returning user sees their saved choice pre-selected instead of always 'en'.
  // Falls back to the module-level INITIAL_FORM value ('en') when no language
  // has been resolved yet.
  const [form, setForm] = useState<WizardFormState>(() => ({
    ...INITIAL_FORM,
    languagePreference: activeLanguage || INITIAL_FORM.languagePreference,
    ...initialDraft?.form,
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [usernameStatus, setUsernameStatus] = useState<
    "idle" | "checking" | "available" | "taken"
  >("idle");
  const [usernameSuggestions, setUsernameSuggestions] = useState<string[]>([]);
  const usernameTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [emailOtpSent, setEmailOtpSent] = useState(false);
  const [emailOtp, setEmailOtp] = useState("");
  const [sendingEmailOtp, setSendingEmailOtp] = useState(false);
  const [verifyingEmailOtp, setVerifyingEmailOtp] = useState(false);
  const [emailResendSeconds, setEmailResendSeconds] = useState(0);

  const [districts, setDistricts] = useState<LgdDistrict[]>([]);
  const [blocks, setBlocks] = useState<LgdSubDistrict[]>([]);
  const [villages, setVillages] = useState<LgdVillage[]>([]);
  const [kvks, setKvks] = useState<LgdKvk[]>([]);
  const [organizationDistricts, setOrganizationDistricts] = useState<
    LgdDistrict[]
  >([]);
  const [loadingOrganizationDistricts, setLoadingOrganizationDistricts] =
    useState(false);

  // Loading flags for cascading LGD lookups — used by Step2 to disable
  // dependent dropdowns and render an inline spinner while data is in-flight.
  const [loadingDistricts, setLoadingDistricts] = useState(false);
  const [loadingBlocks, setLoadingBlocks] = useState(false);
  const [loadingVillages, setLoadingVillages] = useState(false);
  const [loadingKvks, setLoadingKvks] = useState(false);

  // Free-text mode — true when LGD backend returned no data for that field
  const [districtFreeText, setDistrictFreeText] = useState(
    initialDraft?.districtFreeText ?? false,
  );
  const [blockFreeText, setBlockFreeText] = useState(
    initialDraft?.blockFreeText ?? false,
  );
  const [villageFreeText, setVillageFreeText] = useState(
    initialDraft?.villageFreeText ?? false,
  );
  const [kvkFreeText, setKvkFreeText] = useState(
    initialDraft?.kvkFreeText ?? false,
  );
  const [crops, setCrops] = useState<Crop[]>([])

    useEffect(() => {
    async function getCrops() {
      try {
        const response = (await authApi.getCrops()) as {
          crops: Crop[];
          totalCount: number;
          totalPages: number;
        };
        console.log("response", response)
        setCrops(response.crops);
      } catch (error) {
        console.error("Failed to fetch crops:", error);
      }
    }

    getCrops();
    console.log("Crops in Step3", crops);
  }, []);


  // Rebuild the cascading LGD option lists for a restored draft.
  useEffect(() => {
    if (!initialDraft) return;
    const f = initialDraft.form;
    void (async () => {
      if (f.state && !initialDraft.districtFreeText) await loadDistricts(f.state);
      if (!f.districtCode) return;
      loadKvks(f.districtCode);
      if (initialDraft.blockFreeText) return;
      try {
        setLoadingBlocks(true);
        const d = await lgdApi.getSubDistricts(f.districtCode);
        setBlocks(d.subdistricts);
        const block = d.subdistricts.find((b) => b.name === f.block);
        if (block) await loadVillages(block.code);
      } catch {
        /* ignore */
      } finally {
        setLoadingBlocks(false);
      }
    })();
  }, []);

  useEffect(() => {
    saveProfileDraft({
      mobileNumber,
      step,
      form,
      districtFreeText,
      blockFreeText,
      villageFreeText,
      kvkFreeText,
    } satisfies WizardDraft);
  }, [
    mobileNumber,
    step,
    form,
    districtFreeText,
    blockFreeText,
    villageFreeText,
    kvkFreeText,
  ]);

  useEffect(() => {
    const u = form.username.trim();
    if (u.length < 3) {
      setUsernameStatus("idle");
      setUsernameSuggestions([]);
      return;
    }
    if (!/^[a-zA-Z0-9_]+$/.test(u)) {
      setUsernameStatus("idle");
      return;
    }
    setUsernameStatus("checking");
    if (usernameTimer.current) clearTimeout(usernameTimer.current);
    usernameTimer.current = setTimeout(async () => {
      try {
        const res = await authApi.checkUsername(u);
        if (res.available) {
          setUsernameStatus("available");
          setUsernameSuggestions([]);
        } else {
          setUsernameStatus("taken");
          setUsernameSuggestions(res.suggestions ?? []);
        }
      } catch {
        setUsernameStatus("idle");
      }
    }, 500);
    return () => {
      if (usernameTimer.current) clearTimeout(usernameTimer.current);
    };
  }, [form.username]);

  useEffect(() => {
    if (!emailResendSeconds) return;
    const timer = window.setInterval(() => {
      setEmailResendSeconds((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [emailResendSeconds]);

  function handleEmailInputChange(value: string) {
    setForm((p) => ({ ...p, email: value, emailVerified: false }));
    setEmailOtpSent(false);
    setEmailOtp("");
    setErrors((e) => {
      if (!e.email) return e;
      const { email: _drop, ...rest } = e;
      return rest;
    });
  }

  function handleChangeEmail() {
    setForm((p) => ({ ...p, emailVerified: false }));
    setEmailOtpSent(false);
    setEmailOtp("");
    setEmailResendSeconds(0);
  }

  async function handleSendEmailOtp() {
    const normalized = form.email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(normalized)) {
      setErrors((e) => ({ ...e, email: "Please enter a valid email address" }));
      return;
    }
    setSendingEmailOtp(true);
    try {
      await authApi.requestRegistrationEmailOtp(normalized);
      setForm((p) => ({ ...p, email: normalized, emailVerified: false }));
      setEmailOtp("");
      setEmailOtpSent(true);
      setEmailResendSeconds(EMAIL_OTP_RESEND_SECONDS);
      setErrors((e) => {
        if (!e.email) return e;
        const { email: _drop, ...rest } = e;
        return rest;
      });
      toast.success("Verification code sent to your email");
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to send verification code"));
    } finally {
      setSendingEmailOtp(false);
    }
  }

  async function handleVerifyEmailOtp() {
    const normalized = form.email.trim().toLowerCase();
    if (emailOtp.length !== 6) return;
    setVerifyingEmailOtp(true);
    try {
      const res = await authApi.verifyRegistrationEmailOtp(normalized, emailOtp);
      setForm((p) => ({
        ...p,
        email: res.email || normalized,
        emailVerified: true,
      }));
      setEmailOtpSent(false);
      setEmailOtp("");
      setEmailResendSeconds(0);
      setErrors((e) => {
        if (!e.email) return e;
        const { email: _drop, ...rest } = e;
        return rest;
      });
      toast.success("Email verified successfully");
    } catch (err) {
      toast.error(getErrorMessage(err, "Invalid or expired verification code"));
    } finally {
      setVerifyingEmailOtp(false);
    }
  }

  function setField<K extends keyof WizardFormState>(
    k: K,
    v: WizardFormState[K],
  ) {
    setForm((p) => ({ ...p, [k]: v }));
    setErrors((e) => {
      if (!e[k as string]) return e;
      const { [k as string]: _drop, ...rest } = e;
      return rest;
    });
  }

  function handleLogout() {
    setLogoutConfirmOpen(true);
  }

  function validateStep(s: 1 | 2 | 3 | 4): boolean {
    const e: Record<string, string> = {};
    if (s === 1) {
      if (!form.category) e.category = "Please choose a category";
    }
    if (s === 2) {
      if (!form.state) e.state = "Please choose a state";
      if (!form.district) e.district = "Please choose a district";
      if (form.category === "farmer") {
        if (!form.block) e.block = "Block is required for farmers";
        if (!form.village) e.village = "Village is required for farmers";
        if (!form.kvk) e.kvk = "KVK is required for farmers";
      }
    }
    if (s === 3) {
      if (!form.name.trim() || form.name.trim().length < 3)
        e.name = "Name must be at least 3 characters";
      else if (form.name.trim().length > 50)
        e.name = "Name must be less than 50 characters";
      else if (/\d/.test(form.name)) e.name = "Name cannot contain numbers";

      if (!form.username.trim()) e.username = "Please choose a username";
      else if (form.username.trim().length < 3)
        e.username = "Username must be at least 3 characters";
      else if (usernameStatus === "taken")
        e.username =
          "That username is taken. Pick or click a suggestion below.";

      if (!form.email.trim() || !EMAIL_PATTERN.test(form.email.trim()))
        e.email = "Please enter a valid email address";
      else if (!form.emailVerified)
        e.email = "Please verify your email address using the OTP sent to your inbox";

      if (!form.gender) e.gender = "Please choose a gender";

      if (
        !form.age ||
        (form.age && (Number(form.age) < 18 || Number(form.age) > 99))
      )
        e.age = "Age is required and must be between 18 and 99";

      if (form.category === "farmer") {
        if (!form.farmSize.trim()) e.farmSize = "Farm size is required";
        if (form.cropType.length === 0) e.cropType = "Pick at least one crop";
        const normalizedFarmerId = form.farmerIdNumber
          .replace(/\s+/g, "")
          .toUpperCase();
        if (!normalizedFarmerId) {
          e.farmerIdNumber = "Farmer ID number is required";
        } else if (!/^[A-Z0-9-]{6,30}$/.test(normalizedFarmerId)) {
          e.farmerIdNumber =
            "Enter a valid Farmer ID (6–30 letters or digits, e.g. 11-digit AgriStack ID)";
        }
        if (!form.farmerIdCardUrl.trim()) {
          e.farmerIdCardUrl = "Please upload a photo of your Farmer ID card";
        }
      }
      if (form.category === "student") {
        if (!form.courseName) e.courseName = "Course is required";
        if (
          form.courseName === OTHER_VALUE &&
          (!form.courseNameOther.trim() ||
            form.courseNameOther.trim().length < 3)
        )
          e.courseNameOther = "Course name must be at least 3 characters";

        if (!form.collegeName.trim() || form.collegeName.trim().length < 3)
          e.collegeName = "College name must be at least 3 characters";
        else if (/^\d/.test(form.collegeName.trim()))
          e.collegeName = "College name cannot start with a number";

        if (form.universityName.trim()) {
          if (form.universityName.trim().length < 3)
            e.universityName = "University name must be at least 3 characters";
          else if (/^\d/.test(form.universityName.trim()))
            e.universityName = "University name cannot start with a number";
        }
        if (!form.studentIdCardUrl.trim()) {
          e.studentIdCardUrl = "Please upload a photo of your Student ID card";
        }
      }
      if (
        form.category === "fpo" ||
        form.category === "ngo" ||
        form.category === "volunteer"
      ) {
        if (!form.organisationType)
          e.organisationType = "Organisation type is required";
        if (
          form.organisationType === OTHER_VALUE &&
          !form.organisationTypeOther.trim()
        )
          e.organisationTypeOther = "Please specify";
        if (!form.organizationName.trim())
          e.organizationName = "Organisation name is required";
        if (!form.organizationRole.trim())
          e.organizationRole = "Your role is required";
        if (
          (form.category === "fpo" || form.category === "ngo") &&
          !form.numberOfFarmers.trim()
        )
          e.numberOfFarmers = "Number of farmers is required";
        if (!form.organizationState)
          e.organizationState = "Organisation state is required";
      }
    }
    if (s === 4) {
      if (!form.languagePreference)
        e.languagePreference = "Please choose a language";
      if (!form.consentGiven)
        e.consentGiven = "You must accept the consent to register";
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function next() {
    console.log("Button is clicked");
    if (validateStep(step)) {
      directionRef.current = 1;
      setStep((s) => Math.min(4, s + 1) as 1 | 2 | 3 | 4);
    }
  }
  function back() {
    if (step > 1) {
      directionRef.current = -1;
      setStep((s) => Math.max(1, s - 1) as 1 | 2 | 3 | 4);
    } else if (onBack) {
      onBack();
    }
  }

  async function loadDistricts(stateName: string) {
    setDistricts([]);
    setBlocks([]);
    setVillages([]);
    if (!stateName) return;
    setLoadingDistricts(true);
    try {
      const res = await lgdApi.getStates();
      const target = stateName.trim().toLowerCase();
      const match = res.states.find(
        (s) => (s.name ?? "").trim().toLowerCase() === target,
      );
      if (!match) {
        console.warn(`[loadDistricts] No state matched "${stateName}".`);
        return;
      }
      const d = await lgdApi.getDistricts(match.code);
      setDistricts(d.districts);
    } catch (err) {
      console.error("[loadDistricts] Failed to fetch districts:", err);
    } finally {
      setLoadingDistricts(false);
    }
  }

  async function loadOrganizationDistricts(stateName: string) {
    setOrganizationDistricts([]);
    if (!stateName) return;
    setLoadingOrganizationDistricts(true);
    try {
      const res = await lgdApi.getStates();
      const target = stateName.trim().toLowerCase();
      const match = res.states.find(
        (s) => (s.name ?? "").trim().toLowerCase() === target,
      );
      if (!match) return;
      const d = await lgdApi.getDistricts(match.code);
      setOrganizationDistricts(d.districts);
    } catch {
      /* ignore */
    } finally {
      setLoadingOrganizationDistricts(false);
    }
  }

  async function loadBlocks(districtCode: string) {
    setBlocks([]);
    setVillages([]);
    if (!districtCode) return;
    setLoadingBlocks(true);
    try {
      const d = await lgdApi.getSubDistricts(districtCode);
      setBlocks(d.subdistricts);
    } catch {
      /* ignore */
    } finally {
      setLoadingBlocks(false);
    }
  }

  async function loadVillages(blockCode: string) {
    setVillages([]);
    if (!blockCode) return;
    setLoadingVillages(true);
    try {
      const v = await lgdApi.getVillages(blockCode);
      setVillages(v.villages);
    } catch {
      /* ignore */
    } finally {
      setLoadingVillages(false);
    }
  }

  async function loadKvks(districtCode: string) {
    setKvks([]);
    if (!districtCode) return;
    setLoadingKvks(true);
    try {
      const k = await lgdApi.getKvks(districtCode);
      setKvks(k.kvks);
    } catch {
      /* ignore */
    } finally {
      setLoadingKvks(false);
    }
  }

  async function submit() {
    if (!validateStep(4)) return;
    setLoading(true);
    try {
      const payload: any = {
        mobileNumber,
        email: form.email.trim().toLowerCase(),
        name: form.name.trim(),
        username: form.username.trim(),
        category: form.category,
        state: form.state,
        district: form.district,
        block: form.block || undefined,
        village: form.village || undefined,
        kvk: form.kvk || undefined,
        age: form.age ? Number(form.age) : undefined,
        gender: form.gender || undefined,
        languagePreference: form.languagePreference,
        consentGiven: true,
      };
      if (form.category === "farmer") {
        payload.farmSize = form.farmSize.trim();
        payload.cropType = form.cropType.join(", ");
        payload.farmerIdNumber = form.farmerIdNumber
          .replace(/\s+/g, "")
          .toUpperCase();
        payload.farmerIdCardUrl = form.farmerIdCardUrl.trim();
      }
      if (form.category === "student") {
        payload.courseName =
          form.courseName === OTHER_VALUE
            ? form.courseNameOther.trim()
            : form.courseName;
        payload.collegeName = form.collegeName.trim();
        payload.universityName = form.universityName.trim() || undefined;
        payload.studentIdCardUrl = form.studentIdCardUrl.trim();
      }
      if (
        form.category === "fpo" ||
        form.category === "ngo" ||
        form.category === "volunteer"
      ) {
        payload.organisationType =
          form.organisationType === OTHER_VALUE
            ? form.organisationTypeOther.trim()
            : form.organisationType;
        payload.organizationName = form.organizationName.trim();
        payload.organizationRole = form.organizationRole.trim();
        payload.numberOfFarmers = form.numberOfFarmers.trim()
          ? parseInt(form.numberOfFarmers.trim(), 10)
          : undefined;
        payload.organizationState = form.organizationState;
        payload.organizationBlock = form.organizationBlock.trim() || undefined;
        payload.organizationVillage =
          form.organizationVillage.trim() || undefined;
      }
      if (form.category === "volunteer") {
        payload.season = form.season || undefined;
        payload.volunteerCropType = form.volunteerCropType.length
          ? form.volunteerCropType.join(", ")
          : undefined;
      }
      const res = await authApi.register(payload);
      clearProfileDraft();
      clearRegistrationToken();
      login(res.tokens, res.user);
      window.location.href =
        res.user.verificationStatus === "verified"
          ? "/home"
          : "/home/verification-pending";
    } catch (err) {
      toast.error(
        getErrorMessage(err, "Registration failed. Please try again."),
      );
    } finally {
      setLoading(false);
    }
  }

  const stepProps: WizardFormStateProps = {
    form,
    errors,
    usernameStatus,
    usernameSuggestions,
    districts,
    blocks,
    villages,
    kvks,
    loadingDistricts,
    loadingBlocks,
    loadingVillages,
    loadingKvks,
    setField,
    loadDistricts,
    loadBlocks,
    loadVillages,
    loadKvks,
    organizationDistricts,
    loadingOrganizationDistricts,
    loadOrganizationDistricts,
    cropPickerOpen,
    setCropPickerOpen,
    volunteerCropPickerOpen,
    setVolunteerCropPickerOpen,
    setLegalModal,
    districtFreeText,
    setDistrictFreeText,
    blockFreeText,
    setBlockFreeText,
    villageFreeText,
    setVillageFreeText,
    kvkFreeText,
    setKvkFreeText,
    setLanguage,
    crops,
    emailOtpSent,
    emailOtp,
    setEmailOtp,
    sendingEmailOtp,
    verifyingEmailOtp,
    emailResendSeconds,
    onSendEmailOtp: handleSendEmailOtp,
    onVerifyEmailOtp: handleVerifyEmailOtp,
    onChangeEmail: handleChangeEmail,
    onEmailInputChange: handleEmailInputChange,
    studentIdPreviewUrl,
    studentIdOcr,
    onStudentIdUploaded: (res) => {
      setField("studentIdCardUrl", res.storageUri);
      setStudentIdPreviewUrl(res.previewUrl);
      setStudentIdOcr(res.ocr);
    },
    onApplyDetectedStudentFields: (fields) => {
      if (!form.name.trim() && fields.studentName) {
        setField("name", fields.studentName);
      }
      if (!form.collegeName.trim() && fields.collegeName) {
        setField("collegeName", fields.collegeName);
      }
      if (!form.universityName.trim() && fields.universityName) {
        setField("universityName", fields.universityName);
      }
      if (!form.courseName && fields.courseName) {
        const matched = COURSE_OPTIONS.find(
          (o) => o.label.toLowerCase() === fields.courseName!.toLowerCase(),
        );
        if (matched) {
          setField("courseName", matched.value);
        } else {
          setField("courseName", OTHER_VALUE);
          setField("courseNameOther", fields.courseName);
        }
      }
      toast.success("Applied detected ID card details to empty fields");
    },
    farmerIdPreviewUrl,
    farmerIdOcr,
    onFarmerIdUploaded: (res) => {
      setField("farmerIdCardUrl", res.storageUri);
      setFarmerIdPreviewUrl(res.previewUrl);
      setFarmerIdOcr(res.ocr);
    },
    onApplyDetectedFarmerFields: (fields) => {
      if (!form.name.trim() && fields.farmerName) {
        setField("name", fields.farmerName);
      }
      if (!form.farmerIdNumber.trim() && fields.farmerIdNumber) {
        setField("farmerIdNumber", fields.farmerIdNumber);
      }
      toast.success("Applied detected Farmer ID details to empty fields");
    },
  };

  return (
    <div className="flex h-[min(85dvh,720px)] w-full flex-col">
      {/* ── Header ── */}
      <div className="flex items-center justify-between gap-3 border-b border-border bg-surface px-4 sm:px-6 pt-4 pb-3 sm:pt-5 sm:pb-4 shrink-0">
        <div className="flex items-center gap-3">
          <BrandLogo className="h-9 w-9" />
          <div>
            <h1 className="text-sm sm:text-sm sm:text-base font-extrabold text-emerald-600 dark:text-emerald-400 leading-none">{t('app.name')}</h1>
            <p className="mt-0.5 text-[11px] sm:text-[11px] sm:text-xs text-muted-foreground">{t('completeProfileWizard.completeYourProfile')}</p>
          </div>
        </div>
        <Button
          onClick={handleLogout}
          variant="ghost"
          size="sm"
          className="gap-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/5"
        >
          <LogOut className="h-3.5 w-3.5" />
          {t('auth.logout')}
        </Button>
      </div>

      {/* ── Step indicator ── */}
      <div className="px-4 sm:px-6 pt-4 pb-2 sm:pt-5 shrink-0">
        <StepIndicator step={step} />
        {/* Step names are hidden on small screens, so show the current one here */}
        <p className="mt-2 text-center text-xs text-muted-foreground sm:hidden">
          {t("stepOf", { step, total: TOTAL_STEPS })}
          <span className="font-semibold text-foreground"> · {STEP_KEYS[step - 1]}</span>
        </p>
      </div>

      {/* ── Scrollable form area ── */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto overscroll-contain px-4 sm:px-6 pb-4 min-h-0"
      >
        <AnimatePresence
          mode="wait"
          custom={directionRef.current}
          // Start each step at the top instead of keeping the previous scroll position
          onExitComplete={() => scrollRef.current?.scrollTo({ top: 0 })}
        >
          <motion.div
            key={step}
            custom={directionRef.current}
            variants={{
              enter: (dir: number) => ({ x: dir > 0 ? 56 : -56, opacity: 0 }),
              center: { x: 0, opacity: 1 },
              exit: (dir: number) => ({ x: dir > 0 ? -56 : 56, opacity: 0 }),
            }}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ duration: 0.22, ease: [0.4, 0, 0.2, 1] }}
            className="h-full"
          >
            {step === 1 && <Step1 {...stepProps} />}
            {step === 2 && <Step2 {...stepProps} />}
            {step === 3 && <Step3 {...stepProps} />}
            {step === 4 && <Step4 {...stepProps} />}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* ── Sticky footer ── */}
      <div className="border-t border-border bg-surface px-4 sm:px-6 py-3 sm:py-4 shrink-0">
        <div className="flex items-center justify-between gap-3">
          {onBack || step > 1 ? (
            <Button
              variant="outline"
              onClick={back}
              disabled={loading}
              className="gap-1.5 text-xs sm:text-xs sm:text-sm"
            >
              <ArrowLeft className="h-4 w-4" />
              {t('common.back')}
            </Button>
          ) : (
            <span />
          )}
          {step < TOTAL_STEPS ? (
            <Button
              onClick={next}
              className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-xs sm:text-xs sm:text-sm"
            >
              <span>{t('common.continue')}</span>
              <ArrowRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </Button>
          ) : (
            <Button
              onClick={submit}
              disabled={loading}
              className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-xs sm:text-xs sm:text-sm"
            >
              {loading ? (
                <Loader2 className="h-3.5 w-3.5 sm:h-4 sm:w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              )}
              <span>{t('completeProfileWizard.submitRegistration')}</span>
            </Button>
          )}
        </div>
      </div>

      {/* ── Modals ── */}
      <CropPickerModal
        open={cropPickerOpen}
        onOpenChange={setCropPickerOpen}
        selected={form.cropType}
        onSelectionChange={(crops) => setField("cropType", crops)}
        crops={crops}
      />
      <LegalDocumentModal
        type={legalModal ?? "terms"}
        open={legalModal !== null}
        onOpenChange={(open) => !open && setLegalModal(null)}
      />
      <SignOutDialog
        open={logoutConfirmOpen}
        onOpenChange={setLogoutConfirmOpen}
      />
    </div>
  );
}
