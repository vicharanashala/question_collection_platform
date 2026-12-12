type ConsentListener = () => void;
const listeners = new Set<ConsentListener>();

let emitting = false;

/**
 * Emitted by the API client whenever the backend responds with HTTP 403
 * `code: "CONSENT_REQUIRED"`, prompting LegalReconsentModal to open immediately
 * mid-session without waiting for a page reload.
 */
export const consentRequiredEmitter = {
  on(listener: ConsentListener) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  emit() {
    if (emitting) return;
    emitting = true;
    listeners.forEach((l) => l());
    setTimeout(() => {
      emitting = false;
    }, 1000);
  },
};

export function isConsentRequiredError(status: number, body: unknown): boolean {
  if (status !== 403 || !body || typeof body !== "object") return false;
  return (body as { code?: unknown }).code === "CONSENT_REQUIRED";
}
