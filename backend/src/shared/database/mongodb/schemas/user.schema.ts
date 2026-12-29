import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";
import {
  VerificationStatus,
  UserCategory,
  UserRole,
  EmailOtpPurpose,
} from "../../../classes/enums";

export type UserDocument = User & Document;

/* ---------- Auth ---------- */

@Schema({ _id: false })
export class SmsOtp {
  @Prop({ type: String, default: null })
  hash: string | null;

  @Prop({ type: Date, default: null })
  expiresAt: Date | null;

  @Prop({ type: Number, default: 0 })
  attempts?: number;
}

@Schema({ _id: false })
export class EmailOtp {
  @Prop({ type: String, default: null })
  hash: string | null;

  @Prop({ type: Date, default: null })
  expiresAt: Date | null;

  @Prop({ type: String, lowercase: true, trim: true, default: null })
  target: string | null;

  // Prevents an OTP issued for one flow being replayed in another.
  @Prop({ type: String, enum: EmailOtpPurpose, default: null })
  purpose: EmailOtpPurpose | null;

  @Prop({ type: Number, default: 0 })
  attempts?: number;
}

@Schema({ _id: false })
export class UserAuth {
  @Prop({ type: SmsOtp, default: () => ({}) })
  smsOtp: SmsOtp;

  @Prop({ type: EmailOtp, default: () => ({}) })
  emailOtp: EmailOtp;

  @Prop({ type: Date, default: null })
  emailVerifiedAt: Date | null;

  // Legacy JWT invalidation counter.
  @Prop({ type: Number, default: 0 })
  tokenVersion: number;

  @Prop({ type: Date, default: null })
  lastLoginAt: Date | null;
}

/* ---------- Moderation ---------- */

@Schema({ _id: false })
export class Suspension {
  @Prop({ type: Date, default: null })
  at: Date | null;

  @Prop({ type: Date, default: null })
  until: Date | null;

  @Prop({ type: String, default: null })
  reason: string | null;
}

@Schema({ _id: false })
export class Ban {
  @Prop({ type: Date, default: null })
  at: Date | null;

  @Prop({ type: String, default: null })
  reason: string | null;
}

@Schema({ _id: false })
export class Rejection {
  @Prop({ type: Date, default: null })
  at: Date | null;

  @Prop({ type: String, default: null })
  reason: string | null;
}

@Schema({ _id: false })
export class UserModeration {
  @Prop({ type: String, enum: VerificationStatus, default: VerificationStatus.PENDING })
  verificationStatus: VerificationStatus;

  @Prop({ type: Suspension, default: () => ({}) })
  suspension: Suspension;

  @Prop({ type: Ban, default: () => ({}) })
  ban: Ban;

  @Prop({ type: Rejection, default: () => ({}) })
  rejection: Rejection;
}

/* ---------- Location ---------- */

@Schema({ _id: false })
export class UserLocation {
  @Prop({ type: String, default: "" })
  state: string;

  @Prop({ type: String, default: "" })
  district: string;

  @Prop({ type: String, default: null })
  block: string | null;

  @Prop({ type: String, default: null })
  village: string | null;

  @Prop({ type: String, default: null })
  kvk: string | null;
}

/* ---------- Profile (category specific) ---------- */

@Schema({ _id: false })
export class PersonalDetails {
  @Prop({ type: Number, default: null })
  age: number | null;

  @Prop({ type: String, default: null })
  gender: string | null;
}

@Schema({ _id: false })
export class FarmingDetails {
  @Prop({ type: String, default: null })
  farmSize: string | null;

  @Prop({ type: String, default: null })
  season: string | null;

  @Prop({ type: String, default: null })
  cropType: string | null;

  @Prop({ type: [String], default: [] })
  crops: string[];
}

@Schema({ _id: false })
export class EducationDetails {
  @Prop({ type: String, default: null })
  courseName: string | null;

  @Prop({ type: String, default: null })
  collegeName: string | null;

  @Prop({ type: String, default: null })
  universityName: string | null;
}

@Schema({ _id: false })
export class OrganizationLocation {
  @Prop({ type: [String], default: null })
  states: string[] | null;

  @Prop({ type: String, default: null })
  district: string | null;

  @Prop({ type: String, default: null })
  block: string | null;

  @Prop({ type: String, default: null })
  village: string | null;
}

@Schema({ _id: false })
export class OrganizationDetails {
  // FPO/NGO sub-type.
  @Prop({ type: String, default: null })
  type: string | null;

  @Prop({ type: String, default: null })
  name: string | null;

  @Prop({ type: String, default: null })
  role: string | null;

  @Prop({ type: Number, default: null })
  numberOfFarmers: number | null;

  @Prop({ type: OrganizationLocation, default: () => ({}) })
  location: OrganizationLocation;
}

/* ---------- Misc groups ---------- */

@Schema({ _id: false })
export class UserConsent {
  @Prop({ type: Boolean, default: false })
  given: boolean;

  @Prop({ type: Date, default: null })
  acceptedAt: Date | null;

  @Prop({ type: String, default: null })
  acceptedTermsVersion?: string | null;

  @Prop({ type: String, default: null })
  acceptedTermsDocId?: string | null;

  @Prop({ type: Date, default: null })
  acceptedTermsAt?: Date | null;

  @Prop({ type: String, default: null })
  acceptedPrivacyVersion?: string | null;

  @Prop({ type: String, default: null })
  acceptedPrivacyDocId?: string | null;

  @Prop({ type: Date, default: null })
  acceptedPrivacyAt?: Date | null;
}

@Schema({ _id: false })
export class UserIntegrations {
  @Prop({ type: String, default: null })
  expoPushToken: string | null;

  // Cached RazorpayX Contact ID.
  @Prop({ type: String, default: null })
  razorpayContactId: string | null;
}

@Schema({ _id: false })
export class AdminProvisioning {
  @Prop({ type: Boolean, default: false })
  createdBySuperAdmin: boolean;

  @Prop({ type: Boolean, default: false })
  profileCompleted: boolean;
}

/* ---------- User ---------- */

@Schema({
  collection: "users",
  timestamps: { createdAt: "createdAt", updatedAt: "updatedAt" },
})
export class User {
  _id: Types.ObjectId;

  // Identity
  @Prop({ type: String, default: null })
  mobileNumber: string | null;

  // Uniqueness is enforced by the partial index below, so only active users block a username.
  @Prop({ type: String })
  username: string | null;

  @Prop({ default: "" })
  name: string;

  @Prop({ type: String, default: null, lowercase: true, trim: true })
  email: string | null;

  @Prop({ enum: UserRole, default: UserRole.USER })
  role: UserRole;

  @Prop({ type: String, enum: UserCategory, default: null })
  category: UserCategory | null;

  @Prop({ default: "en" })
  languagePreference: string;

  // Grouped sections
  @Prop({ type: UserAuth, default: () => ({}) })
  auth: UserAuth;

  @Prop({ type: UserModeration, default: () => ({}) })
  moderation: UserModeration;

  @Prop({ type: UserLocation, default: () => ({}) })
  location: UserLocation;

  @Prop({ type: PersonalDetails, default: () => ({}) })
  personal: PersonalDetails;

  @Prop({ type: FarmingDetails, default: () => ({}) })
  farming: FarmingDetails;

  @Prop({ type: EducationDetails, default: () => ({}) })
  education: EducationDetails;

  @Prop({ type: OrganizationDetails, default: () => ({}) })
  organization: OrganizationDetails;

  @Prop({ type: UserConsent, default: () => ({}) })
  consent: UserConsent;

  @Prop({ type: UserIntegrations, default: () => ({}) })
  integrations: UserIntegrations;

  @Prop({ type: AdminProvisioning, default: () => ({}) })
  adminProvisioning: AdminProvisioning;

  /** @deprecated Legacy JSONB-style profile bag. Use the typed groups above. */
  @Prop({ type: Object, default: null })
  profileData: Record<string, unknown> | null;

  // Flags
  @Prop({ type: Boolean, default: false })
  isAnveshanUser: boolean;

  /** Marks internal test accounts so staff can tell their data apart. */
  @Prop({ type: Boolean, default: false })
  is_tester: boolean;

  // Soft delete stays top-level because the partial unique indexes filter on it.
  @Prop({ type: Boolean, default: false })
  isDeleted: boolean;

  @Prop({ type: Date, default: null })
  deletedAt: Date | null;

  @Prop({ type: String, default: null })
  deletionReason: string | null;

  @Prop({ type: String, enum: ["user", "admin"], default: null })
  deletionRequestedBy: "user" | "admin" | null;

  @Prop({ type: Date, default: null, index: true })
  anonymizedAt: Date | null;

  @Prop({ type: Date, default: null, index: true })
  purgeScheduledAt: Date | null;

  createdAt: Date;
  updatedAt: Date;
}

export const UserSchema = SchemaFactory.createForClass(User);

// Single-field indexes, including nested paths.
UserSchema.index({ role: 1 });
UserSchema.index({ category: 1 });
UserSchema.index({ isAnveshanUser: 1 });
UserSchema.index({ "organization.type": 1 });
UserSchema.index({ "location.state": 1 });
UserSchema.index({ "moderation.verificationStatus": 1 });

// Only one active user per mobile number, username and email.
// Deleted users keep their values without blocking them.
for (const field of ["mobileNumber", "username", "email"] as const) {
  UserSchema.index(
    { [field]: 1 },
    {
      unique: true,
      partialFilterExpression: { isDeleted: false, [field]: { $type: "string" } },
    },
  );
}
