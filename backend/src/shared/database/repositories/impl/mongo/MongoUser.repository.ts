import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { MongoRepository } from "../../../abstractions/mongo.repository";
import { IUserRepository } from "../../IUser.repository";
// import { User } from "../../../entities";
// import { Question } from "../../../entities";
// import { Wallet } from "../../../entities";
import {
  QuestionStatus,
  UserCategory,
  VerificationStatus,
} from "../../../../classes/enums";
import type {
  LeaderboardEntry,
  UserActivityAnalytics,
} from "../../IUser.repository";
import { UserRole } from "../../../../classes/enums";
import {
  TransactionSource,
  TransactionType,
  TransactionStatus,
} from "../../../../classes/enums";
import { User } from "@/shared/database/mongodb/schemas/user.schema";
import { Question } from "@/shared/database/mongodb/schemas/question.schema";
import { Wallet } from "@/shared/database/mongodb/schemas/wallet.schema";
@Injectable()
export class MongoUserRepository
  extends MongoRepository<User>
  implements IUserRepository
{
  constructor(
    @InjectModel("User") protected readonly _model: Model<User>,
    @InjectModel("Question") private readonly _questionModel: Model<Question>,
    @InjectModel("Wallet") private readonly _walletModel: Model<Wallet>,
  ) {
    super(_model);
  }

  async findByMobile(mobileNumber: string): Promise<User | null> {
    return this._model
      .findOne({ mobileNumber } as Record<string, unknown>)
      .exec() as Promise<User | null>;
  }

  async findByUsername(username: string): Promise<User | null> {
    return this._model
      .findOne({ username } as Record<string, unknown>)
      .exec() as Promise<User | null>;
  }

  /**
   * Bulk lookup users by ObjectId hex strings. Invalid ids (not 24 chars, or
   * not parseable as ObjectId) are filtered out before the query so the
   * `$in` doesn't throw. Returns only `id / name / username` — enough for
   * list-table display enrichment without pulling the whole user document
   * (sensitive fields, otpHash, profileData, etc.).
   *
   * Accepts a mixed array of strings and `Types.ObjectId` instances; each
   * value is coerced to its 24-char hex representation before the query so
   * callers don't have to pre-normalize.
   */
  async findByIds(
    ids: ReadonlyArray<string | Types.ObjectId | null | undefined>,
  ): Promise<Array<{ id: string; name: string; username: string | null }>> {
    const validIds = (ids ?? [])
      .map((id) =>
        id == null ? null : typeof id === "string" ? id : String(id),
      )
      .filter(
        (id): id is string =>
          typeof id === "string" &&
          id.length === 24 &&
          Types.ObjectId.isValid(id),
      )
      .map((id) => new Types.ObjectId(id));

    if (validIds.length === 0) return [];

    const docs = await this._model
      .find(
        { _id: { $in: validIds } } as Record<string, unknown>,
        { _id: 1, name: 1, username: 1 } as Record<string, unknown>,
      )
      .exec();

    return docs.map((d) => {
      const raw = d as unknown as Record<string, unknown>;
      return {
        id: String(raw._id),
        name: (raw.name as string) ?? "",
        username: (raw.username as string | null) ?? null,
      };
    });
  }

  async updateOtpHash(mobileNumber: string, hash: string): Promise<void> {
    await this._model
      .updateOne({ mobileNumber, isDeleted: { $ne: true } } as Record<string, unknown>, {
        $set: { 'auth.smsOtp.hash': hash },
      })
      .exec();
  }

  async clearOtpHash(mobileNumber: string): Promise<void> {
    await this._model
      .updateOne({ mobileNumber, isDeleted: { $ne: true } } as Record<string, unknown>, {
        $unset: { 'auth.smsOtp.hash': 1 },
      })
      .exec();
  }

  async findWithWallet(
    userId: string,
  ): Promise<(User & { wallet?: Wallet }) | null> {
    if (!Types.ObjectId.isValid(userId)) return null;
    const user = await this._model.findById(userId).exec();
    if (!user) return null;

    const wallet = await this._walletModel
      .findOne({ userId } as Record<string, unknown>)
      .exec();

    const u = user as unknown as Record<string, unknown>;
    const result = {
      ...u,
      id: String(u._id),
      _id: undefined,
      wallet: wallet ?? undefined,
    };
    return result as unknown as User & { wallet?: Wallet };
  }

  // async getLeaderboard(opts: {
  //   limit?: number;
  //   skip?: number;
  //   state?: string;
  //   category?: UserCategory;
  // }): Promise<LeaderboardEntry[]> {
  //   const { limit = 20, skip = 0, state, category } = opts;

  //   // Build user-set filter (state and/or category)
  //   const userFilter: Record<string, unknown> = {};
  //   if (state) userFilter.state = state;
  //   if (category) userFilter.category = category;

  //   // Step 1: resolve eligible user IDs (avoids running aggregation over the entire collection)
  //   let eligibleUserIds: string[] | null = null;
  //   if (Object.keys(userFilter).length > 0) {
  //     const eligibleUsers = await this._model
  //       .find(userFilter as Record<string, unknown>, { _id: 1 } as Record<string, unknown>)
  //       .exec();
  //     eligibleUserIds = eligibleUsers.map((u) => String((u as unknown as Record<string, unknown>)._id));
  //     if (eligibleUserIds.length === 0) return []; // no matching users — empty leaderboard
  //   }

  //   // Step 2: count approved questions per user, ranked correctly
  //   const matchStage: Record<string, unknown> = { status: QuestionStatus.APPROVED };
  //   if (eligibleUserIds !== null) matchStage.userId = { $in: eligibleUserIds };

  //   const rankedCounts = await this._questionModel
  //     .aggregate([
  //       { $match: matchStage },
  //       { $group: { _id: '$userId', approvedCount: { $sum: 1 } } },
  //       { $sort: { approvedCount: -1 } },
  //       { $skip: skip },
  //       { $limit: limit },
  //     ])
  //     .exec();

  //   if (rankedCounts.length === 0) return [];

  //   // Step 3: hydrate user details for the ranked user IDs
  //   const rankedUserIds = rankedCounts.map((r) => r._id as string);
  //   const userDocs = await this._model
  //     .find({ _id: { $in: rankedUserIds.map((id) => new Types.ObjectId(id)) } } as Record<string, unknown>)
  //     .exec();

  //   const userMap = new Map<string, Record<string, unknown>>();
  //   for (const doc of userDocs) {
  //     const d = doc as unknown as Record<string, unknown>;
  //     userMap.set(String(d._id), d);
  //   }

  //   // Step 4: assemble leaderboard entries preserving aggregation order
  //   const result: LeaderboardEntry[] = [];
  //   for (const row of rankedCounts) {
  //     const userId = row._id as string;
  //     const doc = userMap.get(userId);
  //     if (!doc) continue; // user deleted after aggregation
  //     result.push({
  //       id: userId,
  //       username: (doc.username as string | null) ?? null,
  //       name: doc.name as string,
  //       mobileNumber: doc.mobileNumber as string,
  //       profilePicUrl: (doc.profilePicUrl as string) ?? null,
  //       crops: (doc.crops as string[]) ?? [],
  //       approvedCount: row.approvedCount,
  //     });
  //   }

  //   return result;
  // }

  //   async getLeaderboard(opts: {
  //   limit: number;
  //   offset: number;
  //   state?: string;
  //   category?: UserCategory;
  // }): Promise<{
  //   entries: LeaderboardEntry[];
  //   total: number;
  // }> {
  //   const {
  //     limit,
  //     offset,
  //     state,
  //     category,
  //   } = opts;

  //   const userFilter: Record<string, unknown> = {
  //     role: UserRole.USER,
  //      verificationStatus: VerificationStatus.VERIFIED,
  //   };

  //   if (state) {
  //     userFilter.state = state;
  //   }

  //   if (category) {
  //     userFilter.category = category;
  //   }

  //   const result = await this._model.aggregate([
  //     // --------------------------------------------------
  //     // 1. Only eligible users
  //     // --------------------------------------------------
  //     {
  //       $match: userFilter,
  //     },

  //     // --------------------------------------------------
  //     // 2. Count approved questions
  //     // --------------------------------------------------
  //     {
  //       $lookup: {
  //         from: 'questions',
  //         let: {
  //           userId: {
  //             $toString: '$_id',
  //           },
  //         },
  //         pipeline: [
  //           {
  //             $match: {
  //               $expr: {
  //                 $and: [
  //                   {
  //                     $eq: [
  //                       '$userId',
  //                       '$$userId',
  //                     ],
  //                   },
  //                   {
  //                     $eq: [
  //                       '$status',
  //                       QuestionStatus.APPROVED,
  //                     ],
  //                   },
  //                 ],
  //               },
  //             },
  //           },
  //           {
  //             $count: 'count',
  //           },
  //         ],
  //         as: 'questionStats',
  //       },
  //     },

  //     {
  //       $addFields: {
  //         totalQuestions: {
  //           $ifNull: [
  //             {
  //               $arrayElemAt: [
  //                 '$questionStats.count',
  //                 0,
  //               ],
  //             },
  //             0,
  //           ],
  //         },
  //       },
  //     },

  //     // --------------------------------------------------
  //     // 3. Find user's wallet
  //     // --------------------------------------------------
  //     {
  //       $lookup: {
  //         from: 'wallets',
  //         let: {
  //           userId: {
  //             $toString: '$_id',
  //           },
  //         },
  //         pipeline: [
  //           {
  //             $match: {
  //               $expr: {
  //                 $eq: [
  //                   '$userId',
  //                   '$$userId',
  //                 ],
  //               },
  //             },
  //           },
  //           {
  //             $project: {
  //               _id: 1,
  //             },
  //           },
  //         ],
  //         as: 'wallets',
  //       },
  //     },

  //     // --------------------------------------------------
  //     // 4. Find completed reward transactions
  //     // --------------------------------------------------
  //     {
  //       $lookup: {
  //         from: 'transactions',
  //         let: {
  //           walletIds: {
  //             $map: {
  //               input: '$wallets',
  //               as: 'wallet',
  //               in: {
  //                 $toString: '$$wallet._id',
  //               },
  //             },
  //           },
  //         },
  //         pipeline: [
  //           {
  //             $match: {
  //               $expr: {
  //                 $and: [
  //                   {
  //                     $in: [
  //                       '$walletId',
  //                       '$$walletIds',
  //                     ],
  //                   },
  //                   {
  //                     $eq: [
  //                       '$type',
  //                       TransactionType.CREDIT,
  //                     ],
  //                   },
  //                   {
  //                     $eq: [
  //                       '$source',
  //                       TransactionSource.REWARD,
  //                     ],
  //                   },
  //                   {
  //                     $eq: [
  //                       '$status',
  //                       TransactionStatus.COMPLETED,
  //                     ],
  //                   },
  //                 ],
  //               },
  //             },
  //           },
  //           {
  //             $group: {
  //               _id: null,
  //               total: {
  //                 $sum: '$amount',
  //               },
  //             },
  //           },
  //         ],
  //         as: 'earnedStats',
  //       },
  //     },

  //     // --------------------------------------------------
  //     // 5. Calculate total earned
  //     // --------------------------------------------------
  //     {
  //       $addFields: {
  //         totalEarned: {
  //           $ifNull: [
  //             {
  //               $arrayElemAt: [
  //                 '$earnedStats.total',
  //                 0,
  //               ],
  //             },
  //             0,
  //           ],
  //         },
  //       },
  //     },

  //     // --------------------------------------------------
  //     // IMPORTANT:
  //     // DO NOT filter totalQuestions > 0 here.
  //     //
  //     // Leaderboard is based on money earned.
  //     // --------------------------------------------------

  //     // --------------------------------------------------
  //     // 6. Sort BEFORE pagination
  //     // --------------------------------------------------
  //     {
  //       $sort: {
  //         totalEarned: -1,
  //         totalQuestions: -1,
  //         _id: 1,
  //       },
  //     },

  //     // --------------------------------------------------
  //     // 7. Get total number of users
  //     // --------------------------------------------------
  //     {
  //       $facet: {
  //         entries: [
  //           {
  //             $skip: offset,
  //           },
  //           {
  //             $limit: limit,
  //           },
  //           {
  //             $project: {
  //               _id: 0,
  //               id: {
  //                 $toString: '$_id',
  //               },
  //               name: 1,
  //               totalEarned: 1,
  //               totalQuestions: 1,
  //             },
  //           },
  //         ],

  //         total: [
  //           {
  //             $count: 'count',
  //           },
  //         ],
  //       },
  //     },
  //   ]).exec();

  //   const facetResult = result[0] ?? {
  //     entries: [],
  //     total: [],
  //   };

  //   const entries = (
  //     facetResult.entries ?? []
  //   ) as LeaderboardEntry[];

  //   const total =
  //     facetResult.total?.[0]?.count ?? 0;

  //     console.log("Enteries", entries);

  //   return {
  //     entries,
  //     total,
  //   };
  // }

  private eligibleUsersFilter(extra: Record<string, unknown> = {}) {
  return {
    role: UserRole.USER,
    'moderation.verificationStatus': VerificationStatus.VERIFIED,
    isDeleted: { $ne: true }, // deleted users never appear and never count
    ...extra,
  };
}

// Adds `totalQuestions` = approved + moved_to_final questions, ignoring deleted questions
private approvedQuestionCountStages(): any[] {
  return [
    {
      $lookup: {
        from: "questions",
        let: { uid: { $toString: "$_id" } },
        pipeline: [
          {
            $match: {
              $expr: { $eq: ["$userId", "$$uid"] },
              status: { $in: [QuestionStatus.APPROVED, QuestionStatus.MOVED_TO_FINAL] },
              isDeleted: { $ne: true },
            },
          },
          { $count: "n" },
        ],
        as: "q",
      },
    },
    { $addFields: { totalQuestions: { $ifNull: [{ $arrayElemAt: ["$q.n", 0] }, 0] } } },
  ];
}

  // async getLeaderboard(opts: {
  //   limit: number;
  //   offset: number;
  //   state?: string;
  //   category?: UserCategory;
  // }): Promise<{
  //   entries: LeaderboardEntry[];
  //   total: number;
  // }> {
  //   const { limit, offset, state, category } = opts;

  //   const userFilter: Record<string, unknown> = {
  //     role: UserRole.USER,
  //     verificationStatus: VerificationStatus.VERIFIED,
  //     isDeleted: { $ne: true },
  //   };

  //   if (state) {
  //     userFilter.state = state;
  //   }

  //   if (category) {
  //     userFilter.category = category;
  //   }

  //   const result = await this._model
  //     .aggregate([
  //       // --------------------------------------------------
  //       // 1. Only eligible users
  //       // --------------------------------------------------
  //       {
  //         $match: userFilter,
  //       },

  //       // --------------------------------------------------
  //       // 2. Count approved questions
  //       // --------------------------------------------------
  //       {
  //         $lookup: {
  //           from: "questions",
  //           let: {
  //             userId: {
  //               $toString: "$_id",
  //             },
  //           },
  //           pipeline: [
  //             {
  //               $match: {
  //                 $expr: {
  //                   $eq: ["$userId", "$$userId"],
  //                 },
  //                 isDeleted: { $ne: true },
  //               },
  //             },
  //             {
  //               $match: {
  //                 status: {
  //                   $in: [
  //                     QuestionStatus.APPROVED,
  //                     QuestionStatus.MOVED_TO_FINAL,
  //                   ],
  //                 },
  //                 isDeleted: { $ne: true },
  //               },
  //             },
  //             {
  //               $group: {
  //                 _id: null,
  //                 countOfApproved: {
  //                   $sum: 1,
  //                 },
  //               },
  //             },
  //             {
  //               $project: {
  //                 _id: 0,
  //                 countOfApproved: 1,
  //               },
  //             },
  //           ],
  //           as: "questionStats",
  //         },
  //       },

  //       // --------------------------------------------------
  //       // 3. Ensure questionStats always exists
  //       // --------------------------------------------------
  //       {
  //         $addFields: {
  //           questionStats: {
  //             $ifNull: [
  //               {
  //                 $arrayElemAt: ["$questionStats", 0],
  //               },
  //               {
  //                 countOfApproved: 0,
  //               },
  //             ],
  //           },
  //         },
  //       },

  //       {
  //         $lookup: {
  //           from: "wallets",
  //           let: { userId: { $toString: "$_id" } },
  //           pipeline: [
  //             {
  //               $match: {
  //                 $expr: { $eq: ["$userId", "$$userId"] },
  //                 isDeleted: { $ne: true },
  //               },
  //             },
  //             {
  //               $lookup: {
  //                 from: "transactions",
  //                 let: { walletId: { $toString: "$_id" } },
  //                 pipeline: [
  //                   {
  //                     $match: {
  //                       $expr: { $eq: ["$walletId", "$$walletId"] },
  //                       type: TransactionType.CREDIT,
  //                       source: TransactionSource.REWARD,
  //                       status: TransactionStatus.COMPLETED,
  //                       isDeleted: { $ne: true },
  //                     },
  //                   },
  //                   { $group: { _id: null, total: { $sum: "$amount" } } },
  //                 ],
  //                 as: "earned",
  //               },
  //             },
  //             {
  //               $project: {
  //                 _id: 0,
  //                 earned: {
  //                   $ifNull: [{ $arrayElemAt: ["$earned.total", 0] }, 0],
  //                 },
  //               },
  //             },
  //           ],
  //           as: "walletStats",
  //         },
  //       },

  //       // --------------------------------------------------
  //       // 5. Ensure walletStats always exists
  //       // --------------------------------------------------
  //       {
  //         $addFields: {
  //           walletStats: {
  //             $ifNull: [
  //               {
  //                 $arrayElemAt: ["$walletStats", 0],
  //               },
  //               {
  //                 balance: 0,
  //               },
  //             ],
  //           },
  //         },
  //       },

  //       // --------------------------------------------------
  //       // 6. Prepare leaderboard fields
  //       // --------------------------------------------------
  //       {
  //         $project: {
  //           _id: 1,
  //           name: 1,
  //           totalEarned: "$walletStats.balance",
  //           totalQuestions: "$questionStats.countOfApproved",
  //         },
  //       },

  //       // --------------------------------------------------
  //       // 7. Sort BEFORE pagination
  //       // --------------------------------------------------
  //       {
  //         $sort: {
  //           totalEarned: -1,
  //           totalQuestions: -1,
  //           _id: 1,
  //         },
  //       },

  //       // --------------------------------------------------
  //       // 8. Pagination and total count
  //       // --------------------------------------------------
  //       {
  //         $facet: {
  //           entries: [
  //             {
  //               $skip: offset,
  //             },
  //             {
  //               $limit: limit,
  //             },
  //             {
  //               $project: {
  //                 _id: 0,
  //                 id: {
  //                   $toString: "$_id",
  //                 },
  //                 name: 1,
  //                 totalEarned: 1,
  //                 totalQuestions: 1,
  //               },
  //             },
  //           ],
  //           total: [
  //             {
  //               $count: "count",
  //             },
  //           ],
  //         },
  //       },
  //     ])
  //     .exec();

  //   const facetResult = result[0] ?? {
  //     entries: [],
  //     total: [],
  //   };

  //   const entries = (facetResult.entries ?? []) as LeaderboardEntry[];

  //   const total = facetResult.total?.[0]?.count ?? 0;

  //   return {
  //     entries,
  //     total,
  //   };
  // }

  async getLeaderboard(opts: {
  limit: number;
  offset: number;
  state?: string;
  category?: UserCategory;
}): Promise<{ entries: LeaderboardEntry[]; total: number; totalApprovedQuestions:number }> {
  const { limit, offset, state, category } = opts;

  const userFilter = this.eligibleUsersFilter({
    ...(state ? { 'location.state': state } : {}),
    ...(category ? { category } : {}),
  });

  const result = await this._model
    .aggregate([
      { $match: userFilter },
      ...this.approvedQuestionCountStages(),
      // Most approved questions first; _id ascending breaks ties
      { $sort: { totalQuestions: -1, _id: 1 } },
      {
        $facet: {
          entries: [
            { $skip: offset },
            { $limit: limit },
            {
              $project: {
                _id: 0,
                id: { $toString: "$_id" },
                name: 1,
                totalQuestions: 1,
              },
            },
          ],
          total: [{ $count: "count" }],
          approved: [{ $group: { _id: null, sum: { $sum: "$totalQuestions" } } }],
        },
      },
    ])
    .exec();

  const facet = result[0] ?? { entries: [], total: [], approved: [] };
  return {
    entries: (facet.entries ?? []) as LeaderboardEntry[],
    total: facet.total?.[0]?.count ?? 0,
    totalApprovedQuestions: facet.approved?.[0]?.sum ?? 0,
  };
}


  async getApprovedQuestionCount(userId: string): Promise<number> {
    const result = await this._questionModel
      .aggregate([
        { $match: { userId, status: QuestionStatus.APPROVED } },
        { $count: "approvedCount" },
      ])
      .exec();
    return result[0]?.approvedCount ?? 0;
  }

  // async getLeaderboardRank(opts: {
  //   userId: string;
  //   state?: string;
  //   category?: UserCategory;
  // }): Promise<number | null> {
  //   const { userId, state, category } = opts;

  //   const userFilter: Record<string, unknown> = {
  //     role: UserRole.USER,
  //     verificationStatus: VerificationStatus.VERIFIED,
  //   };

  //   if (state) {
  //     userFilter.state = state;
  //   }

  //   if (category) {
  //     userFilter.category = category;
  //   }

  //   const result = await this._model
  //     .aggregate([
  //       // --------------------------------------------------
  //       // 1. Eligible users
  //       // --------------------------------------------------
  //       {
  //         $match: userFilter,
  //       },

  //       // --------------------------------------------------
  //       // 2. Count approved questions
  //       // --------------------------------------------------
  //       {
  //         $lookup: {
  //           from: "questions",
  //           let: {
  //             userId: {
  //               $toString: "$_id",
  //             },
  //           },
  //           pipeline: [
  //             {
  //               $match: {
  //                 $expr: {
  //                   $and: [
  //                     {
  //                       $eq: ["$userId", "$$userId"],
  //                     },
  //                     {
  //                       $eq: ["$status", QuestionStatus.APPROVED],
  //                     },
  //                   ],
  //                 },
  //               },
  //             },
  //             {
  //               $count: "count",
  //             },
  //           ],
  //           as: "questionStats",
  //         },
  //       },

  //       {
  //         $addFields: {
  //           totalQuestions: {
  //             $ifNull: [
  //               {
  //                 $arrayElemAt: ["$questionStats.count", 0],
  //               },
  //               0,
  //             ],
  //           },
  //         },
  //       },

  //       // --------------------------------------------------
  //       // 3. Find user's wallet
  //       // --------------------------------------------------
  //       {
  //         $lookup: {
  //           from: "wallets",
  //           let: {
  //             userId: {
  //               $toString: "$_id",
  //             },
  //           },
  //           pipeline: [
  //             {
  //               $match: {
  //                 $expr: {
  //                   $eq: ["$userId", "$$userId"],
  //                 },
  //               },
  //             },
  //             {
  //               $project: {
  //                 _id: 1,
  //               },
  //             },
  //           ],
  //           as: "wallets",
  //         },
  //       },

  //       // --------------------------------------------------
  //       // 4. Find reward transactions
  //       // --------------------------------------------------
  //       {
  //         $lookup: {
  //           from: "transactions",
  //           let: {
  //             walletIds: {
  //               $map: {
  //                 input: "$wallets",
  //                 as: "wallet",
  //                 in: {
  //                   $toString: "$$wallet._id",
  //                 },
  //               },
  //             },
  //           },
  //           pipeline: [
  //             {
  //               $match: {
  //                 $expr: {
  //                   $and: [
  //                     {
  //                       $in: ["$walletId", "$$walletIds"],
  //                     },
  //                     {
  //                       $eq: ["$type", TransactionType.CREDIT],
  //                     },
  //                     {
  //                       $eq: ["$source", TransactionSource.REWARD],
  //                     },
  //                     {
  //                       $eq: ["$status", TransactionStatus.COMPLETED],
  //                     },
  //                   ],
  //                 },
  //               },
  //             },
  //             {
  //               $group: {
  //                 _id: null,
  //                 total: {
  //                   $sum: "$amount",
  //                 },
  //               },
  //             },
  //           ],
  //           as: "earnedStats",
  //         },
  //       },

  //       // --------------------------------------------------
  //       // 5. Calculate total earned
  //       // --------------------------------------------------
  //       {
  //         $addFields: {
  //           totalEarned: {
  //             $ifNull: [
  //               {
  //                 $arrayElemAt: ["$earnedStats.total", 0],
  //               },
  //               0,
  //             ],
  //           },
  //         },
  //       },

  //       // --------------------------------------------------
  //       // 6. Sort exactly like leaderboard
  //       // --------------------------------------------------
  //       {
  //         $sort: {
  //           totalEarned: -1,
  //           totalQuestions: -1,
  //           _id: 1,
  //         },
  //       },

  //       // --------------------------------------------------
  //       // 7. Find current user's position
  //       // --------------------------------------------------
  //       {
  //         $group: {
  //           _id: null,

  //           rankedUsers: {
  //             $push: {
  //               userId: {
  //                 $toString: "$_id",
  //               },
  //             },
  //           },
  //         },
  //       },

  //       {
  //         $project: {
  //           _id: 0,

  //           userRank: {
  //             $let: {
  //               vars: {
  //                 userIndex: {
  //                   $indexOfArray: ["$rankedUsers.userId", userId],
  //                 },
  //               },
  //               in: {
  //                 $cond: [
  //                   {
  //                     $eq: ["$$userIndex", -1],
  //                   },
  //                   null,
  //                   {
  //                     $add: ["$$userIndex", 1],
  //                   },
  //                 ],
  //               },
  //             },
  //           },
  //         },
  //       },
  //     ])
  //     .exec();

  //   return result[0]?.userRank ?? null;
  // }

  // async getLeaderboardRank(opts: {
  //   userId: string;
  //   state?: string;
  //   category?: UserCategory;
  // }): Promise<number | null> {
  //   const { userId, state, category } = opts;

  //   const userFilter: Record<string, unknown> = {
  //     role: UserRole.USER,
  //     verificationStatus: VerificationStatus.VERIFIED,
  //     isDeleted: { $ne: true },
  //   };

  //   if (state) {
  //     userFilter.state = state;
  //   }

  //   if (category) {
  //     userFilter.category = category;
  //   }

  //   const result = await this._model
  //     .aggregate([
  //       // --------------------------------------------------
  //       // 1. Eligible users
  //       // --------------------------------------------------
  //       {
  //         $match: userFilter,
  //       },

  //       // --------------------------------------------------
  //       // 2. Count eligible questions
  //       //    APPROVED + MOVED_TO_FINAL
  //       // --------------------------------------------------
  //       {
  //         $lookup: {
  //           from: "questions",
  //           let: {
  //             userId: {
  //               $toString: "$_id",
  //             },
  //           },
  //           pipeline: [
  //             {
  //               $match: {
  //                 $expr: {
  //                   $and: [
  //                     {
  //                       $eq: ["$userId", "$$userId"],
  //                     },
  //                     {
  //                       $in: [
  //                         "$status",
  //                         [
  //                           QuestionStatus.APPROVED,
  //                           QuestionStatus.MOVED_TO_FINAL,
  //                         ],
  //                       ],
  //                     },
  //                   ],
  //                 },
  //                 isDeleted: { $ne: true },
  //               },
  //             },
  //             {
  //               $count: "count",
  //             },
  //           ],
  //           as: "questionStats",
  //         },
  //       },

  //       // --------------------------------------------------
  //       // 3. Ensure totalQuestions always exists
  //       // --------------------------------------------------
  //       {
  //         $addFields: {
  //           totalQuestions: {
  //             $ifNull: [
  //               {
  //                 $arrayElemAt: ["$questionStats.count", 0],
  //               },
  //               0,
  //             ],
  //           },
  //         },
  //       },

  //       // --------------------------------------------------
  //       // 4. Find user's wallet
  //       // --------------------------------------------------
  //       // {
  //       //   $lookup: {
  //       //     from: "wallets",
  //       //     let: {
  //       //       userId: {
  //       //         $toString: "$_id",
  //       //       },
  //       //     },
  //       //     pipeline: [
  //       //       {
  //       //         $match: {
  //       //           $expr: {
  //       //             $eq: ["$userId", "$$userId"],
  //       //           },
  //       //           isDeleted: { $ne: true },
  //       //         },
  //       //       },
  //       //       {
  //       //         $project: {
  //       //           _id: 0,
  //       //           balance: 1,
  //       //         },
  //       //       },
  //       //     ],
  //       //     as: "walletStats",
  //       //   },
  //       // },

  //       {
  //         $lookup: {
  //           from: "wallets",
  //           let: { userId: { $toString: "$_id" } },
  //           pipeline: [
  //             {
  //               $match: {
  //                 $expr: { $eq: ["$userId", "$$userId"] },
  //                 isDeleted: { $ne: true },
  //               },
  //             },
  //             {
  //               $lookup: {
  //                 from: "transactions",
  //                 let: { walletId: { $toString: "$_id" } },
  //                 pipeline: [
  //                   {
  //                     $match: {
  //                       $expr: { $eq: ["$walletId", "$$walletId"] },
  //                       type: TransactionType.CREDIT,
  //                       source: TransactionSource.REWARD,
  //                       status: TransactionStatus.COMPLETED,
  //                       isDeleted: { $ne: true },
  //                     },
  //                   },
  //                   { $group: { _id: null, total: { $sum: "$amount" } } },
  //                 ],
  //                 as: "earned",
  //               },
  //             },
  //             {
  //               $project: {
  //                 _id: 0,
  //                 earned: {
  //                   $ifNull: [{ $arrayElemAt: ["$earned.total", 0] }, 0],
  //                 },
  //               },
  //             },
  //           ],
  //           as: "walletStats",
  //         },
  //       },

  //       // --------------------------------------------------
  //       // 5. Calculate total earned
  //       // --------------------------------------------------
  //       {
  //         $addFields: {
  //           totalEarned: {
  //             $ifNull: [
  //               {
  //                 $arrayElemAt: ["$walletStats.balance", 0],
  //               },
  //               0,
  //             ],
  //           },
  //         },
  //       },

  //       // --------------------------------------------------
  //       // 6. Sort EXACTLY like getLeaderboard()
  //       // --------------------------------------------------
  //       {
  //         $sort: {
  //           totalEarned: -1,
  //           totalQuestions: -1,
  //           _id: 1,
  //         },
  //       },

  //       // --------------------------------------------------
  //       // 7. Find current user's position
  //       // --------------------------------------------------
  //       {
  //         $group: {
  //           _id: null,
  //           rankedUsers: {
  //             $push: {
  //               userId: {
  //                 $toString: "$_id",
  //               },
  //             },
  //           },
  //         },
  //       },

  //       // --------------------------------------------------
  //       // 8. Convert index to 1-based rank
  //       // --------------------------------------------------
  //       {
  //         $project: {
  //           _id: 0,
  //           userRank: {
  //             $let: {
  //               vars: {
  //                 userIndex: {
  //                   $indexOfArray: ["$rankedUsers.userId", userId],
  //                 },
  //               },
  //               in: {
  //                 $cond: [
  //                   {
  //                     $eq: ["$$userIndex", -1],
  //                   },
  //                   null,
  //                   {
  //                     $add: ["$$userIndex", 1],
  //                   },
  //                 ],
  //               },
  //             },
  //           },
  //         },
  //       },
  //     ])
  //     .exec();

  //   return result[0]?.userRank ?? null;
  // }


  async getLeaderboardRank(opts: {
  userId: string;
  state?: string;
  category?: UserCategory;
}): Promise<{ rank: number; totalQuestions: number } | null> {
  const { userId, state, category } = opts;
  if (!Types.ObjectId.isValid(userId)) return null;

  // Same eligibility rules as getLeaderboard(): deleted users are never ranked
  const eligible = this.eligibleUsersFilter({
    ...(state ? { 'location.state': state } : {}),
    ...(category ? { category } : {}),
  });

  // 1. Is this user eligible, and how many approved questions do they have?
  const [me] = await this._model
    .aggregate([
      { $match: { ...eligible, _id: new Types.ObjectId(userId) } },
      ...this.approvedQuestionCountStages(),
      { $project: { _id: 1, totalQuestions: 1 } },
    ])
    .exec();
  if (!me) return null; // not eligible (or deleted) => no rank

  // 2. Count eligible users ranked ahead of them, using the same order as the list:
  //    more approved questions first, then lower _id
  const [ahead] = await this._model
    .aggregate([
      { $match: eligible },
      ...this.approvedQuestionCountStages(),
      {
        $match: {
          $or: [
            { totalQuestions: { $gt: me.totalQuestions } },
            { totalQuestions: me.totalQuestions, _id: { $lt: me._id } },
          ],
        },
      },
      { $count: "n" },
    ])
    .exec();

  return { rank: (ahead?.n ?? 0) + 1, totalQuestions: me.totalQuestions };
}

  async getVerificationStats(userFilter?: Record<string, unknown>) {
    const [result] = await this._model
      .aggregate([
        ...(userFilter ? [{ $match: userFilter }] : []),
        {
          $group: {
            _id: null,

            total: {
              $sum: 1,
            },

            verified: {
              $sum: {
                $cond: [
                  {
                    $eq: ["$moderation.verificationStatus", VerificationStatus.VERIFIED],
                  },
                  1,
                  0,
                ],
              },
            },

            pending: {
              $sum: {
                $cond: [
                  {
                    $eq: ["$moderation.verificationStatus", VerificationStatus.PENDING],
                  },
                  1,
                  0,
                ],
              },
            },

            suspended: {
              $sum: {
                $cond: [
                  {
                    $eq: ["$moderation.verificationStatus", VerificationStatus.SUSPENDED],
                  },
                  1,
                  0,
                ],
              },
            },

            banned: {
              $sum: {
                $cond: [
                  {
                    $eq: ["$moderation.verificationStatus", VerificationStatus.BANNED],
                  },
                  1,
                  0,
                ],
              },
            },
          },
        },
      ])
      .exec();

    return {
      total: result?.total ?? 0,
      verified: result?.verified ?? 0,
      pending: result?.pending ?? 0,
      suspended: result?.suspended ?? 0,
      banned: result?.banned ?? 0,
    };
  }

  async countByFilter(filter: Record<string, unknown>): Promise<number> {
    return this._model.countDocuments(filter).exec();
  }

  async countCreatedBetween(from: Date, to: Date, userFilter?: Record<string, unknown>): Promise<number> {
    return this._model.countDocuments({
      ...userFilter,
      createdAt: {
        $gte: from,
        $lte: to,
      },
    });
  }

  async getRoleDistribution(userFilter?: Record<string, unknown>): Promise<
    Array<{ role: UserRole; count: number }>
  > {
    const rows = await this._model
      .aggregate([
        ...(userFilter ? [{ $match: userFilter }] : []),
        {
          $group: {
            _id: "$role",
            count: {
              $sum: 1,
            },
          },
        },
        {
          $sort: {
            count: -1,
          },
        },
      ])
      .exec();

    return rows
      .filter((row) => row._id != null)
      .map((row) => ({
        role: row._id as UserRole,
        count: row.count,
      }));
  }

  async getCategoryDistribution(userFilter?: Record<string, unknown>): Promise<
    Array<{ category: UserCategory; count: number }>
  > {
    const rows = await this._model
      .aggregate([
        {
          $match: {
            ...userFilter,
            category: {
              $ne: null,
            },
          },
        },
        {
          $group: {
            _id: "$category",
            count: {
              $sum: 1,
            },
          },
        },
        {
          $sort: {
            count: -1,
          },
        },
      ])
      .exec();

    return rows.map((row) => ({
      category: row._id as UserCategory,
      count: row.count,
    }));
  }

  async getDailySignupsSince(from: Date, userFilter?: Record<string, unknown>): Promise<
    Array<{
      date: string;
      signups: number;
    }>
  > {
    const rows = await this._model
      .aggregate([
        {
          $match: {
            ...userFilter,
            createdAt: {
              $gte: from,
            },
          },
        },
        {
          $group: {
            _id: {
              $dateToString: {
                format: "%Y-%m-%d",
                date: "$createdAt",
              },
            },
            signups: {
              $sum: 1,
            },
          },
        },
        {
          $sort: {
            _id: 1,
          },
        },
      ])
      .exec();

    return rows.map((row) => ({
      date: row._id,
      signups: row.signups,
    }));
  }

  async getActivityAnalytics(opts: {
    from: Date;
    to: Date;
    mauFrom: Date;
    todayStart: Date;
    state?: string;
    userFilter?: Record<string, unknown>;
  }): Promise<UserActivityAnalytics> {
    const { from, to, mauFrom, todayStart, state, userFilter } = opts;
    const createdInRange = { createdAt: { $gte: from, $lte: to } };
    const loggedInRange = { "auth.lastLoginAt": { $gte: from, $lte: to } };
    const count = [{ $count: "n" }];

    const [result] = await this._model
      .aggregate([
        ...(userFilter ? [{ $match: userFilter }] : []),
        ...(state ? [{ $match: { "location.state": state } }] : []),
        {
          $facet: {
            newUsers: [{ $match: createdInRange }, ...count],
            newVerified: [
              {
                $match: {
                  ...createdInRange,
                  "moderation.verificationStatus": VerificationStatus.VERIFIED,
                },
              },
              ...count,
            ],
            newPending: [
              {
                $match: {
                  ...createdInRange,
                  "moderation.verificationStatus": {
                    $in: [
                      VerificationStatus.PENDING,
                      VerificationStatus.MANUAL_REVIEW,
                    ],
                  },
                },
              },
              ...count,
            ],
            activeUsers: [{ $match: loggedInRange }, ...count],
            mau: [{ $match: { "auth.lastLoginAt": { $gte: mauFrom } } }, ...count],
            dau: [{ $match: { "auth.lastLoginAt": { $gte: todayStart } } }, ...count],
            signupTrend: [
              { $match: createdInRange },
              {
                $group: {
                  _id: {
                    $dateToString: { format: "%Y-%m-%d", date: "$createdAt" },
                  },
                  signups: { $sum: 1 },
                },
              },
              { $sort: { _id: 1 } },
            ],
            loginTrend: [
              { $match: loggedInRange },
              {
                $group: {
                  _id: {
                    $dateToString: { format: "%Y-%m-%d", date: "$auth.lastLoginAt" },
                  },
                  dau: { $sum: 1 },
                },
              },
              { $sort: { _id: 1 } },
            ],
            stateBreakdown: [
              { $match: { "location.state": { $nin: [null, ""] } } },
              { $group: { _id: "$location.state", count: { $sum: 1 } } },
              { $sort: { count: -1 } },
            ],
            districtBreakdown: [
              { $match: { "location.district": { $nin: [null, ""] } } },
              {
                $group: {
                  _id: { district: "$location.district", state: "$location.state" },
                  count: { $sum: 1 },
                },
              },
              { $sort: { count: -1 } },
              { $limit: 50 },
            ],
          },
        },
      ])
      .exec();

    const n = (rows?: Array<{ n: number }>) => rows?.[0]?.n ?? 0;

    return {
      newUsers: n(result?.newUsers),
      newVerified: n(result?.newVerified),
      newPending: n(result?.newPending),
      activeUsers: n(result?.activeUsers),
      mau: n(result?.mau),
      dau: n(result?.dau),
      signupTrend: (result?.signupTrend ?? []).map(
        (r: { _id: string; signups: number }) => ({
          date: r._id,
          signups: r.signups,
        }),
      ),
      loginTrend: (result?.loginTrend ?? []).map(
        (r: { _id: string; dau: number }) => ({ date: r._id, dau: r.dau }),
      ),
      stateBreakdown: (result?.stateBreakdown ?? []).map(
        (r: { _id: string; count: number }) => ({
          state: r._id,
          count: r.count,
        }),
      ),
      districtBreakdown: (result?.districtBreakdown ?? []).map(
        (r: { _id: { district: string; state: string }; count: number }) => ({
          district: r._id.district,
          state: r._id.state,
          count: r.count,
        }),
      ),
    };
  }

  async findForExport(filters: {
    from: Date;
    to: Date;
    state?: string;
  }): Promise<Record<string, unknown>[]> {
    const { from, to, state } = filters;
    return this._model
      .aggregate([
        {
          $match: {
            createdAt: { $gte: from, $lte: to },
            ...(state ? { "location.state": state } : {}),
          },
        },
        { $sort: { createdAt: -1 } },
        {
          $project: {
            _id: 0,
            id: { $toString: "$_id" },
            mobileNumber: 1,
            name: 1,
            category: 1,
            state: "$location.state",
            district: "$location.district",
            verificationStatus: "$moderation.verificationStatus",
            role: 1,
            createdAt: 1,
            lastLoginAt: "$auth.lastLoginAt",
          },
        },
      ])
      .exec();
  }
}
