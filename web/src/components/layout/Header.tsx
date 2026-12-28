import { useState, useRef, useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/context/AuthContext'
import { useTheme } from '@/context/ThemeContext'
import {
  LogOut,
  User,
  Sun,
  Moon,
  Languages,
  Menu,
  Sprout,
  FlaskConical,
  Bell,
} from 'lucide-react'
import { setAnveshanScope, useAnveshanScope } from '@/lib/anveshanMode'
import { setTesterScope, useTesterScope } from '@/lib/testerMode'
import { ModeSelect } from './ModeSelect'
import { getInitials } from '@/lib/utils'
import { useLanguage } from '@/hooks/useLanguage'
import { LanguageSwitcher } from '@/components/LanguageSwitcher'
import { SignOutDialog } from '@/components/SignOutDialog'
import { isEndUser } from '@/lib/roles'

interface HeaderProps {
  onOpenMobileNav?: () => void
}

function getPageHeaderMeta(pathname: string): { title: string; subtitle: string } {
  if (pathname === '/dashboard') {
    return {
      title: 'Dashboard',
      subtitle: 'Platform health across questions, users and payouts.',
    }
  }
  if (pathname === '/users') {
    return {
      title: 'User management',
      subtitle: 'Farmers, staff and test accounts.',
    }
  }
  if (/^\/users\/[^/]+/.test(pathname)) {
    return {
      title: 'User detail',
      subtitle: 'Profile, activity and wallet for one user.',
    }
  }
  if (pathname === '/questions') {
    return {
      title: 'Questions',
      subtitle: 'Every question submitted by users, across all statuses.',
    }
  }
  if (pathname === '/reviews') {
    return {
      title: 'Review queue',
      subtitle: 'Approve, reject or hold questions before they reach the knowledge base.',
    }
  }
  if (pathname === '/wallets') {
    return { title: 'Wallets', subtitle: 'User balances, earnings and adjustments.' }
  }
  if (pathname === '/withdrawals') {
    return { title: 'Withdrawals', subtitle: 'Pending and processed payout requests.' }
  }
  if (pathname === '/reports') {
    return { title: 'Reports', subtitle: 'Open tickets and user-submitted issues.' }
  }
  if (pathname === '/audit-logs') {
    return { title: 'Audit logs', subtitle: 'Track every staff action across the platform.' }
  }
  if (pathname === '/settings') {
    return { title: 'Settings', subtitle: 'System limits, payouts and configuration.' }
  }
  if (pathname === '/distributions') {
    return { title: 'Distributions', subtitle: 'Assign approved questions across states.' }
  }
  if (pathname === '/agri-entities') {
    return { title: 'Agri entities', subtitle: 'Manage crops, weeds, pests and diseases.' }
  }
  if (pathname === '/admin/faqs') {
    return { title: 'FAQ management', subtitle: 'Help articles shown to users and staff.' }
  }
  if (pathname === '/admin/legal-documents') {
    return { title: 'Legal policies', subtitle: 'Terms of service and privacy policy versions.' }
  }
  if (pathname === '/feedbacks') {
    return { title: 'App feedback', subtitle: 'Feedback collected from Anveshan participants.' }
  }
  if (pathname === '/profile') {
    return { title: 'Profile', subtitle: 'Manage your account information.' }
  }
  return { title: 'AnnaDatha', subtitle: 'Admin console' }
}

export function Header({ onOpenMobileNav }: HeaderProps) {
  const { pathname } = useLocation()
  const { user } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const { t } = useTranslation()
  const [profileOpen, setProfileOpen] = useState(false)
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false)
  const [languageOpen, setLanguageOpen] = useState(false)
  const anveshanScope = useAnveshanScope()
  const testerScope = useTesterScope()
  useLanguage()
  const menuRef = useRef<HTMLDivElement>(null)

  const { title, subtitle } = getPageHeaderMeta(pathname)
  const initials = user ? getInitials(user.name || '', user.mobileNumber) : '?'

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setProfileOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  function handleLogout() {
    setProfileOpen(false)
    setLogoutConfirmOpen(true)
  }

  return (
    <header className="flex min-h-[78px] shrink-0 items-center justify-between gap-4 border-b border-[#E6EBE5] bg-white px-4 py-3 sm:px-8">
      <div className="flex min-w-0 items-center gap-3">
        {onOpenMobileNav && (
          <button
            type="button"
            onClick={onOpenMobileNav}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#DCE4DD] text-[#3F4943] hover:bg-[#F1F5EE] transition-colors md:hidden"
            aria-label={t('chrome.openMenu')}
            title={t('chrome.openMenu')}
          >
            <Menu className="h-5 w-5" />
          </button>
        )}
        <div className="min-w-0">
          <h1 className="font-heading truncate text-[22px] sm:text-[24px] font-bold leading-tight tracking-[-0.02em] text-[#14201A]">
            {title}
          </h1>
          <p className="truncate text-[13px] font-normal text-[#55605A] mt-0.5">
            {subtitle}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {/* Staff data scopes: Anveshan users and tester accounts */}
        {!isEndUser(user) && (
          <div className="hidden lg:flex items-center gap-2 mr-1">
            <ModeSelect
              ariaLabel="Anveshan mode"
              icon={Sprout}
              value={anveshanScope}
              onChange={setAnveshanScope}
              labels={{ all: 'All users', only: 'Anveshan users', exclude: 'Non-Anveshan users' }}
              activeClass="text-emerald-600"
              activeTint="rgba(0, 85, 47, 0.1)"
            />
            <ModeSelect
              ariaLabel="Tester mode"
              icon={FlaskConical}
              value={testerScope}
              onChange={setTesterScope}
              labels={{ all: 'All accounts', only: 'Testers', exclude: 'Non-testers' }}
              activeClass="text-amber-600"
              activeTint="rgba(242, 181, 68, 0.18)"
            />
          </div>
        )}

        {isEndUser(user) && (
          <button
            onClick={() => setLanguageOpen(true)}
            className="flex h-10 w-10 items-center justify-center rounded-[10px] border border-[#DCE4DD] bg-white text-[#55605A] hover:bg-[#F1F5EE] hover:text-[#14201A] transition-colors"
            aria-label={t('auth.selectLanguage')}
            title={t('auth.selectLanguage')}
          >
            <Languages className="h-[18px] w-[18px]" />
          </button>
        )}

        {/* Notification bell button (matches AnnaDatha Figma design) */}
        <Link
          to="/audit-logs"
          title="Recent activity & notifications"
          aria-label="Recent activity & notifications"
          className="relative flex h-10 w-10 items-center justify-center rounded-[10px] border border-[#DCE4DD] bg-white text-[#14201A] transition-colors hover:bg-[#F1F5EE]"
        >
          <Bell className="h-[18px] w-[18px]" />
          <span
            className="absolute right-2 top-2 h-2 w-2 rounded-full bg-[#C95623] ring-2 ring-white"
            aria-hidden="true"
          />
        </Link>

        {/* Compact profile dropdown (mobile/quick settings access) */}
        <div className="relative md:hidden" ref={menuRef}>
          <button
            onClick={() => setProfileOpen((o) => !o)}
            className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-[#F2B544] text-[12px] font-bold text-[#2B1D00]"
            aria-label="Account menu"
          >
            {initials}
          </button>

          {profileOpen && (
            <div className="absolute right-0 top-full mt-1.5 w-52 rounded-xl border border-[#DCE4DD] bg-white shadow-md z-50 overflow-hidden">
              <div className="border-b border-[#E6EBE5] px-3 py-2.5">
                <p className="text-sm font-semibold text-[#14201A] truncate">{user?.name || 'User'}</p>
                <p className="text-xs text-[#6B746E] truncate">{user?.mobileNumber}</p>
              </div>
              <div className="py-1">
                <button
                  onClick={() => { toggleTheme(); setProfileOpen(false) }}
                  className="flex w-full items-center gap-2.5 px-3 py-2 text-sm text-[#14201A] hover:bg-[#F1F5EE] transition-colors"
                >
                  {theme === 'dark' ? (
                    <><Sun className="h-4 w-4 text-[#6B746E]" />{t('profile.themeLight')}</>
                  ) : (
                    <><Moon className="h-4 w-4 text-[#6B746E]" />{t('profile.themeDark')}</>
                  )}
                </button>
                <Link
                  to="/profile"
                  onClick={() => setProfileOpen(false)}
                  className="flex items-center gap-2.5 px-3 py-2 text-sm text-[#14201A] hover:bg-[#F1F5EE] transition-colors"
                >
                  <User className="h-4 w-4 text-[#6B746E]" />
                  {t('nav.profile')}
                </Link>
              </div>
              <div className="border-t border-[#E6EBE5] py-1">
                <button
                  onClick={handleLogout}
                  className="flex w-full items-center gap-2.5 px-3 py-2 text-sm text-[#A3221B] hover:bg-[#FCEAE8] transition-colors"
                >
                  <LogOut className="h-4 w-4" />
                  {t('profile.signOut')}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <SignOutDialog
        open={logoutConfirmOpen}
        onOpenChange={setLogoutConfirmOpen}
        onSignOut={() => setProfileOpen(false)}
      />
      <LanguageSwitcher open={languageOpen} onClose={() => setLanguageOpen(false)} />
    </header>
  )
}
