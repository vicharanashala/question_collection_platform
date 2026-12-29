import {
  IsNotEmpty,
  IsString,
  IsEnum,
  IsBoolean,
  IsOptional,
  IsEmail,
  MinLength,
  MaxLength,
  IsNumber,
  IsInt,
  Min,
  Matches,
  IsArray,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { UserCategory } from '../../../shared/classes/enums';

/**
 * Normalise `organizationState` so it always becomes a string[] before
 * validation, regardless of whether the client sends:
 *   - an array  (web wizard — multi-select): ["Assam", "Bihar"]
 *   - a string  (mobile app — single select): "Uttar Pradesh"
 *   - null/undefined
 */
const ToStateArray = () =>
  Transform(({ value }) => {
    if (value === null || value === undefined) return null;
    if (Array.isArray(value)) {
      return value.filter((v) => typeof v === 'string' && v.trim().length > 0);
    }
    if (typeof value === 'string') {
      const trimmed = value.trim();
      return trimmed.length > 0 ? [trimmed] : [];
    }
    return value;
  });

export const SUPPORTED_STATES = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh',
  'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand',
  'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur',
  'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab',
  'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura',
  'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
  'Delhi', 'Jammu & Kashmir', 'Ladakh', 'Puducherry',
] as const;

export type SupportedState = typeof SUPPORTED_STATES[number];

export const SUPPORTED_LANGUAGES = [
  'as', 'bn', 'brx', 'doi', 'en', 'gu', 'hi', 'kn', 'ks', 'leo',
  'mai', 'ml', 'mr', 'mni', 'ne', 'or', 'pa', 'raj', 'sa', 'sat',
  'ta', 'te', 'ur',
] as const;

export type SupportedLanguage = typeof SUPPORTED_LANGUAGES[number];

export class RegisterDto {
  @IsNotEmpty()
  @IsString()
  @MinLength(2)
  @MaxLength(255)
  name!: string;

  @IsNotEmpty({ message: 'Username is required' })
  @IsString()
  @MinLength(3, { message: 'Username must be at least 3 characters' })
  @MaxLength(30, { message: 'Username must be at most 30 characters' })
  @Matches(/^[a-zA-Z0-9_]+$/, { message: 'Username can only contain letters, numbers, and underscores' })
  username!: string;

  @IsNotEmpty()
  @IsString()
  @MinLength(10)
  @MaxLength(15)
  mobileNumber!: string;

  /** Verified email address (verified via /auth/register/verify-email-otp before submit). */
  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  email?: string;

  @IsNotEmpty()
  @IsString()
  state?: string;

  @IsNotEmpty()
  @IsString()
  district?: string;

  /** Only required for farmer category. */
  @IsOptional()
  @IsString()
  block?: string;

  /** Only required for farmer category. */
  @IsOptional()
  @IsString()
  village?: string;

  /** Only required for farmer category. */
  @IsOptional()
  @IsString()
  kvk?: string;

  /** Age — applicable to all categories. */
  @IsOptional()
  @IsInt()
  @Min(18)
  age?: number;

  /** Gender — applicable to all categories. */
  @IsOptional()
  @IsString()
  @MaxLength(50)
  gender?: string;

  @IsNotEmpty()
  @IsEnum(UserCategory)
  category?: UserCategory;

  // ── Farmer-specific ─────────────────────────────────────────────────────────

  /** Farm size in acres — farmer only. */
  @IsOptional()
  @IsString()
  farmSize?: string;

  /** Primary crop — farmer only. */
  @IsOptional()
  @IsString()
  cropType?: string;

  /** Farmer ID number (e.g. 11-digit AgriStack / Kisan Farmer ID) — required for farmer registration. */
  @IsOptional()
  @IsString()
  @MaxLength(50)
  farmerIdNumber?: string;

  /** Uploaded Farmer ID card storage URI (`gs://...`) — required for farmer registration. */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  farmerIdCardUrl?: string;

  // ── Student-specific ────────────────────────────────────────────────────────

  /** Course name — student only. */
  @IsOptional()
  @IsString()
  @MaxLength(255)
  courseName?: string;

  /** College name — student only. */
  @IsOptional()
  @IsString()
  @MaxLength(255)
  collegeName?: string;

  /** University name — student only. */
  @IsOptional()
  @IsString()
  @MaxLength(255)
  universityName?: string;

  /** Uploaded Student ID card storage URI (`gs://...`) — required for student registration. */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  studentIdCardUrl?: string;

  // ── FPO / NGO / Volunteer ───────────────────────────────────────────────────

  /** Organisation type — fpo / ngo / volunteer. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  organisationType?: string;

  /** Organisation name — fpo / ngo / volunteer. */
  @IsOptional()
  @IsString()
  @MaxLength(255)
  organizationName?: string;

  /** Role within the organisation — fpo / ngo / volunteer. */
  @IsOptional()
  @IsString()
  @MaxLength(255)
  organizationRole?: string;

  /** Number of farmers under this FPO/NGO — fpo / ngo only. */
  @IsOptional()
  @IsInt()
  @Min(1)
  numberOfFarmers?: number;

  /**
   * Organisation state(s) — fpo / ngo / volunteer.
   * An organisation can have offices in multiple Indian states, so this
   * is an array. Accepts either a string[] (web multi-select) or a single
   * string (mobile single-select) — both are normalised to string[].
   */
  @IsOptional()
  @ToStateArray()
  @IsArray()
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  organizationState?: string[];

  /** Organisation district — fpo / ngo / volunteer. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  organizationDistrict?: string;

  /** Organisation block — fpo / ngo / volunteer. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  organizationBlock?: string;

  /** Organisation village — fpo / ngo / volunteer. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  organizationVillage?: string;

  // ── Volunteer ───────────────────────────────────────────────────────────────

  /** Season — volunteer (gardening season) only. */
  @IsOptional()
  @IsString()
  season?: string;

  /** Primary crop — volunteer only. */
  @IsOptional()
  @IsString()
  volunteerCropType?: string;

  @IsNotEmpty()
  @IsString()
  languagePreference?: string;

  /** Must be explicitly `true` — validated again in the auth service. */
  @IsBoolean()
  consentGiven?: boolean;
}