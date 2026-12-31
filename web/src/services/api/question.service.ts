import type {
  AnveshanAnswer,
  AnveshanAnswerQuestionsResponse,
  AnveshanAnswerScore,
  AnveshanMilestoneCounts,
  PaginatedResponse,
  Question,
  SubmitAnveshanAnswerPayload,
  SubmitAnveshanAnswerResponse,
} from '@/types'
import {
  AI_REQUEST_TIMEOUT_MS,
  invalidateCache,
  notifyProgressChanged,
  request,
} from '@/services/http'

/** When a milestone goal was started (first submission) and completed (the submission that met it), as ISO strings. */
export interface AnveshanStepTimeline {
  startedAt: string | null;
  completedAt: string | null;
}

export interface AnveshanMilestoneResponse {
  requirements: AnveshanMilestoneCounts;
  progress: AnveshanMilestoneCounts;
  /** Question and crop/weed/pest/disease goals are met, so answering is unlocked. */
  submissionsCompleted: boolean;
  /** Every goal, including answers, is met. */
  completed: boolean;
  /** The user has already shared app feedback after reaching 100%. */
  feedbackSubmitted?: boolean;
  /** Start and completion time of each goal. */
  timeline?: Record<keyof AnveshanMilestoneCounts, AnveshanStepTimeline>;
}


// ─── Questions API ─────────────────────────────────────────────────────────

export const questionApi = {
  getQuestions: (
    params = {} as Record<string, string | number | undefined>,
  ) => {
    const p = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== undefined),
    ) as Record<string, string>;
    const qs = new URLSearchParams(p).toString();
    return request<PaginatedResponse<Question>>(
      `/questions${qs ? `?${qs}` : ""}`,
    );
  },

  getQuestion: (id: string) => request<Question>(`/questions/${id}`),

  getStatusCounts: (params = {} as Record<string, string | number | undefined>) => {
    const p = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== ""),
    ) as Record<string, string>;
    const qs = new URLSearchParams(p).toString();
    return request<{
      all: number;
      pending: number;
      approved: number;
      held: number;
      rejected: number;
      duplicate: number;
    }>(`/questions/status-counts${qs ? `?${qs}` : ""}`, {}, false);
  },

  getFilterOptions: () =>
    request<{ crops: string[]; domains: string[]; languages: string[] }>(
      "/questions/filter-options",
      {},
      true,
    ),

  /** Staff only: the answer an Anveshan user submitted for this question, or null. */
  getAnveshanAnswer: (id: string) =>
    request<{ answer: AnveshanAnswer | null }>(
      `/questions/${encodeURIComponent(id)}/anveshan-answer`,
      {},
      false,
    ),

  approveQuestion: (id: string) =>
    request<{ message: string }>(
      `/questions/${id}/approve`,
      { method: "POST" },
      false,
    ).finally(() => invalidateCache("/api/questions")),

  rejectQuestion: (id: string, reason?: string) =>
    request<{ message: string }>(
      `/questions/${id}/reject`,
      {
        method: "POST",
        body: JSON.stringify({ reason }),
      },
      false,
    ).finally(() => invalidateCache("/api/questions")),

  /**
   * Analyses raw question text and returns server-derived suggestions
   * (domain(s), season, crop type, agro-climatic zone, location) used to
   * pre-fill the details step before final submission. Mirrors mobile's
   * `questionApi.preview` / `POST /questions/preview`. If the backend's
   * duplicate check matches an existing question, it saves this one as
   * REJECTED (counts against the daily limit) and returns `duplicate` —
   * the caller should not proceed to the details step in that case.
   */
  preview: (body: {
    questionText: string;
    mediaType?: "none" | "image" | "video" | "audio";
    mediaUrls?: string[];
    audioUrls?: string[];
  }) =>
    request<{
      state: string;
      district: string;
      block: string | null;
      domains: string[];
      cropType: string;
      season: string;
      agroClimaticZone: string;
      remainingToday: number;
      dailyLimit: number;
      duplicate?: {
        isDuplicate: boolean;
        matchedQuestionId: string | null;
        matchedQuestion: string | null;
        matchedAnswer: string | null;
        similarityScore: number | null;
        matchedUserName: string | null;
        questionId?: string;
      };
    }>(
      "/questions/preview",
      {
        method: "POST",
        body: JSON.stringify(body),
      },
      false,
      AI_REQUEST_TIMEOUT_MS,
    ).finally(() => invalidateCache("/api/questions")),

  /** Attaches uploaded recordings to a question that preview saved as a rejected duplicate. */
  attachAudio: (questionId: string, audioUrls: string[]) =>
    request<{ id: string; audioUrls: string[] }>(
      `/questions/${questionId}/audio`,
      {
        method: "POST",
        body: JSON.stringify({ audioUrls }),
      },
      false,
    ).finally(() => invalidateCache("/api/questions")),

  /**
   * Public-user submit. The backend derives `state`/`district`/etc. from the
   * authenticated user's profile, but on the web we send them explicitly so
   * the wizard does not have to call `/auth/me` first.
   */
  submitQuestion: (body: {
    questionText: string;
    domains: string[];
    season: string;
    cropType: string;
    state: string;
    district: string;
    block?: string;
    agroClimaticZone?: string;
    mediaType?: "none" | "image" | "video" | "audio";
    mediaUrls?: string[];
    audioUrls?: string[];
    submissionLocation?: {
      latitude: number;
      longitude: number;
      state: string;
      district: string;
      block: string;
      village: string;
    };
  }) =>
    request<{
      id: string;
      status: string;
      message: string;
      duplicate?: {
        isDuplicate: boolean;
        matchedQuestion: string | null;
        matchedAnswer: string | null;
        similarityScore: number | null;
        matchedUserName: string | null;
      };
    }>(
      "/questions",
      {
        method: "POST",
        body: JSON.stringify(body),
      },
      false,
      AI_REQUEST_TIMEOUT_MS,
    )
      .then(notifyProgressChanged)
      .finally(() => invalidateCache("/api/questions")),

  /** Daily / total submission stats for the current (public) user. */
  // getMyStats: () =>
  //   request<{
  //     dailyCount: number;
  //     remainingToday: number;
  //     totalApproved: number;
  //     dailyLimit: number;
  //     [k: string]: unknown;
  //   }>("/questions/stats/me", {}, false),

  getMyStats: () =>
    request<{
      dailyCount: number;
      remainingToday: number | null;
      totalApproved: number;
      dailyLimit: number | null;
      unlimited?: boolean;
      [k: string]: unknown;
    }>("/questions/stats/me", {}, false),

  /**
   * List the current (public) user's own questions.
   *
   * NOTE: we deliberately do NOT pass a `userId` query param here. The backend
   * already scopes `GET /questions` to `req.user.id` (taken from the JWT) for
   * non-admin callers, and the `ListQuestionsDto` has no `userId` field. With
   * the global ValidationPipe's `forbidNonWhitelisted: true`, sending
   * `userId=me` here would cause a 400 ("property userId should not exist").
   */
  listMyQuestions: (
    params: { page?: number; limit?: number; status?: string } = {},
  ) => {
    const qs = new URLSearchParams(
      Object.fromEntries(
        Object.entries(params).filter(([, v]) => v !== undefined && v !== ""),
      ) as Record<string, string>,
    ).toString();
    return request<PaginatedResponse<Question>>(
      `/questions${qs ? `?${qs}` : ""}`,
      {},
      false,
    );
  },

  getMyAnveshanMilestone: () =>
    request<AnveshanMilestoneResponse>(
      "/questions/anveshan-milestone/me",
      {},
      false,
    ),

  /** The Anveshan user's own questions they can answer, with each answer if already given. */
  getMyAnveshanAnswerQuestions: () =>
    request<AnveshanAnswerQuestionsResponse>(
      "/questions/anveshan-answers/me",
      {},
      false,
    ),

  /** Submit the Anveshan user's answer, with sources, for one of their own questions. */
  submitAnveshanAnswer: (
    questionId: string,
    body: SubmitAnveshanAnswerPayload,
  ) =>
    request<SubmitAnveshanAnswerResponse>(
      `/questions/anveshan-answers/${encodeURIComponent(questionId)}`,
      { method: "POST", body: JSON.stringify(body) },
      false,
    ).then(notifyProgressChanged),

  /** System score for the caller's advisory on a question; poll while status is processing. */
  getAnveshanAnswerScore: (questionId: string) =>
    request<AnveshanAnswerScore>(
      `/questions/anveshan-answers/${encodeURIComponent(questionId)}/score`,
      {},
      false,
    ),
};
