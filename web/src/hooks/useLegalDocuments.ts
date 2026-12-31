import { useEffect, useState } from "react";
import {
  legalDocumentsApi,
  type ActiveLegalDocumentsResponse,
  type LegalDocumentRecord,
  type LegalDocumentType,
} from "@/api/client";
import {
  PRIVACY_POLICY_SECTIONS,
  TERMS_SECTIONS,
  type LegalSection,
} from "@/constants/legal";

let cachedActive: ActiveLegalDocumentsResponse | null = null;
let inflightRequest: Promise<ActiveLegalDocumentsResponse> | null = null;

export function invalidateActiveLegalDocumentsCache(): void {
  cachedActive = null;
  inflightRequest = null;
}

async function fetchActiveOnce(): Promise<ActiveLegalDocumentsResponse> {
  if (cachedActive) return cachedActive;
  if (!inflightRequest) {
    inflightRequest = legalDocumentsApi
      .getActive()
      .then((res) => {
        cachedActive = res;
        return res;
      })
      .finally(() => {
        inflightRequest = null;
      });
  }
  return inflightRequest;
}

export function formatEffectiveDate(isoDate?: string | null): string {
  if (!isoDate) return "";
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function useActiveLegalDocuments() {
  const [data, setData] = useState<ActiveLegalDocumentsResponse | null>(
    cachedActive,
  );
  const [loading, setLoading] = useState(!cachedActive);

  useEffect(() => {
    let active = true;
    fetchActiveOnce()
      .then((res) => {
        if (active) setData(res);
      })
      .catch(() => {
        // Offline / error: callers gracefully fall back to bundled static sections.
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return { data, loading };
}

export function useLegalDocument(type: LegalDocumentType): {
  document: LegalDocumentRecord | null;
  sections: LegalSection[];
  title: string;
  version: string | null;
  effectiveDateLabel: string | null;
  loading: boolean;
} {
  const { data, loading } = useActiveLegalDocuments();
  const doc = type === "terms" ? data?.terms ?? null : data?.privacy ?? null;

  const fallbackSections =
    type === "terms" ? TERMS_SECTIONS : PRIVACY_POLICY_SECTIONS;
  const sections: LegalSection[] =
    doc && doc.sections.length > 0
      ? doc.sections.map((s, idx) => ({
          id: s.id || String(idx + 1),
          title: s.title,
          body: s.body,
        }))
      : fallbackSections;

  return {
    document: doc,
    sections,
    title: doc?.title || (type === "terms" ? "Terms of Service" : "Privacy Policy"),
    version: doc?.version ?? null,
    effectiveDateLabel: doc?.effectiveDate
      ? formatEffectiveDate(doc.effectiveDate)
      : null,
    loading,
  };
}
