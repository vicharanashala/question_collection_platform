import { useState, useRef, useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/stores/AuthContext'
import { useTheme } from '@/stores/ThemeContext'
import { LogOut, User, Sun, Moon, Menu, Bell } from 'lucide-react'
import { getInitials } from '@/lib/utils'
import { SignOutDialog } from '@/shared/components/SignOutDialog'

interface HeaderProps {
  onOpenMobileNav?: () => void
}

function getPageHeaderMeta(
  pathname: string,
  search: string,
  role?: string,
): { title: string; subtitle: string } {
  if (pathname === '/dashboard') {
    if (role === 'curator') {
      return {
        title: 'Dashboard',
        subtitle: 'Your review queue and submission trends.',
      }
    }
    if (role === 'finance') {
      return {
        title: 'Financial overview',
        subtitle: 'Rewards, wallet balances and payouts.',
      }
    }
    if (role === 'distributor') {
      return {
        title: 'Distributor dashboard',
        subtitle: 'Coverage of approved questions across India.',
      }
    }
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
  if (pathname === '/agri-entities') {
    return {
      title: 'Agri entities',
      subtitle: 'Crop, weed, pest and disease records submitted by all users.',
    }
  }
  if (pathname === '/distributions') {
    if (role === 'distributor' && search.includes('tab=all')) {
      return {
        title: 'Distributions',
        subtitle: 'Every question sent to a state, and whether it became an FAQ.',
      }
    }
    if (role === 'distributor') {
      return {
        title: 'Approved queue',
        subtitle: 'Distribute approved questions to one or more Indian states.',
      }
    }
    return {
      title: 'Distributions',
      subtitle: 'Distribute approved questions to one or more Indian states.',
    }
  }
  if (pathname === '/admin/faqs') {
    return {
      title: 'FAQ management',
      subtitle: 'Help content shown to users in the app and on the web.',
    }
  }
  if (pathname === '/wallets') {
    return {
      title: 'Wallets',
      subtitle: 'Balances, earnings and manual adjustments for every user.',
    }
  }
  if (pathname === '/withdrawals') {
    return {
      title: 'Withdrawals',
      subtitle: 'Review and pay out user withdrawal requests.',
    }
  }
  if (pathname === '/reports' || /^\/reports\/[^/]+/.test(pathname)) {
    return {
      title: 'Reports',
      subtitle: 'Support tickets raised by users.',
    }
  }
  if (pathname === '/feedbacks') {
    return {
      title: 'App feedback',
      subtitle: 'Ratings and comments users leave in the app.',
    }
  }
  if (pathname === '/settings') {
    return {
      title: 'System settings',
      subtitle: 'Platform limits, rewards and payouts.',
    }
  }
  if (pathname === '/audit-logs') {
    if (role === 'curator') {
      return {
        title: 'My activity',
        subtitle: 'Everything you have reviewed, newest first. Read only.',
      }
    }
    if (role === 'finance') {
      return {
        title: 'My activity',
        subtitle: 'Payouts and wallet changes you made, newest first. Read only.',
      }
    }
    if (role === 'distributor') {
      return {
        title: 'My activity',
        subtitle: 'Distributions you made, newest first. Read only.',
      }
    }
    return {
      title: 'Audit logs',
      subtitle: 'Every staff action on the platform, newest first. Read only.',
    }
  }
  if (pathname === '/admin/legal-documents') {
    return {
      title: 'Legal policies',
      subtitle: 'Terms, privacy and consent versions shown to users.',
    }
  }
  if (pathname === '/profile') {
    return { title: 'Profile', subtitle: 'Manage your account information.' }
  }
  return { title: 'AnnaDatha', subtitle: 'Admin console' }
}

export function Header({ onOpenMobileNav }: HeaderProps) {
  const { pathname, search } = useLocation()
  const { user } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const { t } = useTranslation()
  const [profileOpen, setProfileOpen] = useState(false)
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  const { title, subtitle } = getPageHeaderMeta(pathname, search, user?.role)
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
    <header className="flex h-[86px] shrink-0 items-center justify-between gap-4 border-b border-[#E6EBE5] bg-white px-4 sm:px-8">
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
          <h1 className="font-heading truncate text-[22px] sm:text-[24px] font-bold leading-[1.2] tracking-[-0.02em] text-[#14201A]">
            {title}
          </h1>
          <p className="truncate text-[13px] font-normal leading-[1.35] text-[#55605A] mt-0.5">
            {subtitle}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {/* Notification bell button — exact AnnaDatha Figma design */}
        <Link
          to="/audit-logs"
          title="Recent activity & notifications"
          aria-label="Recent activity & notifications"
          className="relative flex h-[41px] w-[41px] items-center justify-center rounded-[10px] border border-[#DCE4DD] bg-white text-[#14201A] transition-colors hover:bg-[#F1F5EE]"
        >
          <Bell className="h-[18px] w-[18px] stroke-[1.75]" />
          <span
            className="absolute right-[9px] top-[9px] h-[7px] w-[7px] rounded-full bg-[#C95623] ring-[1.5px] ring-white"
            aria-hidden="true"
          />
        </Link>

        {/* Mobile-only account menu */}
        <div className="relative md:hidden" ref={menuRef}>
          <button
            onClick={() => setProfileOpen((o) => !o)}
            className="flex h-[41px] w-[41px] items-center justify-center rounded-[10px] bg-[#F2B544] text-[12px] font-bold text-[#2B1D00]"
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
    </header>
  )
}
