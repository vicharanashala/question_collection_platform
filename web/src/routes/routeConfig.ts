import type { UserRole } from '@/types'

/** Pages visible per role (staff / admin side). */
export const PAGE_ROLES: Record<string, UserRole[]> = {
  dashboard: ['admin', 'super_admin', 'curator', 'finance', 'distributor'],
  users: ['finance', 'admin', 'super_admin'],
  userDetail: ['admin', 'super_admin', 'finance'],
  questions: ['curator', 'admin', 'super_admin'],
  reviews: ['curator', 'super_admin'],
  profile: ['user', 'curator', 'finance', 'distributor', 'admin', 'super_admin'],
  settings: ['super_admin'],
  withdrawals: ['finance', 'admin', 'super_admin'],
  wallets: ['finance', 'admin', 'super_admin'],
  auditLogs: ['super_admin', 'admin', 'finance', 'curator', 'distributor'],
  reports: ['admin', 'super_admin', 'curator'],
  reportDetail: ['admin', 'super_admin', 'curator'],
  faqs: ['user', 'curator', 'admin', 'super_admin', 'finance'],
  faqAdmin: ['admin', 'super_admin'],
  distributions: ['distributor', 'admin', 'super_admin'],
  agriEntities: ['curator', 'admin', 'super_admin'],
  feedbacks: ['admin', 'super_admin'],
  legalDocuments: ['super_admin'],
}
