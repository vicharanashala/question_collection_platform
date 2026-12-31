import type {
  AgriEntityStatus,
  AgriEntitySubmission,
  AgriEntityType,
  PaginatedResponse,
  SubmitAgriEntityPayload,
  SubmitAgriEntityResponse,
} from '@/types'
import { downloadFile, notifyProgressChanged, request } from '@/services/http'

export interface StaffAgriEntityQuery {
  type?: AgriEntityType;
  status?: AgriEntityStatus;
  page?: number;
  limit?: number;
  tester?: "only" | "exclude";
  /** Super Admin only: restrict to these Anveshan users. */
  userIds?: string[];
  sortOrder?: "asc" | "desc";
}

export interface UserFilterOption {
  id: string;
  name: string;
  mobileNumber: string;
}

// Builds the entity list query string, sending the selected user ids as one comma separated value.
function entityListQuery(params: StaffAgriEntityQuery): string {
  const entries = Object.entries(params)
    .filter(([, v]) => v !== undefined && !(Array.isArray(v) && v.length === 0))
    .map(([k, v]) => [k, Array.isArray(v) ? v.join(",") : String(v)]);
  return new URLSearchParams(entries).toString();
}

export const agriEntityApi = {
  /** Submit a crop, weed, pest or disease record. Images must be uploaded first via storageApi. */
  submit: (body: SubmitAgriEntityPayload) =>
    request<SubmitAgriEntityResponse>(
      "/agri-entities",
      {
        method: "POST",
        body: JSON.stringify(body),
      },
      false,
    ).then(notifyProgressChanged),

  /** The signed-in user's submission count for each type. */
  getMyCounts: () =>
    request<Record<AgriEntityType, number>>(
      "/agri-entities/counts/me",
      {},
      false,
    ),

  /** Staff counts by entity type for segmented tabs. */
  getAllCounts: (params: StaffAgriEntityQuery = {}) => {
    const qs = entityListQuery(params);
    return request<{ all: number; crop: number; weed: number; pest: number; disease: number }>(
      `/agri-entities/counts/all${qs ? `?${qs}` : ""}`,
      {},
      false,
    );
  },

  /** The signed-in user's own submissions, newest first. */
  listMine: (
    params: {
      type?: AgriEntityType;
      status?: AgriEntityStatus;
      page?: number;
      limit?: number;
    } = {},
  ) => {
    const qs = new URLSearchParams(
      Object.fromEntries(
        Object.entries(params).filter(([, v]) => v !== undefined),
      ) as Record<string, string>,
    ).toString();
    return request<PaginatedResponse<AgriEntitySubmission>>(
      `/agri-entities${qs ? `?${qs}` : ""}`,
      {},
      false,
    );
  },

  /** Staff only (curator, admin, super admin): every user's submissions, with the submitter attached. */
  listAll: (params: StaffAgriEntityQuery = {}) => {
    const qs = entityListQuery(params);
    return request<PaginatedResponse<AgriEntitySubmission>>(
      `/agri-entities/all${qs ? `?${qs}` : ""}`,
      {},
      false,
    );
  },

  /** Super Admin only: users for the entity and question user filter, narrowed by the tester scope and a name or phone search. */
  listUsers: (
    params: { tester?: "only" | "exclude"; search?: string } = {},
  ) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => !!v) as [string, string][],
    ).toString();
    return request<UserFilterOption[]>(
      `/agri-entities/filter-users${qs ? `?${qs}` : ""}`,
      {},
      false,
    );
  },

  /** Super Admin only: downloads the Anveshan users' entities as Excel, honouring the list filters. */
  exportAnveshan: (params: StaffAgriEntityQuery = {}) => {
    const qs = entityListQuery({
      ...params,
      page: undefined,
      limit: undefined,
    });
    return downloadFile(
      `/agri-entities/export${qs ? `?${qs}` : ""}`,
      `anveshan_entities_${Date.now()}.xlsx`,
    );
  },
};
