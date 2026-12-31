import { NewBadge } from '@/components/atoms/new-badge'
import { NavLink, useLocation } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Home, Mic, Wallet, User, ListChecks, HelpCircle } from 'lucide-react'
import { useAuth } from '@/stores/AuthContext'
import { showWalletNav, PAYMENT_ROUTES } from '@/utils/paymentAccess'
import { isPublicNavItemActive } from '@/shared/components/layout/publicNavActive'
import { cn } from '@/lib/utils'
import { isTabPage } from '@/shared/components/layout/mobileHeaderSlot'
import { useTranslation } from 'react-i18next'


interface Tab {
  to: string
  label: string
  icon: typeof Home
  end?: boolean
  primary?: boolean
}

const tabs: Tab[] = [
  { to: '/home',           label: 'Home',        icon: Home,             end: true },
  { to: '/home/questions', label: 'Submissions', icon: ListChecks },
  { to: '/home/ask',       label: 'Ask',         icon: Mic, primary: true },
  { to: '/home/wallet',    label: 'Wallet',      icon: Wallet },
  { to: '/home/profile',   label: 'Profile',     icon: User },
]

// Replaces the Wallet slot for users without payments, keeping five tabs so Submit stays centred.
const helpTab: Tab = { to: '/home/faqs', label: 'Help', icon: HelpCircle }

/**
 * Mobile bottom tab bar. Mirrors the mobile app's primary navigation
 * (Home / Submissions / Submit / Wallet / Profile) on small viewports.
 * Hidden on `md` and above where the desktop sidebar takes over.
 */
export function PublicBottomNav() {
  const { pathname } = useLocation()
  const { t } = useTranslation()
  const { user } = useAuth()
  const visibleTabs = showWalletNav(user)
    ? tabs
    : tabs.map((tab) => (PAYMENT_ROUTES.includes(tab.to) ? helpTab : tab))
  // The mobile Ask page has its own fixed Submit bar in place of the tab bar.
  // As in the Figma mobile frames, inner pages (reached with a back arrow) have no tab bar.
  if (!user?.isAnveshanUser && !isTabPage(pathname, false)) return null
  const hasDedicatedHelpTab = visibleTabs.some((tab) => tab.to === '/home/faqs')

  return (
    <nav
      aria-label={t('publicBottomNav.publicNavigation')}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border-subtle bg-white/95 shadow-[0_-2px_10px_rgba(0,0,0,0.05)] backdrop-blur dark:border-border-subtle dark:bg-surface/95 md:hidden"
    >
      <div className="mx-auto flex max-w-2xl items-stretch justify-around pb-[env(safe-area-inset-bottom)]">
        {visibleTabs.map(({ to, label, icon: Icon, end, primary }) => {
          const isActive = isPublicNavItemActive(to, pathname, {
            end,
            hasDedicatedHelpTab,
          })

          if (primary) {
            return (
              <NavLink
                key={to}
                to={to}
                aria-label={label}
                className="relative -mt-6 flex flex-col items-center justify-center px-2"
              >
                <motion.span
                  whileTap={{ scale: 0.9 }}
                  whileHover={{ scale: 1.05 }}
                  className={cn(
                    'flex h-14 w-14 items-center justify-center rounded-full border-4 border-white shadow-lg transition-colors dark:border-surface',
                    isActive
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-primary text-primary-foreground hover:bg-primary/90',
                  )}
                >
                  <Icon className="h-6 w-6" />
                </motion.span>
                <span
                  className={cn(
                    'mt-0.5 text-[10px] font-bold text-primary',
                  )}
                >
                  {t('nav.ask')}
                </span>
              </NavLink>
            )
          }

          return (
            <NavLink
              key={to}
              to={to}
              end={end}
              tabIndex={to === '/home/wallet' ? -1 : 0}
              onClick={(e) => {
                if (to === '/home/wallet') e.preventDefault()
              }}
              className={cn(
                'relative flex min-w-[56px] flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-semibold transition-colors',
                isActive
                  ? 'text-primary'
                  : 'text-text-tertiary hover:text-primary',
                to === '/home/wallet' && 'pointer-events-none opacity-50'
              )}
            >
              {isActive && (
                <motion.span
                  layoutId="public-bottom-nav-active"
                  transition={{ type: 'spring', stiffness: 500, damping: 40 }}
                  className="absolute inset-x-4 top-0 h-0.5 rounded-full bg-primary"
                  aria-hidden="true"
                />
              )}
              <motion.div className="relative" animate={{ scale: isActive ? 1.1 : 1 }} transition={{ duration: 0.2 }}>
                <Icon className="h-5 w-5" />
                {to === '/home/wallet' && (
                  <span className="absolute -right-4 -top-1.5 flex h-3.5 items-center justify-center rounded bg-warning px-1 text-[8px] font-bold uppercase tracking-wider text-warning-foreground shadow-sm">
                    {t('common.soon')}
                  </span>
                )}
                {to === '/home/faqs' && (
                  <NewBadge feature="faq" className="absolute -right-5 -top-1.5" />
                )}
              </motion.div>
              <span>{label}</span>
            </NavLink>
          )
        })}
      </div>
    </nav>
  )
}