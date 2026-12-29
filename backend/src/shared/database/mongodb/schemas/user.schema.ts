import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";
import {
  VerificationStatus,
  UserCategory,
  UserRole,
  EmailOtpPurpose,
} from "../../../classes/enums";

export type UserDocument = User & Document;

@Schema({
  collection: "users",
  timestamps: { createdAt: "createdAt", updatedAt: "updatedAt" },
})
export class User {
  _id: Types.ObjectId;

  @Prop({
    name: "mobileNumber",
    type: String,
    default: null,
  })
  mobileNumber: string | null;

  // Uniqueness is enforced by the partial index below, so only active users block a username.
  @Prop({
    name: "username",
    type: String,
  })
  username: string | null;

  @Prop({ default: "" })
  name: string;

  @Prop({
    type: String,
    default: null,
    lowercase: true,
    trim: true,
  })
  email: string | null;

  @Prop({ type: String, default: null })
  emailOtpHash: string | null;

  @Prop({ type: Date, default: null })
  emailOtpExpiresAt: Date | null;

  @Prop({
    type: String,
    lowercase: true,
    trim: true,
    default: null,
  })
  emailOtpTarget: string | null;

  @Prop({
    type: String,
    enum: EmailOtpPurpose,
    default: null,
  })
  emailOtpPurpose: EmailOtpPurpose | null;

  @Prop({ type: Date, default: null })
  emailVerifiedAt: Date | null;

  @Prop({ type: Number, default: 0 })
  emailOtpAttempts: number;

  @Prop({ enum: UserRole, index: true, default: UserRole.USER })
  role: UserRole;

  @Prop({ type: String, enum: UserCategory, index: true, default: null })
  category: UserCategory | null;

  @Prop({ name: "organisationType", type: String, index: true, default: null })
  organisationType: string | null;

  @Prop({ default: "", index: true })
  state: string;

  @Prop({ default: "" })
  district: string;

  @Prop({ type: String, default: null })
  block: string | null;

  @Prop({ type: String, default: null })
  village: string | null;

  @Prop({ type: String, default: null })
  kvk: string | null;

  @Prop({ name: "languagePreference", default: "en" })
  languagePreference: string;

  @Prop({ name: "tokenVersion", default: 0 })
  tokenVersion: number;

  @Prop({ name: "otpHash", type: String, default: null })
  otpHash: string | null;

  @Prop({ name: "otpExpiresAt", type: Date, default: null })
  otpExpiresAt: Date | null;

  @Prop({ name: "otpAttempts", type: Number, default: 0 })
  otpAttempts: number;

  @Prop({
    name: "verificationStatus",
    enum: VerificationStatus,
    default: VerificationStatus.PENDING,
    index: true,
  })
  verificationStatus: VerificationStatus;

  @Prop({ name: "suspendedAt", type: Date, default: null })
  suspendedAt: Date | null;

  @Prop({ name: "suspendedUntil", type: Date, default: null })
  suspendedUntil: Date | null;

  @Prop({ name: "suspendedReason", type: String, default: null })
  suspendedReason: string | null;

  @Prop({ name: "bannedAt", type: Date, default: null })
  bannedAt: Date | null;

  @Prop({ name: "bannedReason", type: String, default: null })
  bannedReason: string | null;

  @Prop({ name: "rejectionReason", type: String, default: null })
  rejectionReason: string | null;

  @Prop({ name: "rejectedAt", type: Date, default: null })
  rejectedAt: Date | null;

  @Prop({ name: "profileData", type: Object, default: null })
  profileData: Record<string, unknown> | null;

  @Prop({ type: Number, default: null })
  age: number | null;

  @Prop({ type: String, default: null })
  gender: string | null;

  @Prop({ name: "farmSize", type: String, default: null })
  farmSize: string | null;

  @Prop({ type: String, default: null })
  season: string | null;

  @Prop({ name: "cropType", type: String, default: null })
  cropType: string | null;

  @Prop({ name: "farmerIdNumber", type: String, default: null })
  farmerIdNumber: string | null;

  @Prop({ name: "farmerIdCardUrl", type: String, default: null })
  farmerIdCardUrl: string | null;

  @Prop({ name: "farmerIdCardUploadedAt", type: Date, default: null })
  farmerIdCardUploadedAt: Date | null;

  @Prop({ name: "farmerIdOcrData", type: Object, default: null })
  farmerIdOcrData: Record<string, unknown> | null;

  @Prop({ name: "courseName", type: String, default: null })
  courseName: string | null;

  @Prop({ name: "collegeName", type: String, default: null })
  collegeName: string | null;

  @Prop({ name: "universityName", type: String, default: null })
  universityName: string | null;

  @Prop({ name: "studentIdCardUrl", type: String, default: null })
  studentIdCardUrl: string | null;

  @Prop({ name: "studentIdCardUploadedAt", type: Date, default: null })
  studentIdCardUploadedAt: Date | null;

  @Prop({ name: "studentIdOcrData", type: Object, default: null })
  studentIdOcrData: Record<string, unknown> | null;

  @Prop({ name: "verifiedAt", type: Date, default: null })
  verifiedAt: Date | null;

  @Prop({ name: "verifiedBy", type: String, default: null })
  verifiedBy: string | null;

  @Prop({ name: "organizationName", type: String, default: null })
  organizationName: string | null;

  @Prop({ name: "organizationRole", type: String, default: null })
  organizationRole: string | null;

  @Prop({ name: "numberOfFarmers", type: Number, default: null })
  numberOfFarmers: number | null;

  @Prop({ name: "organizationState", type: [String], default: null })
  organizationState: string[] | null;

  @Prop({ name: "organizationDistrict", type: String, default: null })
  organizationDistrict: string | null;

  @Prop({ name: "organizationBlock", type: String, default: null })
  organizationBlock: string | null;

  @Prop({ name: "organizationVillage", type: String, default: null })
  organizationVillage: string | null;

  @Prop({ name: "consentGiven", default: false })
  consentGiven: boolean;

  @Prop({ name: "consentTimestamp", type: Date, default: null })
  consentTimestamp: Date | null;

  @Prop({ name: "acceptedTermsVersion", type: String, default: null })
  acceptedTermsVersion: string | null;

  @Prop({ name: "acceptedTermsDocId", type: String, default: null })
  acceptedTermsDocId: string | null;

  @Prop({ name: "acceptedTermsAt", type: Date, default: null })
  acceptedTermsAt: Date | null;

  @Prop({ name: "acceptedPrivacyVersion", type: String, default: null })
  acceptedPrivacyVersion: string | null;

  @Prop({ name: "acceptedPrivacyDocId", type: String, default: null })
  acceptedPrivacyDocId: string | null;

  @Prop({ name: "acceptedPrivacyAt", type: Date, default: null })
  acceptedPrivacyAt: Date | null;

  @Prop({ name: "lastLoginAt", type: Date, default: null })
  lastLoginAt: Date | null;

  @Prop({ name: "expoPushToken", type: String, default: null })
  expoPushToken: string | null;

  @Prop({ name: "razorpayContactId", type: String, default: null })
  razorpayContactId: string | null;

  @Prop({ type: [String], default: [] })
  crops: string[];

  @Prop({
    name: "isUserCreatedBySuperAdmin",
    type: Boolean,
    default: false,
  })
  isUserCreatedBySuperAdmin: boolean;

  @Prop({
    name: "profileCreatedByAdminCompleted",
    type: Boolean,
    default: false,
  })
  profileCreatedByAdminCompleted: boolean;

  @Prop({ type: Boolean, default: false, index: true })
  isAnveshanUser: boolean;

  /** Marks internal test accounts so staff can tell their data apart. */
  @Prop({ type: Boolean, default: false })
  is_tester: boolean;

  @Prop({ name: "isDeleted", type: Boolean, default: false })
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

// Only one active user per mobile number. Deleted users keep their number without blocking it.
UserSchema.index(
  { mobileNumber: 1 },
  {
    unique: true,
    partialFilterExpression: {
      isDeleted: false,
      mobileNumber: { $type: 'string' },
    },
  },
);

// Only one active user per username. Deleted users keep their username without blocking it.
UserSchema.index(
  { username: 1 },
  {
    unique: true,
    partialFilterExpression: {
      isDeleted: false,
      username: { $type: 'string' },
    },
  },
);

// Only one active user per email. Deleted users keep their email without blocking it.
UserSchema.index(
  { email: 1 },
  {
    unique: true,
    partialFilterExpression: {
      isDeleted: false,
      email: { $type: 'string' },
    },
  },
);
