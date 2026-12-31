import type { Faq, FaqAudience, PaginatedResponse } from '@/types'
import { getAccessToken, request } from '@/services/http'

// ─── FAQ API ──────────────────────────────────────────────────────────────────

export const faqApi = {
  /** User-facing: visible FAQs only, optionally filtered */
  getVisible: (filters?: { category?: string; search?: string }) => {
    const params = new URLSearchParams();

    if (filters?.category) {
      params.set("category", filters.category);
    }

    if (filters?.search) {
      params.set("search", filters.search);
    }

    const qs = params.toString();

    // Logged in users get FAQs matching their Anveshan status.
    const path = getAccessToken() ? "/faqs/me" : "/faqs";
    return request<Faq[]>(`${path}${qs ? `?${qs}` : ""}`, {}, false);
  },

  /** Admin: paginated FAQ list */
  getAll: (filters?: {
    category?: string;
    search?: string;
    page?: number;
    limit?: number;
    sortBy?: "displayOrder" | "createdAt" | "updatedAt" | "question";
    userSort?: "anveshan" | "user" | "all";
    sortOrder?: "ASC" | "DESC";
  }) => {
    const p: Record<string, string> = {};
    if (filters?.category) p.category = filters.category;
    if (filters?.search) p.search = filters.search;
    if (filters?.page) p.page = String(filters.page);
    if (filters?.limit) p.limit = String(filters.limit);
    if (filters?.sortBy) p.sortBy = filters.sortBy;
    if (filters?.userSort) p.userSort = filters.userSort;
    if (filters?.sortOrder) p.sortOrder = filters.sortOrder;
    const qs = new URLSearchParams(p).toString();
    return request<PaginatedResponse<Faq>>(
      `/admin/faqs${qs ? `?${qs}` : ""}`,
      {},
      false,
    );
  },

  /** Admin: FAQ stats */
  getStats: (category?: string) => {
    const params: Record<string, string> = {};
    if (category) params.category = category;
    const qs = new URLSearchParams(params).toString();
    return request<{ total: number; visible: number; hidden: number }>(
      `/admin/faqs/stats${qs ? `?${qs}` : ""}`,
      {},
      false,
    );
  },

  /** Admin: saves a new order for the given FAQ ids. */
  reorder: (ids: string[]) =>
    request<{ success: boolean }>(
      "/admin/faqs/reorder",
      { method: "PATCH", body: JSON.stringify({ ids }) },
      false,
    ),

  create: (body: {
    question: string;
    answer: string;
    category?: string;
    isVisible?: boolean;
    audience?: FaqAudience;
  }) =>
    request<Faq>(
      "/admin/faqs",
      {
        method: "POST",
        body: JSON.stringify(body),
      },
      false,
    ),

  update: (
    id: string,
    body: {
      question?: string;
      answer?: string;
      category?: string;
      isVisible?: boolean;
      audience?: FaqAudience;
    },
  ) =>
    request<Faq>(
      `/admin/faqs/${id}`,
      {
        method: "PATCH",
        body: JSON.stringify(body),
      },
      false,
    ),

  toggleVisibility: (id: string, isVisible: boolean) =>
    request<Faq>(
      `/admin/faqs/${id}/visibility`,
      {
        method: "PATCH",
        body: JSON.stringify({ isVisible }),
      },
      false,
    ),

  remove: (id: string) =>
    request<void>(`/admin/faqs/${id}`, { method: "DELETE" }, false),
};
