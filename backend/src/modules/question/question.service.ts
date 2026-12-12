import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Inject } from '@nestjs/common';
import { DataSource, Between, LessThanOrEqual, MoreThanOrEqual, Like, ArrayContains } from 'typeorm';
// import { Question, AuditLog, Notification } from '../../shared/database/entities';
import { QuestionStatus, MediaType, AuditAction, ActorType, Season, VerificationStatus, NotificationType, NotificationTriggerType } from '../../shared/classes/enums';
import { SubmitQuestionDto, SubmitQuestionResponseDto, PreviewQuestionDto } from './dto/submit-question.dto';
import { UpdateQuestionDto } from './dto/update-question.dto';
import { AttachQuestionAudioDto } from './dto/attach-question-audio.dto';
import { ListQuestionsDto } from './dto/list-questions.dto';
import { DOMAINS } from './constants/domains';
import { UserService } from '../user/user.service';
import { AdminService } from '../admin/admin.service';
import { StorageService, isStorageUri } from '../storage/storage.service';
import { GemmaService } from '../ai/gemma.service';
import { GdbService, QuestionRejection } from '../ai/gdb.service';
import { EmbedService } from '../ai/embed.service';
import { DuplicateDetectionService } from '../../shared/database/cache/duplicate-detection.service';
import { AnalyticsCacheService } from '../../shared/database/cache/analytics-cache.service';
import { HotDataService } from '../../shared/database/cache/hot-data.service';
import {
  IQuestionRepository,
  IAuditLogRepository,
  INotificationRepository,
  IUserRepository,
} from '../../shared/database/repositories';
import { REPOSITORY_TOKENS } from '../../shared/database/repositories';
import { Types } from 'mongoose';
import { Question, SubmissionLocation } from '@/shared/database/mongodb/schemas/question.schema';
import { toFlatQuestion, toQuestionDotUpdate } from '../../shared/utils/question-fields.util';

@Injectable()
export class QuestionService {
  constructor(
    @Inject(REPOSITORY_TOKENS.Question)
    private readonly questionRepo: IQuestionRepository,
    @Inject(REPOSITORY_TOKENS.AuditLog)
    private readonly auditRepo: IAuditLogRepository,
    @Inject(REPOSITORY_TOKENS.Notification)
    private readonly notifRepo: INotificationRepository,
    @Inject(REPOSITORY_TOKENS.User)
    private readonly userRepo: IUserRepository,
    private readonly adminService: AdminService,
    private readonly userService: UserService,
    private readonly storageService: StorageService,
    private readonly gemmaService: GemmaService,
    private readonly gdbService: GdbService,
    private readonly embedService: EmbedService,
    private readonly duplicateDetectionService: DuplicateDetectionService,
    private readonly analyticsCacheService: AnalyticsCacheService,
    private readonly hotDataService: HotDataService,
  ) {}

  // ─── Exact Duplicate Check (Our DB) ────────────────────────────────────────

  /**
   * Blocks a submission that GDB flagged as abusive or non-agricultural.
   *
   * Throws before any Question row is created, so a rejected query never counts
   * against the user's daily limit. The body carries a category the clients map
   * to a translated message; the raw English reason is for logs only.
   */
  private assertNotRejected(rejection: QuestionRejection | null): void {
    if (!rejection) return;
    throw new UnprocessableEntityException({
      error: 'QUESTION_REJECTED',
      category: rejection.category,
      reason: rejection.reason,
      message: 'Question rejected by content check',
    });
  }

  /**
   * Checks whether an exact (case-insensitive, trimmed) copy of the questionText
   * already exists in our own question collection, submitted by any user.
   *
   * Runs before the GDB semantic check so we can return a human-readable
   * "submitted by {name}" message when we already have the exact question.
   *
   * Returns null if no exact match found.
   * Returns the matched question with its submitter's display name if found.
   */
  // private async findExactDuplicate(
  //   questionText: string,
  //   userId: string,
  // ): Promise<{ matchedQuestion: Question; matchedUserName: string | null } | null> {
  //   const normalized = questionText.trim().toLowerCase();
  //   const existing = await this.questionRepo
  //     .createQueryBuilder('q')
  //     .innerJoinAndSelect('q.user', 'u')
  //     .where('LOWER(TRIM(q.question_text)) = :normalized', { normalized })
  //     .andWhere('q.user_id != :userId', { userId })
  //     .orderBy('q.submittedAt', 'DESC')
  //     .getOne();

  //   if (!existing) return null;

  //   // Resolve submitter name: prefer username > name > mobileNumber (masked)
  //   let displayName: string | null = 'user name not available';
  //   if (existing.user) {
  //     if (existing.user.username) {
  //       displayName = existing.user.username;
  //     } else if (existing.user.name && existing.user.name.trim()) {
  //       displayName = existing.user.name.trim();
  //     } else if (existing.user.mobileNumber) {
  //       displayName = this.maskMobile(existing.user.mobileNumber);
  //     }
  //   }

  //   return { matchedQuestion: existing, matchedUserName: displayName };
  // }
  private async findExactDuplicate(
  questionText: string,
  userId: string,
): Promise<{ matchedQuestion: Question; matchedUserName: string | null } | null> {
  const text = questionText.trim();
  if (!text) return null;

  // Free text often contains ? ( . + etc., so escape it before building the regex
  const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  const { data } = await this.questionRepo.findAndCount(
    {
      questionText: { $regex: `^\\s*${escaped}\\s*$`, $options: 'i' },
      userId: { $ne: userId },
      isDeleted: { $ne: true },
    },
    { pagination: { page: 1, limit: 1, sort: { submittedAt: -1, _id: -1 } } },
  );

  const existing = data[0];
  if (!existing) return null;

  // Replaces innerJoinAndSelect('q.user', 'u')
  const submitterId = String(existing.userId);
  const submitter = Types.ObjectId.isValid(submitterId)
    ? await this.userRepo.findById(submitterId)
    : null;

  // Resolve submitter name: prefer username > name > mobileNumber (masked)
  let displayName: string | null = 'user name not available';
  if (submitter) {
    if (submitter.username) {
      displayName = submitter.username;
    } else if (submitter.name && submitter.name.trim()) {
      displayName = submitter.name.trim();
    } else if (submitter.mobileNumber) {
      displayName = this.maskMobile(submitter.mobileNumber);
    }
  }

  return { matchedQuestion: existing, matchedUserName: displayName };
}

  private maskMobile(mobile: string): string {
    // Show only last 4 digits: +91****7654
    const digits = mobile.replace(/\D/g, '');
    return digits.length >= 4
      ? `${'*'.repeat(digits.length - 4)}${digits.slice(-4)}`
      : mobile;
  }

  // ─── Submit ──────────────────────────────────────────────────────────────────

  /** Derives agro-climatic zone from state. Mirrors mobile/src/utils/agro-climatic-zones.ts */
  private deriveAgroClimaticZone(state: string): string {
    const s = state.toLowerCase().trim();
    if (
      s === 'jammu & kashmir' ||
      s === 'ladakh' ||
      s === 'himachal pradesh' ||
      s === 'uttarakhand'
    ) return 'western_himalayan';
    if (
      s === 'assam' ||
      s === 'sikkim' ||
      s === 'nagaland' ||
      s === 'meghalaya' ||
      s === 'manipur' ||
      s === 'tripura' ||
      s === 'mizoram' ||
      s === 'arunachal pradesh'
    ) return 'eastern_himalayan';
    if (s === 'west bengal' || s === 'odisha') return 'lower_gangetic_plain';
    if (s === 'bihar' || s === 'jharkhand') return 'middle_gangetic_plain';
    if (s === 'uttar pradesh') return 'upper_gangetic_plain';
    if (s === 'punjab' || s === 'haryana' || s === 'delhi' || s === 'chandigarh') return 'trans_gangetic_plain';
    if (s === 'maharashtra' || s === 'chhattisgarh' || s === 'madhya pradesh') return 'eastern_plateau_and_hills';
    if (s === 'rajasthan' || s === 'gujarat') return 'central_plateau_and_hills';
    if (s === 'karnataka') return 'karnataka_plain_and_lcms';
    if (s === 'tamil nadu' || s === 'puducherry') return 'coastal_andhra_and_karnataka';
    if (s === 'andhra pradesh' || s === 'telangana') return 'krishna_godavari_delta';
    if (s === 'kerala') return 'western_ghats_and_coastal_kerala';
    return 'other';
  }

  // async submit(userId: string, dto: SubmitQuestionDto): Promise<SubmitQuestionResponseDto> {
  //   // 0. User must be verified and location must be set in profile
  //   const user = await this.userService.getProfile(userId);
  //   if (!user) throw new NotFoundException('User not found');
  //   if (!user.state || !user.district) {
  //     throw new BadRequestException(
  //       'Your profile is missing state or district. Please update your profile before submitting a question.',
  //     );
  //   }
  //   if (user.verificationStatus !== VerificationStatus.VERIFIED) {
  //     throw new ForbiddenException(
  //       'Your account has not been verified by an admin yet. You can submit questions only after verification.',
  //     );
  //   }

  //   // 1. Enforce daily_question_limit
  //   if (!user.isAnveshanUser) {
  //     const dailyLimit = await this.adminService.getConfigValue('daily_question_limit');
  //     await this.checkDailyLimit(userId, dailyLimit);
  //   }
  //   // 2. Validate image submission: when mediaType is 'image' exactly 1 URL is required
  //   if (dto.mediaType === 'image') {
  //     if (!dto.mediaUrls || dto.mediaUrls.length === 0) {
  //       throw new BadRequestException(
  //         'An image URL is required when mediaType is "image". Upload the image via POST /storage/upload first.',
  //       );
  //     }
  //     if (dto.mediaUrls.length > 1) {
  //       throw new BadRequestException('At most 1 image is allowed per question');
  //     }
  //     const url = dto.mediaUrls[0];
  //     // Uploads are normalised to gs:// storage URIs; http(s) is still accepted for
  //     // records created before media moved into the bucket.
  //     if (
  //       !url.startsWith('gs://') &&
  //       !url.startsWith('http://') &&
  //       !url.startsWith('https://')
  //     ) {
  //       throw new BadRequestException('mediaUrls must be storage URIs or HTTP(S) URLs');
  //     }
  //   }

  //   const now = new Date();

  //   // 2. Infer crop + domains via Gemma (re-infer at submit time for the final question text)
  //   const inferred = await this.gemmaService.inferCropAndDomains(dto.questionText);
  //   const cropType = dto.cropType?.trim() || inferred.crop;
  //   const domains  = dto.domains?.length  ? dto.domains  : inferred.domains;

  //   // 4. Handle duplicates and query classification
  //   const userIdNum = parseInt(userId, 10);
  //   let duplicateResult;

  //   if (user.isAnveshanUser) {
  //     // 4a. For Anveshan users, bypass all duplicate checks and just check for safety/relevance.
  //     duplicateResult = await this.gdbService.classifyQuery({
  //       questionText: dto.questionText,
  //       languageCode: dto.language ?? user.languagePreference,
  //     });
  //     // Abusive / non-agricultural queries are blocked here
  //     this.assertNotRejected(duplicateResult.rejection);
  //   } else {
  //     // 4b. Fast exact-duplicate gate via Redis — throws ConflictException (HTTP 409) if exact dup found.
  //     await this.duplicateDetectionService.checkDuplicate(
  //       userIdNum,
  //       user.state,
  //       cropType,
  //       dto.questionText,
  //     );

  //     // 4c. Check our own DB first — exact text match (case-insensitive, trimmed).
  //     const dbDup = await this.findExactDuplicate(dto.questionText, userId);
  //     if (dbDup) {
  //       const dup = dbDup.matchedQuestion;
  //       const duplicateQuestion = await this.questionRepo.create({
  //         userId,
  //         domains,
  //         season: dto.season,
  //         cropType,
  //         agroClimaticZone: dto.agroClimaticZone ?? this.deriveAgroClimaticZone(user.state),
  //         questionText: dto.questionText,
  //         state: user.state,
  //         district: user.district,
  //         block: user.block ?? null,
  //         mediaType: (dto.mediaType as MediaType) ?? MediaType.NONE,
  //         mediaUrls: dto.mediaUrls?.length ? dto.mediaUrls : null,
  //         deviceInfo: dto.deviceInfo ?? null,
  //         status: QuestionStatus.REJECTED,
  //         rejectionReason: `Question already submitted by ${dbDup.matchedUserName ?? 'another user'} in our database`,
  //         submittedAt: now,
  //         embedding: [0],
  //       });
  //       await this.auditRepo.save({
  //         actorType: ActorType.USER,
  //         actorId: userId,
  //         action: AuditAction.QUESTION_REJECTED,
  //         entityType: 'question',
  //         entityId: duplicateQuestion.id,
  //         newValue: { status: QuestionStatus.REJECTED, reason: 'DUPLICATE' },
  //         metadata: { duplicateQuestionId: duplicateQuestion.id, matchedQuestionId: dup.id },
  //       });
  //       return {
  //         id: duplicateQuestion.id,
  //         status: 'DUPLICATE',
  //         message: 'This question already exists in our database',
  //         duplicate: {
  //           isDuplicate: true,
  //           matchedQuestionId: dup.id,
  //           matchedQuestion: dup.questionText,
  //           matchedAnswer: null,
  //           similarityScore: null,
  //           matchedUserName: dbDup.matchedUserName,
  //         },
  //       };
  //     }

  //     // 4d. GDB semantic duplicate check
  //     duplicateResult = await this.gdbService.checkDuplicate({
  //       questionText: dto.questionText,
  //       languageCode: dto.language ?? user.languagePreference,
  //     });

  //     // Abusive / non-agricultural queries are blocked here
  //     this.assertNotRejected(duplicateResult.rejection);
  //   }

  //   // Derive agro-climatic zone from user's profile state.
  //   const agroClimaticZone = dto.agroClimaticZone ?? this.deriveAgroClimaticZone(user.state);

  //   // Fetch embedding upfront — needed regardless of which branch we take below.
  //   const [embedding] = await Promise.all([
  //     this.embedService.embed(dto.questionText),
  //   ]);

  //   if (duplicateResult.isDuplicate) {
  //     // Save the question as REJECTED so it counts as a submission against the daily limit,
  //     // then return the matched Q&A pair so the mobile can display DuplicateFoundModal.
  //     const dup = duplicateResult as { isDuplicate: true; matchedQuestionId: string | null; matchedQuestion: string | null; matchedAnswer: string | null; similarityScore: number | null; matchedUserName: string | null };
  //     const duplicateQuestion = await this.questionRepo.create({
  //       userId,
  //       domains,
  //       season: dto.season,
  //       cropType,
  //       agroClimaticZone,
  //       questionText: dto.questionText,
  //       state: user.state,
  //       district: user.district,
  //       block: user.block ?? null,
  //       mediaType: (dto.mediaType as MediaType) ?? MediaType.NONE,
  //       mediaUrls: dto.mediaUrls?.length ? dto.mediaUrls : null,
  //       deviceInfo: dto.deviceInfo ?? null,
  //       status: QuestionStatus.REJECTED,
  //       rejectionReason: `Question already answered by ${dup.matchedUserName ?? 'another user'} in our knowledge base`,
  //       submittedAt: now,
  //       embedding: [0], // zero embedding — saved to satisfy FK, not for search
  //     });
  //     // Capture the saved entity so we have its ID for audit metadata.
  //     await this.auditRepo.save({
  //       actorType: ActorType.USER,
  //       actorId: userId,
  //       action: AuditAction.QUESTION_REJECTED,
  //       entityType: 'question',
  //       entityId: duplicateQuestion.id,
  //       newValue: { status: QuestionStatus.REJECTED, reason: 'DUPLICATE' },
  //       metadata: { duplicateQuestionId: duplicateQuestion.id, matchedQuestionId: dup.matchedQuestionId },
  //     });
  //     return {
  //       id: duplicateQuestion.id,
  //       status: 'DUPLICATE',
  //       message: 'Similar question found',
  //       duplicate: {
  //         isDuplicate: true,
  //         matchedQuestionId: dup.matchedQuestionId,
  //         matchedQuestion: dup.matchedQuestion,
  //         matchedAnswer: dup.matchedAnswer,
  //         similarityScore: dup.similarityScore,
  //         matchedUserName: dup.matchedUserName ?? 'user name not available',
  //       },
  //     };
  //   }

  //   // 5. Record in Redis dup index (only after all duplicate checks pass).
  //   if (!user.isAnveshanUser) {
  //     await this.duplicateDetectionService.recordQuestion(
  //       userIdNum,
  //       user.state,
  //       cropType,
  //       dto.questionText,
  //     );
  //   }

  //   // 6. Update real-time analytics counters
  //   await this.analyticsCacheService.onQuestionSubmitted().catch(() => {/* best-effort */});

  //   // All new submissions go to PENDING for curator review
  //   const status: QuestionStatus = QuestionStatus.PENDING;

  //   // 7. Validate domains against allowed list
  //   const invalidDomains = dto.domains.filter((d) => !DOMAINS.includes(d as any));
  //   if (invalidDomains.length > 0) {
  //     throw new BadRequestException(`Invalid domains: ${invalidDomains.join(', ')}`);
  //   }

  //   // 8. Persist question in a transaction
  //   const saved = await this.questionRepo.create({
  //     userId,
  //     domains,
  //     season: dto.season,
  //     cropType,
  //     agroClimaticZone,
  //     questionText: dto.questionText,
  //     state: user.state,
  //     district: user.district,
  //     block: user.block ?? null,
  //     mediaType: (dto.mediaType as MediaType) ?? MediaType.NONE,
  //     mediaUrls: dto.mediaUrls?.length ? dto.mediaUrls : null,
  //     deviceInfo: dto.deviceInfo ?? null,
  //     status,
  //     submittedAt: now,
  //     embedding,
  //   });

  //   // 10. Audit log
  //   await this.auditRepo.save({
  //     actorType: ActorType.USER,
  //     actorId: userId,
  //     action: AuditAction.QUESTION_SUBMITTED,
  //     entityType: 'question',
  //     entityId: saved.id,
  //     newValue: { status: saved.status, domains: saved.domains },
  //     metadata: { cropType: saved.cropType, season: saved.season },
  //   });

  //   return {
  //     id: saved.id,
  //     status: saved.status,
  //     message: 'Question submitted successfully',
  //   };
  // }

  async submit(userId: string, dto: SubmitQuestionDto): Promise<SubmitQuestionResponseDto> {
    // 0. User must be verified and location must be set in profile
    const objectId = new Types.ObjectId(userId);
    const user = await this.userService.getProfile(objectId);
    if (!user) throw new NotFoundException('User not found');
    const userState = user.location?.state ?? '';
    const userDistrict = user.location?.district ?? '';
    const userBlock = user.location?.block ?? null;
    if (!userState || !userDistrict) {
      throw new BadRequestException(
        'Your profile is missing state or district. Please update your profile before submitting a question.',
      );
    }
    if (user.moderation?.verificationStatus !== VerificationStatus.VERIFIED) {
      throw new ForbiddenException(
        'Your account has not been verified by an admin yet. You can submit questions only after verification.',
      );
    }

    // 0b. Anveshan users must supply their current location on every submission.
    if (user.isAnveshanUser && !dto.submissionLocation) {
      throw new BadRequestException(
        'Location is required for Anveshan users when submitting a question.',
      );
    }

    // 1. Enforce daily_question_limit
    if (!user.isAnveshanUser) {
      const dailyLimit = await this.adminService.getConfigValue('daily_question_limit');
      await this.checkDailyLimit(userId, dailyLimit);
    }
    // 2. Validate image and audio attachments belong to the submitting user
    if (dto.mediaType === 'image') {
      if (!dto.mediaUrls || dto.mediaUrls.length === 0) {
        throw new BadRequestException(
          'An image URL is required when mediaType is "image". Upload the image via POST /storage/upload first.',
        );
      }
      if (dto.mediaUrls.length > 1) {
        throw new BadRequestException('At most 1 image is allowed per question');
      }
      this.assertOwnedStorageMedia(dto.mediaUrls, userId);
    } else if (dto.mediaUrls?.length) {
      this.assertOwnedStorageMedia(dto.mediaUrls, userId);
    }
    if (dto.audioUrls?.length) {
      this.assertOwnedStorageMedia(dto.audioUrls, userId, '/audios/');
    }

    const now = new Date();

    // Build the submission-location subdocument once, reused across every create() call below.
    const submissionLocation = dto.submissionLocation
      ? { ...dto.submissionLocation, capturedAt: now }
      : undefined;

      const isAnveshan = !!user.isAnveshanUser;

    // 2. Infer crop + domains via Gemma only when the client did not supply them.
    // The LLM call can take tens of seconds (notably for non-English text), and its
    // result was previously discarded whenever both values were already provided.
    let cropType = dto.cropType?.trim();
    let domains = dto.domains?.length ? dto.domains : undefined;
    if (!cropType || !domains) {
      const inferred = await this.gemmaService.inferCropAndDomains(dto.questionText);
      cropType = cropType || inferred.crop;
      domains = domains ?? inferred.domains;
    }

    // 4. Handle duplicates and query classification
    const userIdNum = parseInt(userId, 10);
    let duplicateResult;

    if (user.isAnveshanUser) {
      // 4a. For Anveshan users, bypass all duplicate checks and just check for safety/relevance.
      duplicateResult = await this.gdbService.classifyQuery({
        questionText: dto.questionText,
        languageCode: dto.language ?? user.languagePreference,
      });
      this.assertNotRejected(duplicateResult.rejection);
    } else {
      // 4b. Fast exact-duplicate gate via Redis
      await this.duplicateDetectionService.checkDuplicate(
        userIdNum,
        userState,
        cropType,
        dto.questionText,
      );

      // 4c. Check our own DB first — exact text match
      const dbDup = await this.findExactDuplicate(dto.questionText, userId);
      if (dbDup) {
        const dup = dbDup.matchedQuestion;
        const duplicateQuestion = await this.questionRepo.create(
          this.buildQuestionDocumentInput({
            userId,
            domains,
            season: dto.season,
            cropType,
            agroClimaticZone: dto.agroClimaticZone ?? this.deriveAgroClimaticZone(userState),
            questionText: dto.questionText,
            state: userState,
            district: userDistrict,
            block: userBlock,
            mediaType: (dto.mediaType as MediaType) ?? MediaType.NONE,
            mediaUrls: dto.mediaUrls?.length ? dto.mediaUrls : null,
            audioUrls: dto.audioUrls ?? [],
            deviceInfo: dto.deviceInfo ?? null,
            status: QuestionStatus.REJECTED,
            rejectionReason: `Question already submitted by ${dbDup.matchedUserName ?? 'another user'} in our database`,
            submittedAt: now,
            embedding: [0],
            isAnveshan,
            submissionLocation,
            duplicateOfId: dup?._id.toString() ?? null,
            isDuplicate: true,
          }),
        );
        return {
          id: duplicateQuestion._id.toString(),
          status: 'DUPLICATE',
          message: 'This question already exists in our database',
          duplicate: {
            isDuplicate: true,
            matchedQuestionId: dup?._id.toString() ?? null,
            matchedQuestion: dup?.questionText ?? null,
            matchedAnswer: null,
            similarityScore: null,
            matchedUserName: dbDup.matchedUserName,
          },
        };
      }

      // 4d. GDB semantic duplicate check
      duplicateResult = await this.gdbService.checkDuplicate({
        questionText: dto.questionText,
        languageCode: dto.language ?? user.languagePreference,
      });
      this.assertNotRejected(duplicateResult.rejection);
    }

    const agroClimaticZone = dto.agroClimaticZone ?? this.deriveAgroClimaticZone(userState);

    const [embedding] = await Promise.all([
      this.embedService.embed(dto.questionText),
    ]);

    if (duplicateResult.isDuplicate) {
      const dup = duplicateResult as { isDuplicate: true; matchedQuestionId: string | null; matchedQuestion: string | null; matchedAnswer: string | null; similarityScore: number | null; matchedUserName: string | null };
      const duplicateQuestion = await this.questionRepo.create(
        this.buildQuestionDocumentInput({
          userId,
          domains,
          season: dto.season,
          cropType,
          agroClimaticZone,
          questionText: dto.questionText,
          state: userState,
          district: userDistrict,
          block: userBlock,
          mediaType: (dto.mediaType as MediaType) ?? MediaType.NONE,
          mediaUrls: dto.mediaUrls?.length ? dto.mediaUrls : null,
          audioUrls: dto.audioUrls ?? [],
          deviceInfo: dto.deviceInfo ?? null,
          status: QuestionStatus.REJECTED,
          rejectionReason: `Question already answered by ${dup.matchedUserName ?? 'another user'} in our knowledge base`,
          submittedAt: now,
          embedding: [0],
          isAnveshan,
          submissionLocation,
          duplicateOfId: dup.matchedQuestionId,
          isDuplicate: true,
        }),
      );
      return {
        id: duplicateQuestion._id.toString(),
        status: 'DUPLICATE',
        message: 'Similar question found',
        duplicate: {
          isDuplicate: true,
          matchedQuestionId: dup.matchedQuestionId,
          matchedQuestion: dup.matchedQuestion,
          matchedAnswer: dup.matchedAnswer,
          similarityScore: dup.similarityScore,
          matchedUserName: dup.matchedUserName ?? 'user name not available',
        },
      };
    }

    // 5. Record in Redis dup index (only after all duplicate checks pass).
    if (!user.isAnveshanUser) {
      await this.duplicateDetectionService.recordQuestion(
        userIdNum,
        userState,
        cropType,
        dto.questionText,
      );
    }

    // 6. Update real-time analytics counters
    await this.analyticsCacheService.onQuestionSubmitted().catch(() => {/* best-effort */});

    const status: QuestionStatus = QuestionStatus.PENDING;

    // 7. Validate domains against allowed list
    const invalidDomains = dto.domains.filter((d) => !DOMAINS.includes(d as any));
    if (invalidDomains.length > 0) {
      throw new BadRequestException(`Invalid domains: ${invalidDomains.join(', ')}`);
    }

    // 8. Persist question in a transaction
    const saved = await this.questionRepo.create(
      this.buildQuestionDocumentInput({
        userId,
        domains,
        season: dto.season,
        cropType,
        agroClimaticZone,
        questionText: dto.questionText,
        state: userState,
        district: userDistrict,
        block: userBlock,
        mediaType: (dto.mediaType as MediaType) ?? MediaType.NONE,
        mediaUrls: dto.mediaUrls?.length ? dto.mediaUrls : null,
        audioUrls: dto.audioUrls ?? [],
        deviceInfo: dto.deviceInfo ?? null,
        status,
        submittedAt: now,
        embedding,
        isAnveshan,
        submissionLocation,
      }),
    );

    // 10. Audit log
    // await this.auditRepo.save({
    //   actorType: ActorType.USER,
    //   actorId: userId,
    //   action: AuditAction.QUESTION_SUBMITTED,
    //   entityType: 'question',
    //   entityId: saved.id,
    //   newValue: { status: saved.status, domains: saved.domains },
    //   metadata: { cropType: saved.cropType, season: saved.season },
    // });

    return {
      id: saved._id.toString(),
      status: saved.status,
      message: 'Question submitted successfully',
    };
  }

  // ─── Update ──────────────────────────────────────────────────────────────────

  async update(userId: string, questionId: string, dto: UpdateQuestionDto): Promise<Question> {
    const question = await this.questionRepo.findOne({ where: { id: questionId } });

    if (!question) throw new NotFoundException('Question not found');
    if (question.userId !== userId) throw new ForbiddenException('Not your question');
    throw new ForbiddenException('Question editing is no longer available');
  }

  /**
   * Attaches uploaded recordings to a question that preview() saved as a REJECTED duplicate.
   * Preview runs before any audio is uploaded, so those records are created without it.
   */
  async attachAudio(userId: string, questionId: string, dto: AttachQuestionAudioDto): Promise<{ id: string; audioUrls: string[] }> {
    const question = await this.questionRepo.findOne({ where: { id: questionId } });

    if (!question) throw new NotFoundException('Question not found');
    if (question.userId !== userId) throw new ForbiddenException('Not your question');
    if (question.status !== QuestionStatus.REJECTED || question.media?.audioUrls?.length) {
      throw new ForbiddenException('Audio can only be attached to a rejected duplicate without audio');
    }

    this.assertOwnedStorageMedia(dto.audioUrls, userId, '/audios/', 'Audio must be uploaded by the question owner');

    const updated = await this.questionRepo.update(
      questionId,
      toQuestionDotUpdate({ audioUrls: dto.audioUrls }) as Partial<Question>,
    );
    return {
      id: (updated?._id ?? question._id).toString(),
      audioUrls: updated?.media?.audioUrls ?? dto.audioUrls,
    };
  }

  // ─── Get single ─────────────────────────────────────────────────────────────

  async findOne(id: string, userId?: string): Promise<Question> {
    const question = await this.questionRepo.findOne({ where: { id } });
    if (!question) throw new NotFoundException('Question not found');
    // Non-owners can only see approved questions (or own questions)
    if (question.userId !== userId) {
      throw new ForbiddenException('Question not available');
    }
    return toFlatQuestion(question) as unknown as Question;
  }

  // ─── List ───────────────────────────────────────────────────────────────────

  async list(userId: string, dto: ListQuestionsDto, isAdmin = false, canViewContact = false) {
    // const { page = 1, limit = 20, status, domains, cropType, season, state, search, fromDate, toDate } = dto;
    // const skip = (page - 1) * limit;

    // const where: Record<string, unknown> = {};

    // if (isAdmin) {
    //   // Admin can filter by any status
    //   if (status) where.status = status;
    // } else {
    //   // Users see only their own questions
    //   where.userId = userId;
    //   // If status filter given, apply it; otherwise default to own questions
    //   if (status) where.status = status;
    // }

    // // Filter by a single domain string — matches any question that has that domain in its array
    // if (domains) where.domains = ArrayContains([domains]);
    // if (search) where.cropType = Like(`%${search}%`);
    // else if (cropType) where.cropType = Like(`%${cropType}%`);
    // if (season) where.season = season;
    // if (state) where.state = state;

    // if (fromDate && toDate) {
    //   where.submittedAt = Between(new Date(fromDate), new Date(toDate));
    // } else if (fromDate) {
    //   where.submittedAt = MoreThanOrEqual(new Date(fromDate));
    // } else if (toDate) {
    //   where.submittedAt = LessThanOrEqual(new Date(toDate));
    // }

    // const { data: items, total } = await this.questionRepo.findAndCount(
    //   where,
    //   { pagination: { page, limit, sort: { submittedAt: -1 } } },
    // );

    // return {
    //   items: items.map((q) => ({
    //     ...(q as unknown as Record<string, unknown>),
    //     reviewedByName: ((q as unknown as Record<string, unknown>).reviewer as { name?: string } | null)?.name ?? null,
    //   })),
    //   total, page, limit, pages: Math.ceil(total / limit),
    // };

    const data = await this.questionRepo.list(userId, dto, isAdmin, canViewContact);
    return data
  }

  // ─── Admin: approve / reject ────────────────────────────────────────────────

  async approve(questionId: string, reviewerId: string, reason?: string): Promise<Question> {
    const question = await this.questionRepo.findOne({ where: { id: questionId } });
    if (!question) throw new NotFoundException('Question not found');

    const saved = await this.questionRepo.update(
      questionId,
      toQuestionDotUpdate({
        status: QuestionStatus.APPROVED,
        reviewedAt: new Date(),
        reviewerId,
        approvalReason: reason ?? null,
      }) as Partial<Question>,
    );

    return saved ?? question;
  }

  async reject(questionId: string, reviewerId: string, reason: string): Promise<Question> {
    const question = await this.questionRepo.findOne({ where: { id: questionId } });
    if (!question) throw new NotFoundException('Question not found');

    const saved = await this.questionRepo.update(
      questionId,
      toQuestionDotUpdate({
        status: QuestionStatus.REJECTED,
        reviewedAt: new Date(),
        reviewerId,
        rejectionReason: reason,
      }) as Partial<Question>,
    );

    return saved ?? question;
  }

  // ─── Get daily count ────────────────────────────────────────────────────────

  async getDailyCount(userId: string): Promise<number> {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    return this.questionRepo.count({
      where: {
        userId,
        submittedAt: MoreThanOrEqual(startOfDay),
      },
    });
  }

  // ─── Private helpers ────────────────────────────────────────────────────────

  private assertOwnedStorageMedia(
    urls: string[],
    userId: string,
    requiredFolderPrefix = '/',
    errorMessage = 'Media files must be uploaded through the storage upload endpoint by the question owner',
  ): void {
    const ownedSegment = `${requiredFolderPrefix}${userId}/`;
    const invalid = urls.some((url) => !isStorageUri(url) || !url.includes(ownedSegment));
    if (invalid) {
      throw new BadRequestException(errorMessage);
    }
  }

  private async checkDailyLimit(userId: string, dailyLimit: number): Promise<void> {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const count = await this.questionRepo.count({
      where: { userId, submittedAt: MoreThanOrEqual(startOfDay) },
    });

    if (count >= dailyLimit) {
      throw new BadRequestException(
        `Daily limit of ${dailyLimit} questions reached. Please try again tomorrow.`,
      );
    }
  }

  async getApprovedCount(userId: string): Promise<number> {
    return this.questionRepo.count({ where: { userId, status: QuestionStatus.APPROVED } });
  }

  async getLimits() {
    const [dailyLimit, videoMaxSizeMb, videoMaxDurationSec, maxQuestionChars] = await Promise.all([
      this.adminService.getConfigValue('daily_question_limit'),
      this.adminService.getConfigValue('video_max_size_mb'),
      this.adminService.getConfigValue('video_max_duration_seconds'),
      this.adminService.getConfigValue('max_question_chars'),
    ]);
    return { dailyLimit, videoMaxSizeMb, videoMaxDurationSec, maxQuestionChars };
  }

  // ─── Preview ────────────────────────────────────────────────────────────────

  /**
   * Validates the step-1 payload and returns enriched field values.
   *
   * - Location (state, district, block) comes from the user's profile.
   * - domains / cropType come from Gemma inference.
   * - season is derived from the current month.
   * - agroClimaticZone is derived from the user's state.
   * - suggestedDistricts / suggestedBlocks come from the LGD master-data service.
   *
   * When GDB finds a semantic duplicate, the question is immediately saved as
   * REJECTED (counting against the daily limit) so the user sees the result
   * without needing a separate submit call.
   */
  async preview(userId: string, dto: PreviewQuestionDto) {
    // 1. Load user profile and enforce verification & daily limit before AI / DB writes
    const objectId = new Types.ObjectId(userId)
    const user = await this.userService.getProfile(objectId);
    if (!user) throw new NotFoundException('User not found');
    if (user.moderation?.verificationStatus !== VerificationStatus.VERIFIED) {
      throw new ForbiddenException(
        'Your account has not been verified by an admin yet. You can submit questions only after verification.',
      );
    }
    if (!user.isAnveshanUser) {
      const dailyLimit = await this.adminService.getConfigValue('daily_question_limit');
      await this.checkDailyLimit(userId, dailyLimit);
    }
    if (dto.mediaUrls?.length) {
      this.assertOwnedStorageMedia(dto.mediaUrls, userId);
    }
    if (dto.audioUrls?.length) {
      this.assertOwnedStorageMedia(dto.audioUrls, userId, '/audios/');
    }

    const { state = '', district = '', block = null } = user.location ?? {};

    // 1b. Translate to English via GDB before any AI processing below — Gemma
    //     inference and the GDB semantic search both expect English text. The
    //     original dto.questionText (local language) is untouched and is still
    //     what gets saved to the DB and returned in the response.
    const englishQuestionText = await this.gdbService.translateToEnglish(dto.questionText);

    // 2. Gemma inference: domains + cropType  (run first so we have crop for GDB call)
    const inferred = await this.gemmaService.inferCropAndDomains(englishQuestionText);

    let dbDup = null;
    let gdbDup: any = { isDuplicate: false };

    if (user.isAnveshanUser) {
      gdbDup = await this.gdbService.classifyQuery({
        questionText: englishQuestionText,
      });
      this.assertNotRejected(gdbDup.rejection);
    } else {
      // 3. Check our own DB first — exact text match (case-insensitive, trimmed).
      dbDup = await this.findExactDuplicate(dto.questionText, userId);

      // 4. GDB semantic search runs second
      gdbDup = await this.gdbService.checkDuplicate({
        questionText: englishQuestionText,
      });

      // Abusive / non-agricultural queries are blocked here
      this.assertNotRejected(gdbDup.rejection);
    }

    // 5. Derive season from current month (India-centric calendar)
    const season = deriveSeasonFromMonth(new Date().getMonth()); // 0-indexed

    // 6. Derive agro-climatic zone from state
    const agroClimaticZone = this.deriveAgroClimaticZone(state);

    // 7. Daily-limit counters
    const [dailyLimit, dailyCount] = await Promise.all([
      this.adminService.getConfigValue('daily_question_limit'),
      this.getDailyCount(userId),
    ]);

    // 8. If our DB found an exact match: save as REJECTED (counts as a submission)
    //    and return immediately with the submitter's display name.
    if (dbDup) {
      const dup = dbDup.matchedQuestion;
      const now = new Date();

      const duplicateQuestion = await this.questionRepo.create(
        this.buildQuestionDocumentInput({
          userId,
          domains: inferred.domains,
          season,
          cropType: inferred.crop,
          agroClimaticZone,
          questionText: dto.questionText,
          state,
          district,
          block: block ?? null,
          mediaType: (dto.mediaType as MediaType) ?? MediaType.NONE,
          mediaUrls: dto.mediaUrls?.length ? dto.mediaUrls : null,
          audioUrls: dto.audioUrls ?? [],
          status: QuestionStatus.REJECTED,
          rejectionReason: `Question already submitted by ${dbDup.matchedUserName ?? 'another user'} in our database`,
          submittedAt: now,
          embedding: [0],
          duplicateOfId: dup._id.toString(),
          isDuplicate: true,
        }),
      );
      // await this.auditRepo.save({
      //   actorType: ActorType.USER,
      //   actorId: userId,
      //   action: AuditAction.QUESTION_REJECTED,
      //   entityType: 'question',
      //   entityId: duplicateQuestion.id,
      //   newValue: { status: QuestionStatus.REJECTED, reason: 'DUPLICATE' },
      //   metadata: { duplicateQuestionId: duplicateQuestion.id, matchedQuestionId: dup.id },
      // });

      return {
        state,
        district,
        block: block ?? null,
        domains: inferred.domains,
        cropType: inferred.crop,
        season,
        questionText: dto.questionText,
        englishQuestionText,
        mediaType: dto.mediaType ?? 'none',
        mediaUrls: dto.mediaUrls ?? [],
          audioUrls: dto.audioUrls ?? [],
        agroClimaticZone,
        suggestedDistricts: [],
        suggestedBlocks: [],
        remainingToday: Math.max(0, dailyLimit - dailyCount - 1),
        dailyLimit,
        duplicate: {
          isDuplicate: true,
          matchedQuestionId: dup._id.toString(),
          matchedQuestion: dup.questionText,
          matchedAnswer: null,
          similarityScore: null,
          matchedUserName: dbDup.matchedUserName,
          questionId: duplicateQuestion._id.toString(),
          submissionStatus: 'rejected' as const,
        },
      };
    }

    // 9. If GDB found a semantic duplicate: save as REJECTED and return with its
    //    matchedAnswer + similarityScore (may have a better answer than our DB).
    if (gdbDup.isDuplicate) {
      const dup = gdbDup as {
        isDuplicate: true;
        matchedQuestionId: string | null;
        matchedQuestion: string | null;
        matchedAnswer: string | null;
        similarityScore: number | null;
        matchedUserName: string | null;
      };
      const now = new Date();

      const duplicateQuestion = await this.questionRepo.create(
        this.buildQuestionDocumentInput({
          userId,
          domains: inferred.domains,
          season,
          cropType: inferred.crop,
          agroClimaticZone,
          questionText: dto.questionText,
          state,
          district,
          block: block ?? null,
          mediaType: (dto.mediaType as MediaType) ?? MediaType.NONE,
          mediaUrls: dto.mediaUrls?.length ? dto.mediaUrls : null,
          audioUrls: dto.audioUrls ?? [],
          status: QuestionStatus.REJECTED,
          rejectionReason: `Question already answered by ${dup.matchedUserName ?? 'another user'} in our knowledge base`,
          submittedAt: now,
          embedding: [0],
          duplicateOfId: dup.matchedQuestionId,
          isDuplicate: true,
        }),
      );
      // await this.auditRepo.save({
      //   actorType: ActorType.USER,
      //   actorId: userId,
      //   action: AuditAction.QUESTION_REJECTED,
      //   entityType: 'question',
      //   entityId: duplicateQuestion.id,
      //   newValue: { status: QuestionStatus.REJECTED, reason: 'DUPLICATE' },
      //   metadata: { duplicateQuestionId: duplicateQuestion.id, matchedQuestionId: dup.matchedQuestionId },
      // });

      return {
        state,
        district,
        block: block ?? null,
        domains: inferred.domains,
        cropType: inferred.crop,
        season,
        questionText: dto.questionText,
        englishQuestionText,
        mediaType: dto.mediaType ?? 'none',
        mediaUrls: dto.mediaUrls ?? [],
          audioUrls: dto.audioUrls ?? [],
        agroClimaticZone,
        suggestedDistricts: [],
        suggestedBlocks: [],
        remainingToday: Math.max(0, dailyLimit - dailyCount - 1),
        dailyLimit,
        duplicate: {
          isDuplicate: true,
          matchedQuestionId: dup.matchedQuestionId,
          matchedQuestion: dup.matchedQuestion,
          matchedAnswer: dup.matchedAnswer,
          similarityScore: dup.similarityScore,
          matchedUserName: dup.matchedUserName ?? 'user name not available',
          questionId: duplicateQuestion._id.toString(),
          submissionStatus: 'rejected' as const,
        },
      };
    }

    return {
      state,
      district,
      block: block ?? null,

      // Pre-filled from Gemma inference; user can modify on the preview screen
      domains: inferred.domains,
      cropType: inferred.crop,
      season,

      questionText: dto.questionText,
      englishQuestionText,
      mediaType: dto.mediaType ?? 'none',
      mediaUrls: dto.mediaUrls ?? [],
          audioUrls: dto.audioUrls ?? [],

      agroClimaticZone,
      suggestedDistricts: [],
      suggestedBlocks: [],

      remainingToday: Math.max(0, dailyLimit - dailyCount),
      dailyLimit,

      // No duplicate found — pass through for normal preview flow
      duplicate: gdbDup,
    };
  }

  private buildQuestionDocumentInput(params: {
    userId: string;
    domains: string[];
    season: string;
    cropType: string;
    agroClimaticZone: string | null;
    questionText: string;
    state: string;
    district: string;
    block: string | null;
    mediaType: MediaType;
    mediaUrls: string[] | null;
    audioUrls: string[] | null;
    deviceInfo?: Record<string, unknown> | null;
    status: QuestionStatus;
    submittedAt: Date;
    embedding: number[] | null;
    isAnveshan?: boolean;
    submissionLocation?: SubmissionLocation;
    rejectionReason?: string | null;
    isDuplicate?: boolean;
    duplicateOfId?: string | null;
  }): Partial<Question> {
    return {
      userId: params.userId,
      questionText: params.questionText,
      status: params.status,
      submittedAt: params.submittedAt,
      context: {
        domains: params.domains,
        season: params.season,
        cropType: params.cropType,
        agroClimaticZone: params.agroClimaticZone,
      },
      location: {
        state: params.state,
        district: params.district,
        block: params.block,
        captured: params.submissionLocation ?? null,
      },
      media: {
        type: params.mediaType,
        urls: params.mediaUrls,
        audioUrls: params.audioUrls,
      },
      review: {
        reviewerId: null,
        reviewedAt: null,
        approvalReason: null,
        heldReason: null,
        rejectionReason: params.rejectionReason ?? null,
      },
      duplicate: {
        isDuplicate: Boolean(params.isDuplicate),
        ofId: params.duplicateOfId ?? null,
      },
      embedding: params.embedding,
      deviceInfo: params.deviceInfo ?? null,
      ...(params.isAnveshan !== undefined ? { isAnveshan: params.isAnveshan } : {}),
    };
  }

  async getTotalSubmittedCount(userId: string): Promise<number> {
  return this.questionRepo.count({ where: { userId } });
}
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Derives the agricultural season from a 0-indexed month number (JavaScript convention).
 * India-centric calendar:
 *   Kharif  — June through October  (months 5–9)
 *   Rabi    — November through March (months 10, 11, 0, 1, 2)
 *   Zaid    — April through May       (months 3, 4)
 * Pre/Post-Kharif and Pre-Rabi are used as sub-seasons around the main windows.
 */

function deriveSeasonFromMonth(month: number): Season {
  if (month >= 5 && month <= 9)  return Season.KHARIF;   // Jun–Oct  (sown Jun, harvested Oct–Nov)
  if (month === 10 || month === 11 || month >= 0 && month <= 2) return Season.RABI; // Nov–Mar
  if (month === 3 || month === 4) return Season.ZAID;    // Apr–May
  return Season.RABI; // fallback (never reached with valid 0–11 input)
}

