import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
  OneToMany,
  OneToOne,
} from 'typeorm';
export { VerificationStatus, UserCategory, UserRole } from '../../classes/enums';
import { VerificationStatus, UserCategory, UserRole } from '../../classes/enums';
import { Wallet } from './wallet.entity';
import { Question } from './question.entity';
import { WithdrawalRequest } from './withdrawal-request.entity';
import { Notification } from './notification.entity';
import { Report } from './report.entity';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'mobile_number', type: 'varchar', length: 15, unique: true })
  @Index('idx_users_mobile')
  mobileNumber: string;

  @Column({ name: 'username', type: 'varchar', length: 50, unique: true, nullable: true })
  @Index('idx_users_username')
  username: string | null;

  @Column({ type: 'varchar', length: 255 })
  name: string;

  @Column({ type: 'varchar', length: 20 })
  @Index('idx_users_role')
  role: UserRole;

  @Column({ type: 'varchar', length: 20, nullable: true })
  @Index('idx_users_category')
  category: UserCategory | null;

  @Column({ name: 'organisation_type', type: 'varchar', length: 200, nullable: true })
  @Index('idx_users_organisation_type')
  organisationType: string | null;

  @Column({ type: 'varchar', length: 100 })
  @Index('idx_users_state')
  state: string;

  @Column({ type: 'varchar', length: 100 })
  district: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  block: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  village: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  kvk: string | null;

  @Column({ name: 'language_preference', type: 'varchar', length: 50 })
  languagePreference: string;

  @Column({ name: 'token_version', type: 'int', default: 0 })
  tokenVersion: number;

  @Column({ name: 'otp_hash', type: 'varchar', length: 255, nullable: true })
  otpHash: string | null;

  @Column({ name: 'otp_expires_at', type: 'timestamp', nullable: true })
  otpExpiresAt: Date | null;

  @Column({
    name: 'verification_status',
    type: 'varchar',
    length: 30,
    default: VerificationStatus.PENDING,
  })
  @Index('idx_users_verification_status')
  verificationStatus: VerificationStatus;

  @Column({ name: 'suspended_at', type: 'timestamp', nullable: true })
  suspendedAt: Date | null;

  @Column({ name: 'suspended_until', type: 'timestamp', nullable: true })
  suspendedUntil: Date | null;

  @Column({ name: 'suspended_reason', type: 'varchar', length: 500, nullable: true })
  suspendedReason: string | null;

  @Column({ name: 'banned_at', type: 'timestamp', nullable: true })
  bannedAt: Date | null;

  @Column({ name: 'banned_reason', type: 'varchar', length: 500, nullable: true })
  bannedReason: string | null;

  @Column({ name: 'rejection_reason', type: 'varchar', length: 500, nullable: true })
  rejectionReason: string | null;

  @Column({ name: 'rejected_at', type: 'timestamp', nullable: true })
  rejectedAt: Date | null;

  @Column({ name: 'profile_data', type: 'jsonb', nullable: true })
  profileData: Record<string, unknown> | null;

  /** Age — applicable to all categories */
  @Column({ type: 'integer', nullable: true })
  age: number | null;

  /** Gender — applicable to all categories */
  @Column({ type: 'varchar', length: 50, nullable: true })
  gender: string | null;

  /** Farm size in acres — farmer only */
  @Column({ name: 'farm_size', type: 'varchar', length: 100, nullable: true })
  farmSize: string | null;

  /** Farming season — farmer / volunteer */
  @Column({ type: 'varchar', length: 50, nullable: true })
  season: string | null;

  /** Primary crop — farmer / volunteer */
  @Column({ name: 'crop_type', type: 'varchar', length: 200, nullable: true })
  cropType: string | null;

  farmerIdNumber?: string | null;
  farmerIdCardUrl?: string | null;
  farmerIdCardUploadedAt?: Date | null;
  farmerIdOcrData?: Record<string, unknown> | null;

  /** Student's course name */
  @Column({ name: 'course_name', type: 'varchar', length: 255, nullable: true })
  courseName: string | null;

  /** Student's college name */
  @Column({ name: 'college_name', type: 'varchar', length: 255, nullable: true })
  collegeName: string | null;

  /** Student's university name */
  @Column({ name: 'university_name', type: 'varchar', length: 255, nullable: true })
  universityName: string | null;

  studentIdCardUrl?: string | null;
  studentIdCardUploadedAt?: Date | null;
  studentIdOcrData?: Record<string, unknown> | null;
  verifiedAt?: Date | null;
  verifiedBy?: string | null;

  /** Organisation name — fpo / ngo / volunteer */
  @Column({ name: 'organization_name', type: 'varchar', length: 255, nullable: true })
  organizationName: string | null;

  /** Role within the organisation — fpo / ngo / volunteer */
  @Column({ name: 'organization_role', type: 'varchar', length: 255, nullable: true })
  organizationRole: string | null;

  /** Number of farmers under this FPO/NGO — fpo / ngo only */
  @Column({ name: 'number_of_farmers', type: 'integer', nullable: true })
  numberOfFarmers: number | null;

  /**
   * Organisation state(s) — fpo / ngo / volunteer.
   * An organisation can operate in multiple Indian states, so this is stored
   * as a text[] column (PostgreSQL native array).
   */
  @Column({ name: 'organization_state', type: 'text', array: true, nullable: true })
  organizationState: string[] | null;

  /** Organisation district — fpo / ngo / volunteer */
  @Column({ name: 'organization_district', type: 'varchar', length: 100, nullable: true })
  organizationDistrict: string | null;

  /** Organisation block — fpo / ngo / volunteer */
  @Column({ name: 'organization_block', type: 'varchar', length: 100, nullable: true })
  organizationBlock: string | null;

  /** Organisation village — fpo / ngo / volunteer */
  @Column({ name: 'organization_village', type: 'varchar', length: 100, nullable: true })
  organizationVillage: string | null;

  @Column({ name: 'consent_given', type: 'boolean', default: false })
  consentGiven: boolean;

  @Column({ name: 'consent_timestamp', type: 'timestamp', nullable: true })
  consentTimestamp: Date | null;

  acceptedTermsVersion?: string | null;
  acceptedTermsDocId?: string | null;
  acceptedTermsAt?: Date | null;
  acceptedPrivacyVersion?: string | null;
  acceptedPrivacyDocId?: string | null;
  acceptedPrivacyAt?: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  @Column({ name: 'last_login_at', type: 'timestamp', nullable: true })
  lastLoginAt: Date | null;

  @Column({ name: 'expo_push_token', type: 'varchar', length: 255, nullable: true })
  expoPushToken: string | null;

  /** RazorpayX Contact ID — created once per user, reused for all fund accounts and payouts */
  @Column({ name: 'razorpay_contact_id', type: 'varchar', length: 100, nullable: true })
  razorpayContactId: string | null;

  /** Crop names selected by the user (no season) */
  @Column({ name: 'crops', type: 'text', array: true, default: '{}' })
  crops: string[];

  @OneToOne(() => Wallet, (wallet) => wallet.user)
  wallet: Wallet;

  @OneToMany(() => Question, (question) => question.user)
  questions: Question[];

  @OneToMany(() => WithdrawalRequest, (wr) => wr.user)
  withdrawalRequests: WithdrawalRequest[];

  @OneToMany(() => Notification, (n) => n.user)
  notifications: Notification[];

  @OneToMany(() => Report, (r) => r.user)
  reports: Report[];

  @Column({name: "is_created_by_super_admin", type: 'boolean', default: false})
  isUserCreatedBySuperAdmin: boolean

  @Column({name:"is_admin_created_profile_completed", type: "boolean", default: false })
  profileCreatedByAdminCompleted: boolean

  @Column({name: "anveshan_user", type: "boolean", default: false})
  isAnveshanUser: boolean

  @Column({ name: "is_tester", type: "boolean", default: false })
  is_tester?: boolean
}