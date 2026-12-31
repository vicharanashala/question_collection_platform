export const MOBILE_HEADER_SLOT_ID = 'mobile-header-action'

/** Pages reached from the bottom tab bar: large title, no back arrow. Every other page is an inner page. */
export function isTabPage(pathname: string, isAnveshanUser: boolean): boolean {
  if (pathname === '/home' || pathname === '/home/questions' || pathname === '/home/wallet' || pathname === '/home/profile') return true
  // Anveshan users have a Help tab where others have Wallet.
  return isAnveshanUser && pathname === '/home/faqs'
}
