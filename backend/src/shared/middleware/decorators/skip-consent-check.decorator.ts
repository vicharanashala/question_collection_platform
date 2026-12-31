import { SetMetadata } from "@nestjs/common";

export const SKIP_CONSENT_CHECK_KEY = "skipConsentCheck";

/**
 * Marks an authenticated route as accessible even when `user.consentGiven` is false
 * (e.g., fetching the current profile, logging out, checking consent status, or
 * submitting updated legal policy acceptance).
 */
export const SkipConsentCheck = () => SetMetadata(SKIP_CONSENT_CHECK_KEY, true);
