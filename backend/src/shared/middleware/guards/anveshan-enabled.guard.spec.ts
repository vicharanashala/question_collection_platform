import { BadRequestException, ExecutionContext, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AnveshanEnabledGuard } from './anveshan-enabled.guard';
import { JwtStrategy } from './jwt.strategy';
import { AnveshanSubmissionsOpenGuard } from '../../../modules/user/guards/anveshan-submissions-open.guard';
import { DisabledAnveshanCandidateRepository } from '../../database/repositories/impl/mongo/DisabledAnveshanCandidate.repository';
import { resolveUserIdScope } from '../../utils/anveshan-mode.util';
import { FaqsService } from '../../../modules/faqs/faqs.service';
import { walletScopeStages } from '../../database/repositories/impl/mongo/MongoWallet.repository';
import { VerificationStatus } from '../../classes/enums';

describe('Anveshan feature toggle — backend enforcement', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  describe('AnveshanEnabledGuard', () => {
    const guard = new AnveshanEnabledGuard();

    it('throws NotFoundException when IS_ENABLED_ANVESHAN is false or unset', () => {
      delete process.env.IS_ENABLED_ANVESHAN;
      expect(() => guard.canActivate()).toThrow(NotFoundException);

      process.env.IS_ENABLED_ANVESHAN = 'false';
      expect(() => guard.canActivate()).toThrow(NotFoundException);
    });

    it('allows access when IS_ENABLED_ANVESHAN is true', () => {
      process.env.IS_ENABLED_ANVESHAN = 'true';
      expect(guard.canActivate()).toBe(true);
    });
  });

  describe('AnveshanSubmissionsOpenGuard', () => {
    const ctx = {
      switchToHttp: () => ({ getRequest: () => ({ user: { id: 'u1' } }) }),
    } as unknown as ExecutionContext;

    it('short-circuits to true when IS_ENABLED_ANVESHAN=false without checking milestones', async () => {
      process.env.IS_ENABLED_ANVESHAN = 'false';
      const userService = { isAnveshanMilestoneCompleted: jest.fn() };
      const guard = new AnveshanSubmissionsOpenGuard(userService as never);

      await expect(guard.canActivate(ctx)).resolves.toBe(true);
      expect(userService.isAnveshanMilestoneCompleted).not.toHaveBeenCalled();
    });
  });

  describe('DisabledAnveshanCandidateRepository', () => {
    const repo = new DisabledAnveshanCandidateRepository();

    it('returns empty results on reads and refuses writes', async () => {
      await expect(repo.findByPhone('9876543210')).resolves.toBeNull();
      await expect(repo.findAll({})).resolves.toEqual([]);
      await expect(repo.count()).resolves.toBe(0);
      await expect(repo.create({})).rejects.toThrow(/disabled/i);
    });
  });

  describe('resolveUserIdScope', () => {
    it('ignores anveshanScope when IS_ENABLED_ANVESHAN=false', async () => {
      process.env.IS_ENABLED_ANVESHAN = 'false';
      const userRepo = { findAll: jest.fn().mockResolvedValue([]) };

      const result = await resolveUserIdScope(userRepo as never, { anveshanScope: 'only' });
      expect(result).toBeUndefined();
      expect(userRepo.findAll).not.toHaveBeenCalled();
    });

    it('applies anveshanScope when IS_ENABLED_ANVESHAN=true', async () => {
      process.env.IS_ENABLED_ANVESHAN = 'true';
      const userRepo = { findAll: jest.fn().mockResolvedValue([{ _id: { toString: () => 'u1' } }]) };

      const result = await resolveUserIdScope(userRepo as never, { anveshanScope: 'only' });
      expect(result).toEqual({ $in: ['u1'] });
    });
  });

  describe('walletScopeStages', () => {
    it('omits owner.isAnveshanUser filter when IS_ENABLED_ANVESHAN=false', () => {
      process.env.IS_ENABLED_ANVESHAN = 'false';
      const stages = walletScopeStages({ anveshanScope: 'only' });
      const ownerMatch = (stages[4] as { $match: Record<string, unknown> }).$match;
      expect(ownerMatch['owner.isAnveshanUser']).toBeUndefined();
    });
  });

  describe('FaqsService', () => {
    it('forces non-Anveshan visibility and blocks creating Anveshan FAQs when disabled', async () => {
      process.env.IS_ENABLED_ANVESHAN = 'false';
      const faqRepo = {
        findVisible: jest.fn().mockResolvedValue([]),
        findAndCount: jest.fn().mockResolvedValue({ data: [], total: 0, page: 1, limit: 20, totalPages: 0 }),
        create: jest.fn(),
      };
      const service = new FaqsService(faqRepo as never);

      await service.findAllVisible({} as never, { isAnveshanUser: true });
      expect(faqRepo.findVisible).toHaveBeenCalledWith(expect.objectContaining({ isAnveshanUser: false }));

      await service.findAllPaginated({ userSort: 'anveshan' } as never);
      expect(faqRepo.findAndCount).toHaveBeenCalledWith(
        expect.objectContaining({ audience: { $ne: 'anveshan' } }),
        expect.anything(),
      );

      await expect(service.create({ audience: 'anveshan' } as never)).rejects.toBeInstanceOf(BadRequestException);
      expect(faqRepo.create).not.toHaveBeenCalled();
    });
  });

  describe('JwtStrategy', () => {
    it('suppresses isAnveshanUser when IS_ENABLED_ANVESHAN=false', async () => {
      process.env.IS_ENABLED_ANVESHAN = 'false';
      const configService = { get: () => 'test-secret' } as unknown as ConfigService;
      const userRepo = {
        findById: jest.fn().mockResolvedValue({
          _id: { toString: () => '507f1f77bcf86cd799439011' },
          isDeleted: false,
          tokenVersion: 1,
          verificationStatus: VerificationStatus.VERIFIED,
          name: 'Asha',
          isAnveshanUser: true,
        }),
      };
      const sessionService = { validateAccess: jest.fn().mockResolvedValue(undefined) };

      const strategy = new JwtStrategy(configService, userRepo as never, sessionService as never);
      const validated = await strategy.validate({
        sub: '507f1f77bcf86cd799439011',
        mobileNumber: '9876543210',
        role: 'user',
        tokenVersion: 1,
        sid: 'sid-1',
        type: 'access',
      });

      expect(validated.isAnveshanUser).toBe(false);
    });
  });
});
