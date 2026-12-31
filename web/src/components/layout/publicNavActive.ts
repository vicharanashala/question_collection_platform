/**
 * Routes reachable from the Profile page's Actions section that should keep the
 * Profile navigation item highlighted while active.
 */
const PROFILE_ROUTE_PREFIXES = [
  '/home/profile',
  '/home/terms',
  '/home/privacy',
  '/home/reports',
  '/home/faqs',
  '/home/payment-methods',
] as const

export function isPublicNavItemActive(
  to: string,
  pathname: string,
  options?: { end?: boolean; hasDedicatedHelpTab?: boolean },
): boolean {
  if (options?.end) return pathname === to

  if (to === '/home/profile') {
    return PROFILE_ROUTE_PREFIXES.some((prefix) => {
      if (options?.hasDedicatedHelpTab && prefix === '/home/faqs') return false
      return pathname === prefix || pathname.startsWith(`${prefix}/`)
    })
  }

  return pathname === to || pathname.startsWith(`${to}/`)
}
