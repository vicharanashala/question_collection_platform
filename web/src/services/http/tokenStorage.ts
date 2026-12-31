const ACCESS_TOKEN_KEY = 'access_token'
const REFRESH_TOKEN_KEY = 'refresh_token'
const REGISTRATION_TOKEN_KEY = 'registration_token'

export function getAccessToken(): string | null {
  return localStorage.getItem(ACCESS_TOKEN_KEY)
}

export function getRefreshToken(): string | null {
  return localStorage.getItem(REFRESH_TOKEN_KEY)
}

export function setTokens(access: string, refresh: string): void {
  localStorage.setItem(ACCESS_TOKEN_KEY, access)
  localStorage.setItem(REFRESH_TOKEN_KEY, refresh)
}

export function clearTokens(): void {
  localStorage.removeItem(ACCESS_TOKEN_KEY)
  localStorage.removeItem(REFRESH_TOKEN_KEY)
}

export function getRegistrationToken(): string | null {
  return (
    sessionStorage.getItem(REGISTRATION_TOKEN_KEY) ??
    localStorage.getItem(REGISTRATION_TOKEN_KEY)
  )
}

export function setRegistrationToken(token: string): void {
  try {
    sessionStorage.setItem(REGISTRATION_TOKEN_KEY, token)
    localStorage.setItem(REGISTRATION_TOKEN_KEY, token)
  } catch {
    // Ignore storage errors
  }
}

export function clearRegistrationToken(): void {
  try {
    sessionStorage.removeItem(REGISTRATION_TOKEN_KEY)
    localStorage.removeItem(REGISTRATION_TOKEN_KEY)
  } catch {
    // Ignore storage errors
  }
}
