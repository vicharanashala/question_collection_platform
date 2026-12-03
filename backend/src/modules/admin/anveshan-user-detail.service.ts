import { Inject, Injectable, Logger, NotFoundException } from "@nestjs/common";
import {
  IAgriEntityRepository,
  IAnveshanAnswerRepository,
  IQuestionRepository,
  IUserRepository,
  REPOSITORY_TOKENS,
} from "../../shared/database/repositories";
import { AdminService } from "./admin.service";
import { AnveshanProgressService } from "./anveshan-progress.service";
import { Types } from "mongoose";

const MAX_QUESTIONS = 500;

// Everything staff need to review one Anveshan user: profile, progress, questions with answers, and entities.
@Injectable()
export class AnveshanUserDetailService {
  constructor(
    @Inject(REPOSITORY_TOKENS.User) private readonly userRepo: IUserRepository,
    @Inject(REPOSITORY_TOKENS.Question)
    private readonly questionRepo: IQuestionRepository,
    @Inject(REPOSITORY_TOKENS.AgriEntity)
    private readonly agriEntityRepo: IAgriEntityRepository,
    @Inject(REPOSITORY_TOKENS.AnveshanAnswer)
    private readonly answerRepo: IAnveshanAnswerRepository,
    private readonly adminService: AdminService,
    private readonly progressService: AnveshanProgressService,
    private readonly logger: Logger = new Logger(
      AnveshanUserDetailService.name,
    ),
  ) {}

  // Loads the detail view data, or throws when the user does not exist or is not an Anveshan user.
  async getDetail(userId: string) {
    if (!Types.ObjectId.isValid(userId)) {
      throw new NotFoundException("Anveshan user not found");
    }
    const account = await this.userRepo.findOne({
      _id: userId,
      isDeleted: { $in: [true, false, null] },
    });

    if (!account?.isAnveshanUser)
      throw new NotFoundException("Anveshan user not found");

    const [{ user }, progressById, questions, answers, entities] =
      await Promise.all([
        this.adminService.getUserDetail(userId),
        this.progressService.getProgressForUsers([userId]),
        this.questionRepo.findAll(
          { userId },
          {
            pagination: {
              page: 1,
              limit: MAX_QUESTIONS,
              sort: { submittedAt: -1 },
            },
          },
        ),
        this.answerRepo.findAll({ userId }),
        this.agriEntityRepo.findOrderedBySubmission({
          filter: { userId },
          order: "desc",
        }),
      ]);
    const answerByQuestion = new Map(
      answers.map((answer) => [answer.questionId, answer]),
    );

    return {
      user: { ...user, isAnveshanUser: true },
      progress: progressById.get(userId) ?? null,
      questions: questions.map((question) => {
        const questionId = question._id
          ? question._id.toString()
          : String((question as unknown as { id?: string }).id ?? "");
        const answer = answerByQuestion.get(questionId);
        return {
          id: questionId,
          questionText: question.questionText,
          cropType: question.context?.cropType ?? "",
          season: question.context?.season ?? "",
          state: question.location?.state ?? "",
          district: question.location?.district ?? "",
          language: question.language,
          status: question.status,
          submittedAt: question.submittedAt,
          reviewedAt: question.review?.reviewedAt ?? null,
          rejectionReason: question.review?.rejectionReason ?? null,
          heldReason: question.review?.heldReason ?? null,
          approvalReason: question.review?.approvalReason ?? null,
          isAnswerSubmitted: question.isAnswerSubmitted,
          answer: answer
            ? {
                answer: answer.answer,
                sources: answer.sources,
                remarks: answer.remarks,
                answeredAt: answer.answeredAt,
                scorePercentage: answer.score?.percentage ?? null,
              }
            : null,
        };
      }),
      entities: entities.data,
    };
  }
}
