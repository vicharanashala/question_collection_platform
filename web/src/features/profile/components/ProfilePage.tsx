import { useState, useEffect } from "react";
import { useAuth } from "@/stores/AuthContext";
import { useLanguage } from "@/hooks/services/useLanguage";
import type { SupportedLanguageCode } from "@/i18n";
import { authApi, lgdApi, getErrorMessage } from "@/services/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/atoms/card";
import { Button } from "@/components/atoms/button";
import { Input } from "@/components/atoms/input";
import { Label } from "@/components/atoms/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/atoms/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/atoms/tabs";
import { Badge } from "@/components/atoms/badge";
import { cn, getInitials, formatDate } from "@/lib/utils";
import { isEndUser } from "@/config/roles";
import {
  Phone,
  MapPin,
  Calendar,
  Globe,
  Edit2,
  Shield,
  CheckCircle,
  AlertCircle,
  Clock,
  Leaf,
  Users,
  GraduationCap,
  Building2,
  MapPinned,
  Lock,
  User,
  Mail,
} from "lucide-react";
import { toast } from "sonner";
import type { AuthUser } from "@/types";
import type {
  LgdState,
  LgdDistrict,
  LgdSubDistrict,
  LgdVillage,
  LgdKvk,
} from "@/services/api";
import { useTranslation } from 'react-i18next';
import { LinkEmailDialog } from "@/components/user/profile/LinkEmailDialog";
import { LinkEmailButton } from "@/components/user/profile/LinkEmailButton";
import { VerifiedEmail } from "@/components/user/profile/VerifiedEmail";

const LANGUAGES = [
  { value: "en", label: "English" },
  { value: "hi", label: "Hindi" },
  { value: "mr", label: "Marathi" },
  { value: "ta", label: "Tamil" },
  { value: "te", label: "Telugu" },
  { value: "bn", label: "Bengali" },
  { value: "kn", label: "Karnataka" },
  { value: "ml", label: "Malayalam" },
  { value: "gu", label: "Gujarati" },
  { value: "pa", label: "Punjabi" },
];

const GENDERS = ["Male", "Female", "Other", "Prefer not to say"];

const ROLE_LABELS: Record<string, string> = {
  user: "Farmer",
  curator: "Curator",
  admin: "Admin",
  super_admin: "Super Admin",
  finance: "Finance",
};

// ─── Helpers ───────────────────────────────────────────────────────────────────

function VerificationBadge({ status }: { status: string }) {
  const map: Record<
    string,
    { label: string; cls: string; icon: React.ElementType }
  > = {
    verified: {
      label: "Verified",
      cls: "bg-emerald-500 text-white",
      icon: CheckCircle,
    },
    pending: {
      label: "Pending Review",
      cls: "bg-amber-500 text-white",
      icon: Clock,
    },
    manual_review: {
      label: "Under Review",
      cls: "bg-blue-500 text-white",
      icon: AlertCircle,
    },
    suspended: {
      label: "Suspended",
      cls: "bg-orange-400 text-white",
      icon: AlertCircle,
    },
    banned: {
      label: "Banned",
      cls: "bg-red-600 text-white",
      icon: AlertCircle,
    },
  };
  const {
    label,
    cls,
    icon: Icon,
  } = map[status] ?? {
    label: status,
    cls: "bg-muted text-muted-foreground",
    icon: AlertCircle,
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] sm:text-xs font-semibold capitalize",
        cls,
      )}
    >
      <Icon className="h-3 w-3" />
      {label}
    </span>
  );
}

function FieldRow({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ElementType;
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between text-xs sm:text-xs sm:text-sm">
      <div className="flex items-center gap-2.5 text-text-tertiary">
        <Icon className="h-4 w-4" />
        {label}
      </div>
      <span className="font-medium text-text text-right">{value || "—"}</span>
    </div>
  );
}

// ─── Edit dialog ───────────────────────────────────────────────────────────────

interface EditForm {
  name: string;
  age: string;
  gender: string;
  state: string;
  district: string;
  block: string;
  village: string;
  kvk: string;
  farmSize: string;
  cropType: string;
  courseName: string;
  collegeName: string;
  universityName: string;
  organisationType: string;
  organizationName: string;
  organizationRole: string;
  numberOfFarmers: string;
  /**
   * `organizationState` is stored as `string[]` on the server (an organisation
   * can operate in multiple states). The edit dialog renders this as a
   * comma-separated text input for simplicity — we split it back into an array
   * on save and join it for display.
   */
  organizationState: string;
  organizationDistrict: string;
  organizationBlock: string;
  organizationVillage: string;
  season: string;
  languagePreference: string;
}

function blank(s: string | null | undefined) {
  return s ?? "";
}

/** Convert the server-side `string[] | null` into a comma-separated display string. */
function orgStatesToString(states: string[] | null | undefined): string {
  return states && states.length > 0 ? states.join(", ") : "";
}

/**
 * Convert the comma-separated text input back to a `string[]`. Filters out
 * blank entries so a trailing comma doesn't add an empty string.
 */
function parseOrgStates(text: string): string[] {
  return text
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function EditProfileDialog({
  user,
  open,
  onClose,
  onSaved,
}: {
  user: AuthUser;
  open: boolean;
  onClose: () => void;
  onSaved: (u: AuthUser) => void;
}) {
  const { t } = useTranslation();
  const { setLanguage } = useLanguage();
  const [tab, setTab] = useState("personal");
  const [saving, setSaving] = useState(false);

  // LGD location dropdown options
  const [states, setStates] = useState<LgdState[]>([]);
  const [districts, setDistricts] = useState<LgdDistrict[]>([]);
  const [subdistricts, setSubdistricts] = useState<LgdSubDistrict[]>([]);
  const [villages, setVillages] = useState<LgdVillage[]>([]);
  const [kvks, setKvks] = useState<LgdKvk[]>([]);

  // Loading flags for dependent dropdowns
  const [loadingDistricts, setLoadingDistricts] = useState(false);
  const [loadingSubdistricts, setLoadingSubdistricts] = useState(false);
  const [loadingVillages, setLoadingVillages] = useState(false);
  const [loadingKvks, setLoadingKvks] = useState(false);

  // On open: load states, then pre-load the children of the saved location.
  // Saved values are names; older records may hold LGD codes, so match either.
  useEffect(() => {
    if (!open) return;
    lgdApi
      .getStates()
      .then(({ states }) => setStates(states))
      .catch(() => undefined);
  }, [open]);

  const [form, setForm] = useState<EditForm>({
    name: blank(user.name),
    age: user.age ? String(user.age) : "",
    gender: blank(user.gender),
    state: blank(user.state),
    district: blank(user.district),
    block: blank(user.block),
    village: blank(user.village),
    kvk: blank(user.kvk),
    farmSize: blank(user.farmSize),
    cropType: blank(user.cropType),
    courseName: blank(user.courseName),
    collegeName: blank(user.collegeName),
    universityName: blank(user.universityName),
    organisationType: blank(user.organisationType),
    organizationName: blank(user.organizationName),
    organizationRole: blank(user.organizationRole),
    numberOfFarmers:
      user.numberOfFarmers != null ? String(user.numberOfFarmers) : "",
    organizationState: orgStatesToString(user.organizationState),
    organizationDistrict: blank(user.organizationDistrict),
    organizationBlock: blank(user.organizationBlock),
    organizationVillage: blank(user.organizationVillage),
    season: blank(user.season),
    languagePreference: blank(user.languagePreference),
  });

  // When dialog opens with pre-filled state/district, pre-load their children
  useEffect(() => {
    if (!open) return;
    const s = form.state;
    const d = form.district;
    const b = form.block;
    if (s) {
      lgdApi
        .getDistricts(s)
        .then(({ districts }) => {
          setDistricts(districts);
          if (d) {
            lgdApi
              .getSubDistricts(d)
              .then(({ subdistricts }) => {
                setSubdistricts(subdistricts);
                if (b) {
                  lgdApi
                    .getVillages(b)
                    .then(({ villages }) => setVillages(villages))
                    .catch(() => undefined);
                }
              })
              .catch(() => undefined);
          }
        })
        .catch(() => undefined);
    }
  }, [open, form.state, form.district, form.block]);

  // Reset form when user changes or dialog opens
  useEffect(() => {
    if (open) {
      setForm({
        name: blank(user.name),
        age: user.age ? String(user.age) : "",
        gender: blank(user.gender),
        state: blank(user.state),
        district: blank(user.district),
        block: blank(user.block),
        village: blank(user.village),
        kvk: blank(user.kvk),
        farmSize: blank(user.farmSize),
        cropType: blank(user.cropType),
        courseName: blank(user.courseName),
        collegeName: blank(user.collegeName),
        universityName: blank(user.universityName),
        organisationType: blank(user.organisationType),
        organizationName: blank(user.organizationName),
        organizationRole: blank(user.organizationRole),
        numberOfFarmers:
          user.numberOfFarmers != null ? String(user.numberOfFarmers) : "",
        organizationState: orgStatesToString(user.organizationState),
        organizationDistrict: blank(user.organizationDistrict),
        organizationBlock: blank(user.organizationBlock),
        organizationVillage: blank(user.organizationVillage),
        season: blank(user.season),
        languagePreference: blank(user.languagePreference),
      });
      setTab("personal");
    }
  }, [open, user]);

  function set(key: keyof EditForm, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  // Cascade: reset children when a parent changes
  function onStateChange(code: string) {
    setForm((f) => ({
      ...f,
      state: code,
      district: "",
      block: "",
      village: "",
      kvk: "",
    }));
    setDistricts([]);
    setSubdistricts([]);
    setVillages([]);
    setKvks([]);
    if (!code) return;
    setLoadingDistricts(true);
    lgdApi
      .getDistricts(code)
      .then(({ districts }) => setDistricts(districts))
      .catch(() => undefined)
      .finally(() => setLoadingDistricts(false));
  }

  function onDistrictChange(code: string) {
    setForm((f) => ({ ...f, district: code, block: "", village: "", kvk: "" }));
    setSubdistricts([]);
    setVillages([]);
    setKvks([]);
    if (!code) return;
    setLoadingSubdistricts(true);
    lgdApi
      .getSubDistricts(code)
      .then(({ subdistricts }) => setSubdistricts(subdistricts))
      .catch(() => undefined)
      .finally(() => setLoadingSubdistricts(false));
  }

  function onBlockChange(code: string) {
    setForm((f) => ({ ...f, block: code, village: "", kvk: "" }));
    setVillages([]);
    setKvks([]);
    if (!code) return;
    setLoadingVillages(true);
    lgdApi
      .getVillages(code)
      .then(({ villages }) => setVillages(villages))
      .catch(() => undefined)
      .finally(() => setLoadingVillages(false));
  }

  function onVillageChange(code: string) {
    setForm((f) => ({ ...f, village: code, kvk: "" }));
    setKvks([]);
    if (!code) return;
    // KVK is keyed by district, not village — find the district code from current form
    const distCode = form.district;
    if (!distCode) return;
    setLoadingKvks(true);
    lgdApi
      .getKvks(distCode)
      .then(({ kvks }) => setKvks(kvks))
      .catch(() => undefined)
      .finally(() => setLoadingKvks(false));
  }

  function onKvkChange(code: string) {
    setForm((f) => ({ ...f, kvk: code }));
  }

  async function handleSave() {
    if (!form.name.trim()) {
      toast.error(t('profilePage.nameCannotBeEmpty'));
      return;
    }
    setSaving(true);
    try {
      const payload: Record<string, any> = { name: form.name.trim() };
      if (form.age) payload.age = parseInt(form.age) || 0;
      if (form.gender) payload.gender = form.gender;
      if (form.state) payload.state = form.state;
      if (form.district) payload.district = form.district;
      if (form.block) payload.block = form.block;
      if (form.village) payload.village = form.village;
      if (form.kvk) payload.kvk = form.kvk;
      if (form.farmSize) payload.farmSize = form.farmSize;
      if (form.cropType) payload.cropType = form.cropType;
      if (form.courseName) payload.courseName = form.courseName;
      if (form.collegeName) payload.collegeName = form.collegeName;
      if (form.universityName) payload.universityName = form.universityName;
      if (form.organisationType)
        payload.organisationType = form.organisationType;
      if (form.organizationName)
        payload.organizationName = form.organizationName;
      if (form.organizationRole)
        payload.organizationRole = form.organizationRole;
      if (form.numberOfFarmers)
        payload.numberOfFarmers = parseInt(form.numberOfFarmers) || 0;
      if (form.organizationState)
        payload.organizationState = parseOrgStates(form.organizationState);
      if (form.organizationDistrict)
        payload.organizationDistrict = form.organizationDistrict;
      if (form.organizationBlock)
        payload.organizationBlock = form.organizationBlock;
      if (form.organizationVillage)
        payload.organizationVillage = form.organizationVillage;
      if (form.season) payload.season = form.season;
      if (isEndUser(user)) {
        // End users keep their saved language preference.
        if (form.languagePreference)
          payload.languagePreference = form.languagePreference;
      } else {
        // Staff roles are locked to English regardless of any stale value in
        // the form (e.g. 'hi' carried over from a previous profile version).
        payload.languagePreference = "en";
      }

      const { user: updated } = await authApi.updateMe(payload);
      onSaved(updated);
      toast.success(t('profilePage.profileUpdated'));
      onClose();
    } catch (e) {
      toast.error(getErrorMessage(e, "Failed to update profile"));
    } finally {
      setSaving(false);
    }
  }

const gridCls = "grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4"

const fieldCls = "space-y-1.5"

const labelCls = "text-xs sm:text-sm text-text-secondary"

const inputCls = "h-9 text-xs sm:text-sm w-full"

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="w-[85vw] !max-w-[1000px] max-h-[85vh] overflow-y-auto p-4">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Edit2 className="h-4 w-4" />
            {t('profile.editProfile')}
          </DialogTitle>
        </DialogHeader>

        <Tabs value={tab} onValueChange={setTab} className="mt-2">
          <TabsList className="grid grid-cols-2 w-full">
            <TabsTrigger value="personal">{t('profilePage.personal')}</TabsTrigger>
            <TabsTrigger value="location">{t('profile.location')}</TabsTrigger>
          </TabsList>

          {/* ── Personal ── */}

          <TabsContent value="personal" className="mt-4">
  <div className={gridCls}>

    <div className={fieldCls}>
      <Label className={labelCls}>{t('profilePage.fullName')}</Label>
      <Input
        className={inputCls}
        value={form.name}
        onChange={(e) => set("name", e.target.value)}
        maxLength={100}
      />
    </div>

    <div className={fieldCls}>
      <Label className={labelCls}>{t('age')}</Label>
      <Input
        className={inputCls}
        type="number"
        min={1}
        max={120}
        value={form.age}
        onChange={(e) => set("age", e.target.value)}
        placeholder={t('profilePage.35')}
      />
    </div>

    <div className={fieldCls}>
      <Label className={labelCls}>{t('profile.gender')}</Label>
      <select
        className="h-9 w-full rounded-md border border-border-subtle bg-surface-variant px-2 text-xs sm:text-sm text-text focus:outline-none focus:ring-2 focus:ring-focus"
        value={form.gender}
        onChange={(e) => set("gender", e.target.value)}
      >
        <option value="">{t('profilePage.select')}</option>
        {GENDERS.map((g) => (
          <option key={g} value={g}>
            {g}
          </option>
        ))}
      </select>
    </div>

    <div className={fieldCls}>
      <Label className={labelCls}>{t('speech.stt.language')}</Label>

      {isEndUser(user) ? (
        <select
          className="h-9 w-full rounded-md border border-border-subtle bg-surface-variant px-2 text-xs sm:text-sm text-text focus:outline-none focus:ring-2 focus:ring-focus"
          value={form.languagePreference}
          onChange={(e) => {
            const v = e.target.value
            set("languagePreference", v)
            void setLanguage(v as SupportedLanguageCode)
          }}
        >
          {LANGUAGES.map((l) => (
            <option key={l.value} value={l.value}>
              {l.label}
            </option>
          ))}
        </select>
      ) : (
        <div className="h-9 flex items-center text-xs sm:text-sm text-text-secondary">{t('translatableText.english')}</div>
      )}
    </div>

  </div>
</TabsContent>

          {/* ── Location ── */}

          <TabsContent value="location" className="mt-4">
  <div className={gridCls}>

    <div className={fieldCls}>
      <Label className={labelCls}>{t('admin.state')}</Label>
      <select
        className="h-9 w-full rounded-md border border-border-subtle bg-surface-variant px-2 text-xs sm:text-sm text-text focus:outline-none focus:ring-2 focus:ring-focus"
        value={form.state}
        onChange={(e) => onStateChange(e.target.value)}
      >
        <option value="">{t('profilePage.selectState')}</option>
        {states.map((s) => (
          <option key={s.code} value={s.code}>
            {s.name}
          </option>
        ))}
      </select>
    </div>

    <div className={fieldCls}>
      <Label className={labelCls}>{t('auth.district')}</Label>
      <select
        className="h-9 w-full rounded-md border border-border-subtle bg-surface-variant px-2 text-xs sm:text-sm text-text focus:outline-none focus:ring-2 focus:ring-focus disabled:opacity-50"
        value={form.district}
        onChange={(e) => onDistrictChange(e.target.value)}
        disabled={!form.state || loadingDistricts}
      >
        <option value="">{t('profilePage.selectDistrict')}</option>
        {districts.map((d) => (
          <option key={d.code} value={d.code}>
            {d.name}
          </option>
        ))}
      </select>
    </div>

    <div className={fieldCls}>
      <Label className={labelCls}>{t('block')}</Label>
      <select
        className="h-9 w-full rounded-md border border-border-subtle bg-surface-variant px-2 text-xs sm:text-sm text-text focus:outline-none focus:ring-2 focus:ring-focus disabled:opacity-50"
        value={form.block}
        onChange={(e) => onBlockChange(e.target.value)}
        disabled={!form.district || loadingSubdistricts}
      >
        <option value="">{t('profilePage.selectBlock')}</option>
        {subdistricts.map((b) => (
          <option key={b.code} value={b.code}>
            {b.name}
          </option>
        ))}
      </select>
    </div>

    <div className={fieldCls}>
      <Label className={labelCls}>{t('village')}</Label>
      <select
        className="h-9 w-full rounded-md border border-border-subtle bg-surface-variant px-2 text-xs sm:text-sm text-text focus:outline-none focus:ring-2 focus:ring-focus disabled:opacity-50"
        value={form.village}
        onChange={(e) => onVillageChange(e.target.value)}
        disabled={!form.block || loadingVillages}
      >
        <option value="">{t('profilePage.selectVillage')}</option>
        {villages.map((v) => (
          <option key={v.code} value={v.name}>
            {v.name}
          </option>
        ))}
      </select>
    </div>

    <div className={fieldCls}>
      <Label className={labelCls}>{t('profile.kvk')}</Label>
      <select
        className="h-9 w-full rounded-md border border-border-subtle bg-surface-variant px-2 text-xs sm:text-sm text-text focus:outline-none focus:ring-2 focus:ring-focus disabled:opacity-50"
        value={form.kvk}
        onChange={(e) => onKvkChange(e.target.value)}
        disabled={!form.district || loadingKvks}
      >
        <option value="">{t('profilePage.selectKvk')}</option>
        {kvks.map((k) => (
          <option key={k.code} value={k.address}>
            {k.address}
          </option>
        ))}
      </select>
    </div>

  </div>
</TabsContent>

        </Tabs>

        <DialogFooter className="gap-2 border-t border-border-subtle px-4 py-3 sm:gap-0 sm:px-6 sm:py-4">
          <Button variant="outline" onClick={onClose} disabled={saving}>{t('common.cancel')}</Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? t('profilePage.saving') : t('editProfile.saveChanges')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Main page ─────────────────────────────────────────────────────────────────

export function ProfilePage() {
  const { t } = useTranslation();
  const { user, updateUser } = useAuth();
  const { setLanguage } = useLanguage();
  const [editOpen, setEditOpen] = useState(false);
  const [linkEmailOpen, setLinkEmailOpen] = useState(false);

  if (!user) return null;

  const initials = getInitials(user.name || "", user.mobileNumber);
  const locationStr =
    [user.district, user.state].filter(Boolean).join(", ") || "—";

  function handleSaved(updated: AuthUser) {
    updateUser({ ...updated });
    // Switch the whole app's i18n language to match the saved preference so
    // the page re-renders in the new language immediately (the EditProfileDialog
    // already calls setLanguage for live preview, but the user might save
    // without changing the select — sync here too to keep them consistent).
    if (updated.languagePreference) {
      void setLanguage(updated.languagePreference as SupportedLanguageCode);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-text">{t('profilePage.myProfile')}</h2>
          <p className="text-xs sm:text-xs sm:text-sm text-text-tertiary mt-0.5">{t('profilePage.manageYourAccountAnd')}</p>
        </div>
        <Button onClick={() => setEditOpen(true)}>
          <Edit2 className="h-4 w-4 mr-1.5" />
          {t('profile.editProfile')}
        </Button>
      </div>

      {/* Stats */}
      {/* <StatsStrip userId={user.id} /> */}

      {/* Hero card */}
      <Card className="shadow-sm">
        <CardContent className="p-6">
          <div className="flex items-center gap-5 flex-wrap">
            <div className="relative shrink-0">
              <div className="flex h-14 w-14 items-center justify-center rounded-full text-base sm:text-base sm:text-lg font-black bg-primary text-primary-foreground shadow-sm ring-2 ring-primary/20">
                {initials}
              </div>
              <span
                className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-surface bg-emerald-500"
                title={t('profilePage.active')}
              />
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-3 flex-wrap">
                <h2 className="text-lg sm:text-lg sm:text-xl font-extrabold text-text truncate">
                  {user.name || "Unnamed User"}
                </h2>
                <Badge
                  variant="outline"
                  className="capitalize text-[11px] sm:text-[11px] sm:text-xs"
                >
                  <Shield className="h-3 w-3 mr-1" />
                  {ROLE_LABELS[user.role] ?? user.role}
                </Badge>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <VerificationBadge
                  status={user.verificationStatus ?? "pending"}
                />
                <span className="text-xs sm:text-xs sm:text-sm text-text-tertiary">
                  {user.mobileNumber}
                </span>
                {user.category && user.role === "user" && (
                  <Badge
                    variant="secondary"
                    className="capitalize text-[11px] sm:text-[11px] sm:text-xs"
                  >
                    {user.category}
                  </Badge>
                )}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Two-column: Account + Security */}
      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm sm:text-sm sm:text-base font-semibold flex items-center gap-2">
              <User className="h-4 w-4 text-primary" />
              {t('userDetailPage.accountDetails')}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <FieldRow icon={Phone} label={t('anveshan.detailMobile')} value={user.mobileNumber} />
            <FieldRow
              icon={Mail}
              label="Email"
              value={
                user.email ? (
                  <VerifiedEmail email={user.email} />
                ) : (
                  <LinkEmailButton onClick={() => setLinkEmailOpen(true)} />
                )
              }
            />
            <FieldRow icon={MapPin} label={t('profile.location')} value={locationStr} />
            <FieldRow
              icon={Calendar}
              label={t('profilePage.joined')}
              value={user.createdAt ? formatDate(user.createdAt) : "—"}
            />
            <FieldRow
              icon={Globe}
              label={t('speech.stt.language')}
              value={
                LANGUAGES.find((l) => l.value === user.languagePreference)
                  ?.label ??
                user.languagePreference ??
                "English"
              }
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm sm:text-sm sm:text-base font-semibold flex items-center gap-2">
              <Shield className="h-4 w-4 text-primary" />
              {t('profilePage.securityAccess')}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <FieldRow
              icon={Lock}
              label={t('profile.completion.fieldRole')}
              value={ROLE_LABELS[user.role] ?? user.role}
            />
            <FieldRow
              icon={Clock}
              label={t('profilePage.lastLogin')}
              value={user.lastLoginAt ? formatDate(user.lastLoginAt) : "—"}
            />
            <FieldRow
              icon={Shield}
              label={t('auth.consentTitle')}
              value={user.consentGiven ? "Given" : "Not Given"}
            />
            <FieldRow
              icon={MapPin}
              label={t('profilePage.activeState')}
              value={user.state || "—"}
            />
          </CardContent>
        </Card>
      </div>

      {/* Personal location */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm sm:text-sm sm:text-base font-semibold flex items-center gap-2">
            <MapPinned className="h-4 w-4 text-primary" />
            {t('userDetailPage.personalLocation')}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {[
              { label: "State", value: user.state || "—" },
              { label: "District", value: user.district || "—" },
              { label: "Block", value: user.block || "—" },
              { label: "Village", value: user.village || "—" },
            ].map(({ label, value }) => (
              <div key={label} className="flex flex-col gap-1">
                <span className="text-[11px] sm:text-[11px] sm:text-xs font-medium text-text-tertiary uppercase tracking-wide">
                  {label}
                </span>
                <span className="text-xs sm:text-xs sm:text-sm font-semibold text-text">
                  {value}
                </span>
              </div>
            ))}
          </div>
          {user.kvk && (
            <div className="mt-3 flex items-center gap-2 text-xs sm:text-xs sm:text-sm">
              <span className="font-medium text-text-tertiary">{t('profilePage.kvk')}</span>
              <span className="text-text">{user.kvk}</span>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Personal details */}
      {(user.age || user.gender) && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm sm:text-sm sm:text-base font-semibold">{t('profilePage.personalDetails')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {user.age && (
              <FieldRow icon={User} label={t('age')} value={String(user.age)} />
            )}
            {user.gender && (
              <FieldRow icon={User} label={t('profile.gender')} value={user.gender} />
            )}
          </CardContent>
        </Card>
      )}

      {/* Organisation section */}
      {(user.organizationState ||
        user.organizationDistrict ||
        user.organizationBlock ||
        user.organizationVillage ||
        user.organizationName ||
        user.organizationRole) && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm sm:text-sm sm:text-base font-semibold flex items-center gap-2">
              <Building2 className="h-4 w-4 text-primary" />
              {t('profile.completion.fieldOrganisationName')}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {user.organizationName && (
              <FieldRow
                icon={Building2}
                label={t('profilePage.orgName')}
                value={user.organizationName}
              />
            )}
            {user.organizationRole && (
              <FieldRow
                icon={Building2}
                label={t('yourRole')}
                value={user.organizationRole}
              />
            )}
            {user.organisationType && (
              <FieldRow
                icon={Building2}
                label={t('profile.orgType')}
                value={user.organisationType}
              />
            )}
            {user.numberOfFarmers && (
              <FieldRow
                icon={Users}
                label={t('editProfile.numberOfFarmers')}
                value={String(user.numberOfFarmers)}
              />
            )}
          </CardContent>
          <CardContent className="pt-0 grid grid-cols-2 sm:grid-cols-4 gap-4">
            {[
              { label: "Org. State", value: user.organizationState || "—" },
              {
                label: "Org. District",
                value: user.organizationDistrict || "—",
              },
              { label: "Org. Block", value: user.organizationBlock || "—" },
              { label: "Org. Village", value: user.organizationVillage || "—" },
            ].map(({ label, value }) => (
              <div key={label} className="flex flex-col gap-1">
                <span className="text-[11px] sm:text-[11px] sm:text-xs font-medium text-text-tertiary uppercase tracking-wide">
                  {label}
                </span>
                <span className="text-xs sm:text-xs sm:text-sm font-semibold text-text">
                  {value}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Category-specific details */}
      {user.category === "farmer" && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm sm:text-sm sm:text-base font-semibold flex items-center gap-2">
              <Leaf className="h-4 w-4 text-emerald-500" />
              {t('profilePage.farmingDetails')}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {user.farmSize && (
              <FieldRow icon={Leaf} label={t('profile.completion.fieldFarmSize')} value={user.farmSize} />
            )}
            {user.cropType && (
              <FieldRow icon={Leaf} label={t('profile.completion.fieldCropType')} value={user.cropType} />
            )}
            {user.season && (
              <FieldRow icon={Leaf} label={t('profile.season')} value={user.season} />
            )}
          </CardContent>
        </Card>
      )}

      {user.category === "student" && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm sm:text-sm sm:text-base font-semibold flex items-center gap-2">
              <GraduationCap className="h-4 w-4 text-purple-500" />
              {t('profilePage.educationDetails')}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {user.courseName && (
              <FieldRow
                icon={GraduationCap}
                label={t('profile.course')}
                value={user.courseName}
              />
            )}
            {user.collegeName && (
              <FieldRow
                icon={GraduationCap}
                label={t('profile.college')}
                value={user.collegeName}
              />
            )}
            {user.universityName && (
              <FieldRow
                icon={GraduationCap}
                label={t('profile.completion.fieldUniversityName')}
                value={user.universityName}
              />
            )}
          </CardContent>
        </Card>
      )}

      {(user.category === "volunteer" || user.category === "ngo") && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm sm:text-sm sm:text-base font-semibold flex items-center gap-2">
              <Building2 className="h-4 w-4 text-orange-500" />
              {t('profilePage.volunteerNgoDetails')}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {user.organisationType && (
              <FieldRow
                icon={Building2}
                label={t('profile.orgType')}
                value={user.organisationType}
              />
            )}
            {user.season && (
              <FieldRow icon={Leaf} label={t('profile.season')} value={user.season} />
            )}
            {user.cropType && (
              <FieldRow icon={Leaf} label={t('profile.completion.fieldCropType')} value={user.cropType} />
            )}
          </CardContent>
        </Card>
      )}

      {/* Preferences */}
      {/* <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm sm:text-sm sm:text-base font-semibold flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-primary" />
            Preferences
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5 text-xs sm:text-xs sm:text-sm text-text-tertiary">
              <HelpCircle className="h-4 w-4" />
              Help & FAQ
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="text-primary hover:text-primary/80"
              onClick={() => navigate('/faqs')}
            >
              View
            </Button>
          </div>
        </CardContent>
      </Card> */}

      {/* Edit dialog */}
      <EditProfileDialog
        user={user}
        open={editOpen}
        onClose={() => setEditOpen(false)}
        onSaved={handleSaved}
      />
      <LinkEmailDialog open={linkEmailOpen} onOpenChange={setLinkEmailOpen} onLinked={(email) => updateUser({ email })} />
    </div>
  );
}
