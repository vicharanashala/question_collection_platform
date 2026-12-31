import { request } from '@/services/http'

// ─── Legal Documents (ToS & Privacy Policy CMS + Consent Tracking) ─────────

export type LegalDocumentType = "terms" | "privacy";
export type LegalDocumentStatus = "draft" | "published" | "archived";

export interface LegalDocumentSectionItem {
  id: string;
  title: string;
  body: string;
  order: number;
}

export interface LegalDocumentRecord {
  id: string;
  type: LegalDocumentType;
  version: string;
  title: string;
  effectiveDate: string;
  summaryOfChanges: string | null;
  sections: LegalDocumentSectionItem[];
  status: LegalDocumentStatus;
  requiresReconsent: boolean;
  publishedAt: string | null;
  publishedBy: string | null;
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
  acceptedUsersCount?: number;
  emailNotification?: {
    triggered: boolean;
    recipientCount: number;
    inAppRecipientCount?: number;
  };
}

export interface ActiveLegalDocumentsResponse {
  terms: LegalDocumentRecord | null;
  privacy: LegalDocumentRecord | null;
}

export interface ConsentStatusResponse {
  needsReconsent: boolean;
  pendingDocuments: LegalDocumentRecord[];
  acceptedTermsVersion: string | null;
  acceptedPrivacyVersion: string | null;
  activeTermsVersion: string | null;
  activePrivacyVersion: string | null;
}

export interface CreateLegalDocumentPayload {
  type: LegalDocumentType;
  version?: string;
  title?: string;
  effectiveDate: string;
  summaryOfChanges: string;
  requiresReconsent?: boolean;
  cloneFromId?: string;
  sections?: { id?: string; title: string; body: string; order?: number }[];
}

export interface UpdateLegalDocumentPayload {
  effectiveDate?: string;
  summaryOfChanges?: string;
  requiresReconsent?: boolean;
  sections?: { id?: string; title: string; body: string; order?: number }[];
}

export interface PublishLegalDocumentPayload {
  requiresReconsent?: boolean;
  effectiveDate?: string;
  summaryOfChanges?: string;
}

export const legalDocumentsApi = {
  getActive: () =>
    request<ActiveLegalDocumentsResponse>("/legal-documents/active", {}, false),

  getActiveByType: (type: LegalDocumentType) =>
    request<LegalDocumentRecord>(`/legal-documents/active/${type}`, {}, false),

  getConsentStatus: () =>
    request<ConsentStatusResponse>("/legal-documents/consent-status", {}, false),

  accept: (types: LegalDocumentType[]) =>
    request<{
      accepted: {
        type: LegalDocumentType;
        version: string;
        documentId: string;
      }[];
      consentStatus: ConsentStatusResponse;
    }>(
      "/legal-documents/accept",
      {
        method: "POST",
        body: JSON.stringify({ types }),
      },
      false,
    ),

  adminList: (params?: { type?: LegalDocumentType; status?: LegalDocumentStatus }) => {
    const q = new URLSearchParams();
    if (params?.type) q.set("type", params.type);
    if (params?.status) q.set("status", params.status);
    const qs = q.toString();
    return request<{ items: LegalDocumentRecord[]; total: number }>(
      `/admin/legal-documents${qs ? `?${qs}` : ""}`,
      {},
      false,
    );
  },

  adminGetById: (id: string) =>
    request<LegalDocumentRecord>(`/admin/legal-documents/${id}`, {}, false),

  adminCreate: (body: CreateLegalDocumentPayload) =>
    request<LegalDocumentRecord>(
      "/admin/legal-documents",
      { method: "POST", body: JSON.stringify(body) },
      false,
    ),

  adminUpdate: (id: string, body: UpdateLegalDocumentPayload) =>
    request<LegalDocumentRecord>(
      `/admin/legal-documents/${id}`,
      { method: "PATCH", body: JSON.stringify(body) },
      false,
    ),

  adminPublish: (id: string, body?: PublishLegalDocumentPayload) =>
    request<LegalDocumentRecord>(
      `/admin/legal-documents/${id}/publish`,
      { method: "POST", body: JSON.stringify(body ?? {}) },
      false,
    ),

  adminDelete: (id: string) =>
    request<{ deleted: true; id: string }>(
      `/admin/legal-documents/${id}`,
      { method: "DELETE" },
      false,
    ),
};
