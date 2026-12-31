/**
 * Core HTTP client with:
 * - Request deduplication (in-flight deduplication per URL)
 * - Memory cache with TTL
 * - Automatic token refresh (interceptor)
 * - Exponential backoff retry
 * - Staff Anveshan/Tester scope injection
 * - Error normalization & domain event emitters
 */
import { env } from '@/config/env'
import { appConfig } from '@/config/appConfig'
import {
  accountLockedEmitter,
  endSession,
  parseAccountLocked,
} from '@/events/accountLockedEvents'
import {
  consentRequiredEmitter,
  isConsentRequiredError,
} from '@/events/consentRequiredEvents'
import { anveshanProgressEmitter } from '@/events/anveshanProgressEvents'
import { getAnveshanScope } from '@/stores/anveshanMode'
import { getTesterScope } from '@/stores/testerMode'
import { getAccessToken, getRefreshToken, setTokens } from '@/services/http/tokenStorage'
import { getCache, setCache } from '@/services/http/requestCache'

export const DEFAULT_TIMEOUT_MS = appConfig.defaultRequestTimeoutMs
export const OTP_REQUEST_TIMEOUT_MS = appConfig.otpRequestTimeoutMs
export const AI_REQUEST_TIMEOUT_MS = appConfig.aiRequestTimeoutMs

const NO_SESSION_END = [
  '/auth/send-otp',
  '/auth/verify-otp',
  '/auth/request-email-login-fallback',
  '/auth/verify-email-login-fallback',
  '/auth/refresh',
]

// Passes a successful submission result through and tells progress screens to reload.
export function notifyProgressChanged<T>(data: T): T {
  anveshanProgressEmitter.emit()
  return data
}

// ─── In-flight request deduplication ──────────────────────────────────────

const inflightRequests = new Map<string, Promise<unknown>>()

function deduplicate<T>(key: string, promise: Promise<T>): Promise<T> {
  const existing = inflightRequests.get(key)
  if (existing) return existing as Promise<T>
  inflightRequests.set(key, promise)
  promise.finally(() => inflightRequests.delete(key))
  return promise
}

// ─── Retry with exponential backoff ───────────────────────────────────────

async function withRetry<T>(fn: () => Promise<T>, retries = 2): Promise<T> {
  let lastError: unknown
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn()
    } catch (err) {
      lastError = err
      const status = (err as { status?: number })?.status
      const is5xx = status === undefined || status >= 500
      if (!is5xx || attempt === retries) throw err
      await new Promise((res) => setTimeout(res, 2 ** attempt * 300))
    }
  }
  throw lastError
}

// Converts a fetch timeout into a readable, non-retryable error instead of the raw abort message.
function toTimeoutError(err: unknown): unknown {
  if (err instanceof DOMException && err.name === 'TimeoutError') {
    return Object.assign(
      new Error(
        'The server is taking longer than usual to respond. Please try again.',
      ),
      { status: 408 },
    )
  }
  return err
}

// Staff list endpoints that accept the Anveshan mode flag.
const ANVESHAN_SCOPED_PATHS = new Set([
  '/admin/users',
  '/admin/users/stats',
  '/admin/withdrawals',
  '/admin/wallets',
  '/admin/wallets/summary',
  '/admin/questions/queue',
  '/questions',
  '/agri-entities/all',
  '/agri-entities/filter-users',
  '/reports',
  '/distributor/questions',
  '/distributor/distributions',
  '/feedbacks/anveshan',
  '/admin/stats',
  '/analytics/dashboard',
  '/analytics/users',
  '/analytics/questions',
  '/analytics/rewards',
])

// Adds the staff mode scopes to supported list requests: anveshanScope and tester, when they are not "all".
function withAnveshanScope(path: string, method?: string): string {
  const anveshan = getAnveshanScope()
  const tester = getTesterScope()
  if ((anveshan === 'all' && tester === 'all') || (method && method !== 'GET'))
    return path
  const [pathname, query = ''] = path.split('?')
  if (!ANVESHAN_SCOPED_PATHS.has(pathname)) return path
  const params = new URLSearchParams(query)
  // Feedback is already Anveshan-only, so it takes just the tester scope.
  if (anveshan !== 'all' && pathname !== '/feedbacks/anveshan')
    params.set('anveshanScope', anveshan)
  if (tester !== 'all') params.set('tester', tester)
  return `${pathname}?${params.toString()}`
}

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    const msg = (data as { message?: string })?.message

    // 423 Locked — user was suspended/banned. Emit event so the auth layer can
    // auto-logout and show the locked modal.
    if (res.status === 423) {
      const locked = parseAccountLocked(data)
      if (locked) accountLockedEmitter.emit(locked)
    }

    // 403 CONSENT_REQUIRED — a new legal policy requires re-acceptance.
    if (isConsentRequiredError(res.status, data)) {
      consentRequiredEmitter.emit()
    }

    const err: Error & { status: number; data: unknown } = Object.assign(
      new Error(msg ?? `Request failed with ${res.status}`),
      {
        status: res.status,
        data,
      },
    )
    throw err
  }
  return res.json() as Promise<T>
}

export async function request<T>(
  rawPath: string,
  options: RequestInit = {},
  useCache = true,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<T> {
  const path = withAnveshanScope(rawPath, options.method)
  const token = getAccessToken()
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  }

  if (options.headers) {
    const h = options.headers as Record<string, string>
    Object.assign(headers, h)
    delete (options as Record<string, unknown>).headers
  }

  const doFetch = () => {
    const url = `${env.apiBaseUrl}${path}`
    // Backend LgdService already retries upstream, so avoid stacking client retries on /lgd/.
    const retries = path.startsWith('/lgd/') ? 0 : 2
    // A fresh timeout signal per attempt so retries are not born already aborted.
    return withRetry(
      () =>
        fetch(url, {
          ...options,
          headers,
          signal: AbortSignal.timeout(timeoutMs),
        })
          .catch((err: unknown) => {
            throw toTimeoutError(err)
          })
          .then(async (res) => {
            if (
              res.status === 401 &&
              !NO_SESSION_END.some((p) => path.startsWith(p))
            ) {
              const refresh = getRefreshToken()
              if (refresh) {
                try {
                  const refreshRes = await fetch(`${env.apiBaseUrl}/auth/refresh`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ refreshToken: refresh }),
                  })
                  const refreshed = await refreshRes.json()
                  // The session was revoked or expired: log the user out. Other
                  // failures (such as a 503) must not wipe the login.
                  if (!refreshed.accessToken && refreshRes.status === 401) {
                    endSession()
                  }
                  if (refreshed.accessToken) {
                    setTokens(
                      refreshed.accessToken,
                      refreshed.refreshToken ?? refresh,
                    )
                    const retryRes = await fetch(`${env.apiBaseUrl}${path}`, {
                      ...options,
                      headers: {
                        ...headers,
                        Authorization: `Bearer ${refreshed.accessToken}`,
                      },
                    })
                    // Check 423 on retry response before general handleResponse so the
                    // lock event fires even when handleResponse throws.
                    if (retryRes.status === 423) {
                      const data = await retryRes.json().catch(() => ({}))
                      const locked = parseAccountLocked(data)
                      if (locked) accountLockedEmitter.emit(locked)
                    }
                    return handleResponse(retryRes)
                  }
                } catch {
                  /* refresh failed */
                }
              }
            }
            return handleResponse(res)
          }),
      retries,
    )
  }

  if (useCache && options.method === undefined) {
    const cached = getCache<T>(path, appConfig.defaultCacheTtlMs)
    if (cached) return cached
    const result = deduplicate(path, doFetch() as Promise<T>)
    const data = await result
    setCache(path, data, appConfig.defaultCacheTtlMs)
    return data
  }

  return doFetch() as Promise<T>
}

// ─── Error helpers ──────────────────────────────────────────────────────────

export type QuestionRejectionCategory = 'ABUSIVE' | 'NOT_AGRICULTURE' | 'OTHER'

export interface QuestionRejectionInfo {
  category: QuestionRejectionCategory
  /** Raw English reason from the content check — for logs, not for display. */
  reason: string | null
}

/**
 * Parses the 422 body the backend returns when the content check blocks a
 * question as abusive or non-agricultural. Returns null for any other error.
 */
export function parseQuestionRejected(
  e: unknown,
): QuestionRejectionInfo | null {
  if (typeof e !== 'object' || e === null) return null
  const err = e as {
    status?: number
    data?: { error?: string; category?: string; reason?: string }
  }
  if (err.status !== 422 || err.data?.error !== 'QUESTION_REJECTED')
    return null
  const category: QuestionRejectionCategory =
    err.data.category === 'ABUSIVE' || err.data.category === 'NOT_AGRICULTURE'
      ? err.data.category
      : 'OTHER'
  return {
    category,
    reason: typeof err.data.reason === 'string' ? err.data.reason : null,
  }
}

export function getErrorMessage(e: unknown, fallback: string): string {
  if (e instanceof Error) return e.message
  if (typeof e === 'object' && e !== null && 'data' in e) {
    return (e as { data: { message?: string } }).data?.message ?? fallback
  }
  return fallback
}

/** Fetch an authenticated file blob from the API and trigger a browser download. */
export async function downloadFile(path: string, filename: string): Promise<void> {
  const token = getAccessToken()
  const res = await fetch(`${env.apiBaseUrl}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  })
  if (!res.ok) throw new Error(`Download failed: ${res.status}`)
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
