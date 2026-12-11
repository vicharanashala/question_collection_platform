import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcryptjs';
import { Types } from 'mongoose';
import { AuthService } from './auth.service';
import { SmsService } from './sms.service';
import { EmailService } from './email.service';
import { RedisService } from '../../shared/database/cache/redis.service';
import { RateLimitCounterService } from '../../shared/database/cache/rate-limit-counter.service';
import { AdminService } from '../admin/admin.service';
import { AnveshanProgressService } from '../admin/anveshan-progress.service';
import { SessionService } from '../session/session.service';
import { REPOSITORY_TOKENS } from '../../shared/database/repositories';
import { EmailOtpPurpose, UserCategory, UserRole, VerificationStatus } from '../../shared/classes/enums';
import { User } from '@/shared/database/mongodb/schemas/user.schema';

// completeLogin is private; the email login fallback is the shortest public path into it.
describe('AuthService login with the Anveshan toggle', () => {
  const originalEnv = { ...process.env };
  const otp = '123456';
  const email = 'farmer@example.com';
  const mobile = '9876543210';

  let service: AuthService;
  let userRepo: { findOne: jest.Mock; update: jest.Mock; increment: jest.Mock };
  let anveshanRepo: { findByPhone: jest.Mock };
  let progressService: { getProgressForUsers: jest.Mock };

  // A registered user, already flagged as Anveshan, with a pending email login OTP.
  const makeFlaggedAnveshanUser = (): User =>
    ({
      _id: new Types.ObjectId(),
      mobileNumber: mobile,
      name: 'Asha',
      role: UserRole.USER,
      category: UserCategory.ANVESHAN_USER,
      verificationStatus: VerificationStatus.VERIFIED,
      isAnveshanUser: true,
      isDeleted: false,
      email,
      emailVerifiedAt: new Date(),
      emailOtpHash: bcrypt.hashSync(otp, 4),
      emailOtpExpiresAt: new Date(Date.now() + 5 * 60 * 1000),
      emailOtpTarget: email,
      emailOtpPurpose: EmailOtpPurpose.EMAIL_LOGIN,
      emailOtpAttempts: 0,
    }) as User;

  // The repository returns the user, then the raised attempt count.
  const givenLogin = (user: User) => {
    userRepo.findOne.mockResolvedValueOnce(user).mockResolvedValueOnce({ ...user, emailOtpAttempts: 1 });
  };

  const eligibleCandidate = { full_name: 'Asha', state: 'Kerala', district: 'Thrissur', current_phase: 'module' };

  beforeEach(async () => {
    userRepo = { findOne: jest.fn(), update: jest.fn(), increment: jest.fn() };
    anveshanRepo = { findByPhone: jest.fn().mockResolvedValue(eligibleCandidate) };
    progressService = { getProgressForUsers: jest.fn().mockResolvedValue(new Map()) };

    const moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: REPOSITORY_TOKENS.User, useValue: userRepo },
        { provide: REPOSITORY_TOKENS.Wallet, useValue: { count: jest.fn().mockResolvedValue(1) } },
        { provide: REPOSITORY_TOKENS.AuditLog, useValue: { create: jest.fn(), save: jest.fn() } },
        { provide: REPOSITORY_TOKENS.Candidate, useValue: anveshanRepo },
        { provide: JwtService, useValue: { sign: jest.fn().mockReturnValue('signed-token') } },
        { provide: ConfigService, useValue: { get: jest.fn().mockReturnValue(false) } },
        { provide: SmsService, useValue: { sendOtp: jest.fn() } },
        { provide: RedisService, useValue: { get: jest.fn(), incr: jest.fn(), expire: jest.fn() } },
        {
          provide: RateLimitCounterService,
          useValue: { peek: jest.fn().mockResolvedValue(null), hit: jest.fn(), reset: jest.fn() },
        },
        { provide: AdminService, useValue: { getConfigValue: jest.fn() } },
        { provide: AnveshanProgressService, useValue: progressService },
        { provide: SessionService, useValue: { create: jest.fn() } },
        { provide: EmailService, useValue: { sendSyncEmailToUser: jest.fn() } },
      ],
    }).compile();
    service = moduleRef.get(AuthService);
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('treats a previously flagged Anveshan account as a regular user when IS_ENABLED_ANVESHAN=false', async () => {
    process.env.IS_ENABLED_ANVESHAN = 'false';
    givenLogin(makeFlaggedAnveshanUser());

    const result = await service.verifyEmailLoginFallback(mobile, otp);

    expect(anveshanRepo.findByPhone).not.toHaveBeenCalled();
    expect(progressService.getProgressForUsers).not.toHaveBeenCalled();
    expect(userRepo.update).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ isAnveshanUser: true }));
    expect(result.anveshanPhaseInfo).toBeUndefined();
    expect(result).toHaveProperty('user.isAnveshanUser', false);
    expect(result).toHaveProperty('tokens.accessToken', 'signed-token');
  });

  it('links the account to its Anveshan candidate and returns phase info when IS_ENABLED_ANVESHAN=true', async () => {
    process.env.IS_ENABLED_ANVESHAN = 'true';
    givenLogin(makeFlaggedAnveshanUser());

    const result = await service.verifyEmailLoginFallback(mobile, otp);

    expect(anveshanRepo.findByPhone).toHaveBeenCalledWith(mobile);
    expect(userRepo.update).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ isAnveshanUser: true, verificationStatus: VerificationStatus.VERIFIED }),
    );
    expect(result.anveshanPhaseInfo).toMatchObject({ isAnveshanUser: true, eligible: true, currentPhase: 'module' });
    expect(result).toHaveProperty('user.isAnveshanUser', true);
  });
});
