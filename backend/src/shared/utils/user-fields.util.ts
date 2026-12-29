import { VerificationStatus } from '../classes/enums';
import type { User } from '../database/mongodb/schemas/user.schema';

/**
 * Maps legacy flat User field names to their dot-delimited nested paths
 * in the grouped UserSchema so updates and queries can translate uniformly.
 */
export const FLAT_TO_NESTED_USER_PATH: Record<string, string> = {
  // Auth
  otpHash: 'auth.smsOtp.hash',
  otpExpiresAt: 'auth.smsOtp.expiresAt',
  otpAttempts: 'auth.smsOtp.attempts',
  emailOtpHash: 'auth.emailOtp.hash',
  emailOtpExpiresAt: 'auth.emailOtp.expiresAt',
  emailOtpTarget: 'auth.emailOtp.target',
  emailOtpPurpose: 'auth.emailOtp.purpose',
  emailOtpAttempts: 'auth.emailOtp.attempts',
  emailVerifiedAt: 'auth.emailVerifiedAt',
  tokenVersion: 'auth.tokenVersion',
  lastLoginAt: 'auth.lastLoginAt',
  // Moderation
  verificationStatus: 'moderation.verificationStatus',
  suspendedAt: 'moderation.suspension.at',
  suspendedUntil: 'moderation.suspension.until',
  suspendedReason: 'moderation.suspension.reason',
  bannedAt: 'moderation.ban.at',
  bannedReason: 'moderation.ban.reason',
  rejectionReason: 'moderation.rejection.reason',
  rejectedAt: 'moderation.rejection.at',
  // Location
  state: 'location.state',
  district: 'location.district',
  block: 'location.block',
  village: 'location.village',
  kvk: 'location.kvk',
  // Personal
  age: 'personal.age',
  gender: 'personal.gender',
  // Farming
  farmSize: 'farming.farmSize',
  season: 'farming.season',
  cropType: 'farming.cropType',
  crops: 'farming.crops',
  // Education
  courseName: 'education.courseName',
  collegeName: 'education.collegeName',
  universityName: 'education.universityName',
  // Organization
  organisationType: 'organization.type',
  organizationName: 'organization.name',
  organizationRole: 'organization.role',
  numberOfFarmers: 'organization.numberOfFarmers',
  organizationState: 'organization.location.states',
  organizationDistrict: 'organization.location.district',
  organizationBlock: 'organization.location.block',
  organizationVillage: 'organization.location.village',
  // Consent
  consentGiven: 'consent.given',
  consentTimestamp: 'consent.acceptedAt',
  acceptedTermsVersion: 'consent.acceptedTermsVersion',
  acceptedTermsDocId: 'consent.acceptedTermsDocId',
  acceptedTermsAt: 'consent.acceptedTermsAt',
  acceptedPrivacyVersion: 'consent.acceptedPrivacyVersion',
  acceptedPrivacyDocId: 'consent.acceptedPrivacyDocId',
  acceptedPrivacyAt: 'consent.acceptedPrivacyAt',
  // Integrations
  expoPushToken: 'integrations.expoPushToken',
  razorpayContactId: 'integrations.razorpayContactId',
  // Admin provisioning
  isUserCreatedBySuperAdmin: 'adminProvisioning.createdBySuperAdmin',
  profileCreatedByAdminCompleted: 'adminProvisioning.profileCompleted',
};

/**
 * Resolves a flat or already-nested User field key to its schema path.
 */
export function resolveUserFieldPath(field: string): string {
  return FLAT_TO_NESTED_USER_PATH[field] ?? field;
}

/**
 * Converts a flat update map into MongoDB dot-notation `$set` keys so
 * `updateOne`/`findOneAndUpdate` never overwrites sibling subdocument fields.
 */
export function toUserDotUpdate(updates: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(updates)) {
    if (value === undefined) continue;
    out[resolveUserFieldPath(key)] = value;
  }
  return out;
}

/**
 * Reads a flat field name from a nested User document (supporting legacy docs gracefully).
 */
export function getUserField(user: Partial<User> | Record<string, unknown>, flatKey: string): unknown {
  const path = resolveUserFieldPath(flatKey);
  const parts = path.split('.');
  let cur: unknown = user;
  for (const part of parts) {
    if (cur == null || typeof cur !== 'object') {
      cur = undefined;
      break;
    }
    cur = (cur as Record<string, unknown>)[part];
  }
  if (cur !== undefined) return cur;
  // Fallback in case a pre-migration flat doc is ever read directly.
  return (user as Record<string, unknown>)[flatKey];
}

/**
 * Mutates an in-memory User object at the nested path for a flat field name,
 * initializing missing intermediate subdocument objects as needed.
 */
export function setUserField(user: User | Record<string, unknown>, flatKey: string, value: unknown): void {
  const path = resolveUserFieldPath(flatKey);
  const parts = path.split('.');
  let cur = user as Record<string, unknown>;
  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i];
    if (cur[key] == null || typeof cur[key] !== 'object') {
      cur[key] = {};
    }
    cur = cur[key] as Record<string, unknown>;
  }
  cur[parts[parts.length - 1]] = value;
}

/**
 * Serializes a nested User document into the flat PublicUser API response shape
 * expected by web and mobile clients (excluding OTPs and secrets).
 */
export function toFlatPublicUser(user: User) {
  return {
    id: user._id.toString(),
    mobileNumber: user.mobileNumber ?? null,
    username: user.username ?? null,
    name: user.name ?? '',
    email: user.email ?? null,
    category: user.category ?? null,
    state: user.location?.state ?? '',
    district: user.location?.district ?? '',
    block: user.location?.block ?? null,
    village: user.location?.village ?? null,
    kvk: user.location?.kvk ?? null,
    languagePreference: user.languagePreference ?? 'en',
    verificationStatus: user.moderation?.verificationStatus ?? VerificationStatus.PENDING,
    rejectionReason: user.moderation?.rejection?.reason ?? null,
    rejectedAt: user.moderation?.rejection?.at ?? null,
    role: user.role,
    createdAt: user.createdAt,
    age: user.personal?.age ?? null,
    gender: user.personal?.gender ?? null,
    farmSize: user.farming?.farmSize ?? null,
    season: user.farming?.season ?? null,
    cropType: user.farming?.cropType ?? null,
    courseName: user.education?.courseName ?? null,
    collegeName: user.education?.collegeName ?? null,
    universityName: user.education?.universityName ?? null,
    organisationType: user.organization?.type ?? null,
    organizationName: user.organization?.name ?? null,
    organizationRole: user.organization?.role ?? null,
    numberOfFarmers: user.organization?.numberOfFarmers ?? null,
    organizationState: user.organization?.location?.states ?? null,
    organizationDistrict: user.organization?.location?.district ?? null,
    organizationBlock: user.organization?.location?.block ?? null,
    organizationVillage: user.organization?.location?.village ?? null,
    consentGiven: user.consent?.given ?? false,
    acceptedTermsVersion: user.consent?.acceptedTermsVersion ?? null,
    acceptedPrivacyVersion: user.consent?.acceptedPrivacyVersion ?? null,
    isUserCreatedBySuperAdmin: user.adminProvisioning?.createdBySuperAdmin ?? false,
    profileCreatedByAdminCompleted: user.adminProvisioning?.profileCompleted ?? false,
    isAnveshanUser: !!user.isAnveshanUser,
    isTester: !!user.is_tester,
  };
}
