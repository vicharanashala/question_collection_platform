import type {
  DistributorStats,
  FinalQuestion,
  Question,
} from '@/types'
import { request } from '@/services/http'

// ─── Distributor ──────────────────────────────────────────────────────────

export interface ListApprovedQuestionsParams {
  page?: number;
  limit?: number;
  search?: string;
  sortBy?: string;
  sortOrder?: "ASC" | "DESC";
  tester?: "only" | "exclude";
}

export interface AssignStatesPayload {
  states: string[];
  notes?: string;
}

export interface ListDistributionsParams {
  page?: number;
  limit?: number;
  /** Filter by the TARGET Indian state (was `state`, renamed to disambiguate
   * from the asker's home state that is now embedded on each row). */
  distributionState?: string;
  /** 'original' = reference rows only; 'distributed' = state-specific rows only. */
  questionType?: "original" | "distributed";
  search?: string;
  tester?: "only" | "exclude";
}

export const distributor = {
  /** Reference data: list of all 32 Indian states / UTs. */
  listIndianStates: () =>
    request<{ states: string[] }>(`/distributor/indian-states`, {}, false),

  /** Dashboard stats: how many final-questions exist per state. */
  getStats: () => request<DistributorStats>(`/distributor/stats`, {}, false),

  /** Approved-questions queue. */
  listApprovedQuestions: (params: ListApprovedQuestionsParams = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params)
        .filter(([, v]) => v !== undefined && v !== null && v !== "")
        .map(([k, v]) => [k, String(v)]),
    ).toString();
    return request<{
      items: Question[];
      total: number;
      page: number;
      limit: number;
      pages: number;
    }>(`/distributor/questions${qs ? `?${qs}` : ""}`, {}, false);
  },

  getApprovedQuestion: (id: string) =>
    request<Question>(`/distributor/questions/${id}`, {}, false),

  /** Assign 0..N Indian states to an approved question. Pass `states: []` to move a non-state-specific question to `moved_to_final` without distributing to any state. */
  assignStates: (questionId: string, payload: AssignStatesPayload) =>
    request<{
      /**
       * What THIS service did locally — populated by the backend, stable shape.
       */
      success: boolean;
      message: string;
      count: number;
      /** IDs of the `final_question` rows WE inserted (our local Mongo IDs). */
      questionIds: string[];
      /**
       * Raw JSON body returned by the reviewer ingestion API. Typed as
       * `unknown` because the reviewer team owns that schema and we don't
       * validate it. Narrow before reading specific fields. Omitted when
       * no rows were inserted.
       */
      reviewerResponse?: unknown;
    }>(
      `/distributor/questions/${questionId}/assign-states`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      false,
    ),

  /** Browse the final_questions (distributions). */
  listDistributions: (params: ListDistributionsParams = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params)
        .filter(([, v]) => v !== undefined && v !== null && v !== "")
        .map(([k, v]) => [k, String(v)]),
    ).toString();
    return request<{
      items: FinalQuestion[];
      total: number;
      page: number;
      limit: number;
      pages: number;
    }>(`/distributor/distributions${qs ? `?${qs}` : ""}`, {}, false);
  },

  getDistributionsForQuestion: (questionId: string) =>
    request<{
      questionId: string;
      states: string[];
      entries: FinalQuestion[];
    }>(`/distributor/distributions/by-question/${questionId}`, {}, false),
};
