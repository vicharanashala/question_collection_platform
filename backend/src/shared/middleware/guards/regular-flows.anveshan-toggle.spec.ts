import { INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AddressInfo } from 'net';
import { AuthController } from '../../../modules/auth/auth.controller';
import { AuthService } from '../../../modules/auth/auth.service';
import { QuestionController } from '../../../modules/question/question.controller';
import { QuestionService } from '../../../modules/question/question.service';
import { AnveshanMilestoneService } from '../../../modules/question/anveshan-milestone.service';
import { UserService } from '../../../modules/user/user.service';
import { FaqsController } from '../../../modules/faqs/faqs.controller';
import { FaqsService } from '../../../modules/faqs/faqs.service';
import { AuditService } from '../../../modules/audit-logs/audit.service';
import { RedisService } from '../../database/cache/redis.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { RolesGuard } from './roles.guard';
import { RegistrationAuthGuard } from './registration-auth.guard';

// The regular user journey (OTP login, question preview and submit, review, FAQ) must reach the
// services with either value of IS_ENABLED_ANVESHAN. Services are mocked: this covers routing and guards.
describe('Regular user flows with the Anveshan toggle (HTTP)', () => {
  const originalEnv = { ...process.env };
  let app: INestApplication;
  let baseUrl: string;
  let currentUser: Record<string, unknown>;

  const regularUser = { id: '507f1f77bcf86cd799439011', mobileNumber: '9876543210', role: 'user', isAnveshanUser: false };
  const curator = { id: '507f1f77bcf86cd799439012', mobileNumber: '9876543211', role: 'super_admin', name: 'Curator' };

  const authService = {
    requestOtp: jest.fn().mockResolvedValue({ message: 'OTP sent successfully' }),
    verifyOtp: jest.fn().mockResolvedValue({ tokens: { accessToken: 'a', refreshToken: 'r' }, user: regularUser }),
  };
  const questionService = {
    preview: jest.fn().mockResolvedValue({ isDuplicate: false }),
    submit: jest.fn().mockResolvedValue({ id: 'q1', status: 'pending' }),
    approve: jest.fn().mockResolvedValue({ _id: { toString: () => 'q1' }, userId: regularUser.id, status: 'approved' }),
  };
  const userService = { isAnveshanMilestoneCompleted: jest.fn().mockResolvedValue(false) };
  const faqsService = { findAllVisible: jest.fn().mockResolvedValue([]) };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [AuthController, QuestionController, FaqsController],
      providers: [
        { provide: AuthService, useValue: authService },
        { provide: QuestionService, useValue: questionService },
        { provide: UserService, useValue: userService },
        { provide: AnveshanMilestoneService, useValue: {} },
        { provide: FaqsService, useValue: faqsService },
        { provide: AuditService, useValue: { createAuditLog: jest.fn() } },
        { provide: RedisService, useValue: { isEnabled: () => false } },
        { provide: Logger, useValue: { log: jest.fn(), error: jest.fn(), warn: jest.fn() } },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (ctx: { switchToHttp: () => { getRequest: () => Record<string, unknown> } }) => {
          ctx.switchToHttp().getRequest().user = currentUser;
          return true;
        },
      })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(RegistrationAuthGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = moduleRef.createNestApplication();
    await app.init();
    await app.listen(0, '127.0.0.1');
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await app?.close();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    jest.clearAllMocks();
  });

  const post = (path: string, body: unknown = {}) =>
    fetch(`${baseUrl}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  it.each(['false', 'true'])('serves OTP login, preview, submit, review and FAQ when IS_ENABLED_ANVESHAN=%s', async (flag) => {
    process.env.IS_ENABLED_ANVESHAN = flag;
    currentUser = regularUser;

    expect((await post('/auth/request-otp', { mobileNumber: '9876543210' })).status).toBe(200);
    expect((await post('/auth/verify-otp', { mobileNumber: '9876543210', otp: '123456' })).status).toBe(200);
    expect((await post('/questions/preview', { questionText: 'Why are my paddy leaves yellow?' })).status).toBe(200);
    expect((await post('/questions', { questionText: 'Why are my paddy leaves yellow?' })).status).toBe(201);
    expect((await fetch(`${baseUrl}/faqs/me`)).status).toBe(200);

    currentUser = curator;
    expect((await post('/questions/q1/approve', { reason: 'Clear question' })).status).toBe(200);

    expect(authService.requestOtp).toHaveBeenCalled();
    expect(authService.verifyOtp).toHaveBeenCalled();
    expect(questionService.preview).toHaveBeenCalled();
    expect(questionService.submit).toHaveBeenCalled();
    expect(questionService.approve).toHaveBeenCalledWith('q1', curator.id, 'Clear question');
  });

  it('lets a flagged account whose Anveshan milestone is complete keep submitting when IS_ENABLED_ANVESHAN=false', async () => {
    process.env.IS_ENABLED_ANVESHAN = 'false';
    currentUser = { ...regularUser, isAnveshanUser: true };
    userService.isAnveshanMilestoneCompleted.mockResolvedValue(true);

    expect((await post('/questions', { questionText: 'Why are my paddy leaves yellow?' })).status).toBe(201);
    expect(userService.isAnveshanMilestoneCompleted).not.toHaveBeenCalled();
  });

  it('closes submissions for an Anveshan user whose milestone is complete when IS_ENABLED_ANVESHAN=true', async () => {
    process.env.IS_ENABLED_ANVESHAN = 'true';
    currentUser = { ...regularUser, isAnveshanUser: true };
    userService.isAnveshanMilestoneCompleted.mockResolvedValue(true);

    expect((await post('/questions', { questionText: 'Why are my paddy leaves yellow?' })).status).toBe(403);
    expect(questionService.submit).not.toHaveBeenCalled();
  });
});
