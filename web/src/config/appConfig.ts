/**
 * Application-level constants and timeout defaults.
 */
export const appConfig = {
  defaultRequestTimeoutMs: 20_000,
  otpRequestTimeoutMs: 30_000,
  aiRequestTimeoutMs: 60_000,
  defaultCacheTtlMs: 30_000,
  anveshanAnswersRoute: '/home/anveshan-answers',
  anveshanSubmitRoute: '/home/ask',
  anveshanAnswersDesktopQuery: '(min-width: 1024px)',
  raiseTicketUrl: '/raise-ticket.html',
} as const
