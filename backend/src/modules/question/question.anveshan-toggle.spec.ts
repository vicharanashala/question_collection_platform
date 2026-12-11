import { BadRequestException } from '@nestjs/common';
import { QuestionService } from './question.service';
import { VerificationStatus } from '../../shared/classes/enums';

// Each flow is stopped by the first dependency past the branch under test, so these tests
// show which path the service takes without running the whole submission.
const STOP = new Error('stop after the branch under test');

describe('QuestionService with the Anveshan toggle', () => {
  const originalEnv = { ...process.env };
  const USER_ID = '507f1f77bcf86cd799439011';
  const DAILY_LIMIT = 3;

  const questionRepo = { count: jest.fn(), findAndCount: jest.fn() };
  const adminService = { getConfigValue: jest.fn() };
  const userService = { getProfile: jest.fn() };
  const gemmaService = { inferCropAndDomains: jest.fn() };
  const gdbService = { classifyQuery: jest.fn(), checkDuplicate: jest.fn(), translateToEnglish: jest.fn() };
  const duplicateDetectionService = { checkDuplicate: jest.fn() };
  let service: QuestionService;

  const profile = (isAnveshanUser: boolean) => ({
    _id: USER_ID,
    state: 'Kerala',
    district: 'Thrissur',
    verificationStatus: VerificationStatus.VERIFIED,
    languagePreference: 'en',
    isAnveshanUser,
  });

  // Crop and domains are supplied so no Gemma call is needed before the duplicate checks.
  const submitDto = (withLocation = false) =>
    ({
      questionText: 'Why are my paddy leaves turning yellow?',
      cropType: 'Paddy',
      domains: ['Crop Protection'],
      ...(withLocation ? { submissionLocation: { latitude: 10.5, longitude: 76.2 } } : {}),
    }) as never;

  beforeEach(() => {
    jest.resetAllMocks();
    adminService.getConfigValue.mockImplementation(async (key: string) => (key === 'daily_question_limit' ? DAILY_LIMIT : 0));
    questionRepo.count.mockResolvedValue(0);
    gdbService.translateToEnglish.mockImplementation(async (text: string) => text);
    gemmaService.inferCropAndDomains.mockResolvedValue({ crop: 'Paddy', domains: ['Crop Protection'] });
    service = new QuestionService(
      questionRepo as never,
      {} as never,
      {} as never,
      {} as never,
      adminService as never,
      userService as never,
      {} as never,
      gemmaService as never,
      gdbService as never,
      {} as never,
      duplicateDetectionService as never,
      {} as never,
      {} as never,
    );
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  describe('submit() with IS_ENABLED_ANVESHAN=false', () => {
    beforeEach(() => {
      process.env.IS_ENABLED_ANVESHAN = 'false';
      userService.getProfile.mockResolvedValue(profile(true));
    });

    it('enforces the daily limit even for an account flagged as Anveshan', async () => {
      questionRepo.count.mockResolvedValue(DAILY_LIMIT);

      await expect(service.submit(USER_ID, submitDto())).rejects.toThrow(`Daily limit of ${DAILY_LIMIT} questions reached`);
      expect(adminService.getConfigValue).toHaveBeenCalledWith('daily_question_limit');
      expect(gdbService.classifyQuery).not.toHaveBeenCalled();
    });

    it('does not require a submission location and runs the regular duplicate checks', async () => {
      questionRepo.findAndCount.mockRejectedValue(STOP);

      await expect(service.submit(USER_ID, submitDto())).rejects.toBe(STOP);
      expect(duplicateDetectionService.checkDuplicate).toHaveBeenCalled();
      expect(questionRepo.findAndCount).toHaveBeenCalledWith(
        expect.objectContaining({ userId: { $ne: USER_ID } }),
        expect.anything(),
      );
      expect(gdbService.classifyQuery).not.toHaveBeenCalled();
    });
  });

  describe('submit() with IS_ENABLED_ANVESHAN=true', () => {
    beforeEach(() => {
      process.env.IS_ENABLED_ANVESHAN = 'true';
    });

    it('requires a submission location from Anveshan users', async () => {
      userService.getProfile.mockResolvedValue(profile(true));

      await expect(service.submit(USER_ID, submitDto())).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.submit(USER_ID, submitDto())).rejects.toThrow(/Location is required for Anveshan users/);
    });

    it('skips the daily limit and duplicate checks for Anveshan users and only classifies the query', async () => {
      userService.getProfile.mockResolvedValue(profile(true));
      questionRepo.count.mockResolvedValue(DAILY_LIMIT);
      gdbService.classifyQuery.mockRejectedValue(STOP);

      await expect(service.submit(USER_ID, submitDto(true))).rejects.toBe(STOP);
      expect(adminService.getConfigValue).not.toHaveBeenCalledWith('daily_question_limit');
      expect(duplicateDetectionService.checkDuplicate).not.toHaveBeenCalled();
      expect(questionRepo.findAndCount).not.toHaveBeenCalled();
    });

    it('still enforces the daily limit for regular users', async () => {
      userService.getProfile.mockResolvedValue(profile(false));
      questionRepo.count.mockResolvedValue(DAILY_LIMIT);

      await expect(service.submit(USER_ID, submitDto())).rejects.toThrow(`Daily limit of ${DAILY_LIMIT} questions reached`);
    });
  });

  describe('preview()', () => {
    it('runs the exact and semantic duplicate checks for a flagged account when IS_ENABLED_ANVESHAN=false', async () => {
      process.env.IS_ENABLED_ANVESHAN = 'false';
      userService.getProfile.mockResolvedValue(profile(true));
      questionRepo.findAndCount.mockResolvedValue({ data: [], total: 0 });
      gdbService.checkDuplicate.mockRejectedValue(STOP);

      await expect(service.preview(USER_ID, { questionText: 'Why are my paddy leaves turning yellow?' } as never)).rejects.toBe(STOP);
      expect(questionRepo.findAndCount).toHaveBeenCalled();
      expect(gdbService.classifyQuery).not.toHaveBeenCalled();
    });

    it('only classifies the query for Anveshan users when IS_ENABLED_ANVESHAN=true', async () => {
      process.env.IS_ENABLED_ANVESHAN = 'true';
      userService.getProfile.mockResolvedValue(profile(true));
      gdbService.classifyQuery.mockRejectedValue(STOP);

      await expect(service.preview(USER_ID, { questionText: 'Why are my paddy leaves turning yellow?' } as never)).rejects.toBe(STOP);
      expect(questionRepo.findAndCount).not.toHaveBeenCalled();
      expect(gdbService.checkDuplicate).not.toHaveBeenCalled();
    });
  });
});
