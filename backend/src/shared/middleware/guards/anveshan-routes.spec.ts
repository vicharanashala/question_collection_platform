import { INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AddressInfo } from 'net';
import { UserController } from '../../../modules/user/user.controller';
import { UserService } from '../../../modules/user/user.service';
import { QuestionController } from '../../../modules/question/question.controller';
import { QuestionService } from '../../../modules/question/question.service';
import { AnveshanMilestoneService } from '../../../modules/question/anveshan-milestone.service';
import { AnveshanUserDetailController } from '../../../modules/admin/anveshan-user-detail.controller';
import { AnveshanUserDetailService } from '../../../modules/admin/anveshan-user-detail.service';
import { FeedbacksController } from '../../../modules/feedbacks/feedbacks.controller';
import { FeedbacksService } from '../../../modules/feedbacks/feedbacks.service';
import { AgriEntitiesController } from '../../../modules/agri-entities/agri-entities.controller';
import { AgriEntitiesService } from '../../../modules/agri-entities/agri-entities.service';
import { StorageController } from '../../../modules/storage/storage.controller';
import { StorageService } from '../../../modules/storage/storage.service';
import { AdminService } from '../../../modules/admin/admin.service';
import { FaqsController } from '../../../modules/faqs/faqs.controller';
import { FaqsService } from '../../../modules/faqs/faqs.service';
import { HealthController } from '../../../modules/health/health.controller';
import { RedisService } from '../../database/cache/redis.service';
import { AuditService } from '../../../modules/audit-logs/audit.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { RolesGuard } from './roles.guard';

describe('Anveshan route enforcement (HTTP)', () => {
  const originalEnv = { ...process.env };
  let app: INestApplication;
  let baseUrl: string;

  const userService = {
    getAnveshanProgress: jest.fn().mockResolvedValue({ completed: false }),
    refreshFromAnveshan: jest.fn().mockResolvedValue({ user: { name: 'A', state: 'S', district: 'D' }, updatedFields: [] }),
    isAnveshanMilestoneCompleted: jest.fn().mockResolvedValue(false),
    getProfile: jest.fn().mockResolvedValue({ isAnveshanUser: true }),
  };
  const questionService = {
    getDailyCount: jest.fn().mockResolvedValue(1),
    getLimits: jest.fn().mockResolvedValue({ dailyLimit: 20 }),
    getApprovedCount: jest.fn().mockResolvedValue(0),
  };
  const milestoneService = {
    getMilestone: jest.fn().mockResolvedValue({ completed: false }),
    getAnswerScore: jest.fn().mockResolvedValue({ status: 'completed' }),
    listAnswerableQuestions: jest.fn().mockResolvedValue({ items: [] }),
    getAnswerForQuestion: jest.fn().mockResolvedValue(null),
    submitAnswer: jest.fn().mockResolvedValue({ question: { id: 'q1' } }),
  };
  const detailService = { getDetail: jest.fn().mockResolvedValue({ user: { id: 'u1' } }) };
  const feedbacksService = {
    listAnveshanFeedback: jest.fn().mockResolvedValue({ items: [], total: 0 }),
    submitAnveshanFeedback: jest.fn().mockResolvedValue({ id: 'f1' }),
  };
  const agriEntitiesService = {
    listMine: jest.fn().mockResolvedValue({ items: [], total: 0 }),
    getSubmittedCountsByType: jest.fn().mockResolvedValue({}),
    listAll: jest.fn().mockResolvedValue({ items: [], total: 0 }),
    searchUsers: jest.fn().mockResolvedValue([]),
    exportAnveshanEntities: jest.fn().mockResolvedValue(Buffer.from('xlsx')),
    submit: jest.fn().mockResolvedValue({ id: 'e1' }),
  };
  const faqsService = {
    findAllVisible: jest.fn().mockResolvedValue([]),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [
        UserController,
        QuestionController,
        AnveshanUserDetailController,
        FeedbacksController,
        AgriEntitiesController,
        StorageController,
        FaqsController,
        HealthController,
      ],
      providers: [
        { provide: UserService, useValue: userService },
        { provide: QuestionService, useValue: questionService },
        { provide: AnveshanMilestoneService, useValue: milestoneService },
        { provide: AnveshanUserDetailService, useValue: detailService },
        { provide: FeedbacksService, useValue: feedbacksService },
        { provide: AgriEntitiesService, useValue: agriEntitiesService },
        { provide: StorageService, useValue: {} },
        { provide: AdminService, useValue: {} },
        { provide: FaqsService, useValue: faqsService },
        { provide: RedisService, useValue: { isEnabled: () => false } },
        { provide: AuditService, useValue: {} },
        { provide: Logger, useValue: { log: jest.fn(), error: jest.fn(), warn: jest.fn() } },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (ctx: { switchToHttp: () => { getRequest: () => Record<string, unknown> } }) => {
          ctx.switchToHttp().getRequest().user = {
            id: '507f1f77bcf86cd799439011',
            mobileNumber: '9876543210',
            role: 'user',
            isAnveshanUser: true,
          };
          return true;
        },
      })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = moduleRef.createNestApplication();
    await app.init();
    await app.listen(0, '127.0.0.1');
    const addr = app.getHttpServer().address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await app?.close();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    jest.clearAllMocks();
  });

  const anveshanRoutes: Array<{ method: 'GET' | 'POST'; path: string; body?: unknown; headers?: Record<string, string> }> = [
    { method: 'GET', path: '/users/9876543210/anveshan/check-completion', headers: { 'x-api-key': 'test-key' } },
    { method: 'POST', path: '/users/me/anveshan/refresh' },
    { method: 'GET', path: '/questions/anveshan-milestone/me' },
    { method: 'GET', path: '/questions/anveshan-answers/q1/score' },
    { method: 'GET', path: '/questions/anveshan-answers/me' },
    { method: 'GET', path: '/questions/q1/anveshan-answer' },
    { method: 'POST', path: '/questions/anveshan-answers/q1', body: {} },
    { method: 'GET', path: '/admin/users/u1/anveshan' },
    { method: 'GET', path: '/feedbacks/anveshan' },
    { method: 'POST', path: '/feedbacks/anveshan', body: {} },
    { method: 'GET', path: '/agri-entities' },
    { method: 'GET', path: '/agri-entities/counts/me' },
    { method: 'GET', path: '/agri-entities/all' },
    { method: 'GET', path: '/agri-entities/filter-users' },
    { method: 'GET', path: '/agri-entities/export' },
    { method: 'POST', path: '/agri-entities', body: {} },
    { method: 'POST', path: '/storage/upload/agri-entity-image?type=crop' },
  ];

  it('returns 404 on every Anveshan endpoint when IS_ENABLED_ANVESHAN=false and keeps regular endpoints active', async () => {
    process.env.IS_ENABLED_ANVESHAN = 'false';
    process.env.ANVESHAN_ANNADATHA_AUTH_KEY = 'test-key';

    for (const route of anveshanRoutes) {
      const res = await fetch(`${baseUrl}${route.path}`, {
        method: route.method,
        headers: {
          'content-type': 'application/json',
          ...(route.headers ?? {}),
        },
        ...(route.body ? { body: JSON.stringify(route.body) } : {}),
      });
      expect({ route: `${route.method} ${route.path}`, status: res.status }).toEqual({
        route: `${route.method} ${route.path}`,
        status: 404,
      });
    }

    const health = await fetch(`${baseUrl}/health`);
    expect(health.status).toBe(200);
    await expect(health.json()).resolves.toMatchObject({ features: { anveshan: false } });

    const stats = await fetch(`${baseUrl}/questions/stats/me`);
    expect(stats.status).toBe(200);
    await expect(stats.json()).resolves.toMatchObject({ unlimited: false, dailyLimit: 20 });

    const faqs = await fetch(`${baseUrl}/faqs/me`);
    expect(faqs.status).toBe(200);
    expect(faqsService.findAllVisible).toHaveBeenCalledWith(expect.anything(), { isAnveshanUser: false });
  });

  it('allows Anveshan endpoints and unlimited stats when IS_ENABLED_ANVESHAN=true', async () => {
    process.env.IS_ENABLED_ANVESHAN = 'true';
    process.env.ANVESHAN_ANNADATHA_AUTH_KEY = 'test-key';

    const checkCompletion = await fetch(`${baseUrl}/users/9876543210/anveshan/check-completion`, {
      headers: { 'x-api-key': 'test-key' },
    });
    expect(checkCompletion.status).toBe(200);

    const milestone = await fetch(`${baseUrl}/questions/anveshan-milestone/me`);
    expect(milestone.status).toBe(200);

    const userDetail = await fetch(`${baseUrl}/admin/users/u1/anveshan`);
    expect(userDetail.status).toBe(200);

    const feedbacks = await fetch(`${baseUrl}/feedbacks/anveshan`);
    expect(feedbacks.status).toBe(200);

    const agri = await fetch(`${baseUrl}/agri-entities`);
    expect(agri.status).toBe(200);

    const health = await fetch(`${baseUrl}/health`);
    await expect(health.json()).resolves.toMatchObject({ features: { anveshan: true } });

    const stats = await fetch(`${baseUrl}/questions/stats/me`);
    await expect(stats.json()).resolves.toMatchObject({ unlimited: true, dailyLimit: null });

    const faqs = await fetch(`${baseUrl}/faqs/me`);
    expect(faqs.status).toBe(200);
    expect(faqsService.findAllVisible).toHaveBeenCalledWith(expect.anything(), { isAnveshanUser: true });
  });
});
