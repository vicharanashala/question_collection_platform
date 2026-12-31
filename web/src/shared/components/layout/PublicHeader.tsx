import { useState, useRef, useEffect } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/stores/AuthContext'
import { useTheme } from '@/stores/ThemeContext'
import { LogOut, User, Sun, Moon, Bell, Trophy, Globe, ChevronDown, Menu } from 'lucide-react'
import { cn, getInitials } from '@/lib/utils'
import { BrandLogo } from '@/components/atoms/BrandLogo'
import { useUnreadNotifications } from '@/hooks/api/notification/useUnreadNotifications'
import { useLanguage } from '@/hooks/services/useLanguage'
import { LanguageSwitcher } from '@/shared/components/LanguageSwitcher'
import { SignOutDialog } from '@/shared/components/SignOutDialog'
import { ANVESHAN_TAGLINE } from '@/config/public'
import { MobilePageHeader } from '@/shared/components/layout/MobilePageHeader'

interface PublicHeaderProps {
  /** Open the mobile drawer. Wired up by `PublicLayout`; only used on small screens. */
  onOpenMobileNav?: () => void
}

export function PublicHeader({ onOpenMobileNav }: PublicHeaderProps = {}) {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const { t } = useTranslation()
  const [profileOpen, setProfileOpen] = useState(false)
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false)
  const [languageOpen, setLanguageOpen] = useState(false)
  const { nativeName } = useLanguage()
  const menuRef = useRef<HTMLDivElement>(null)

  const titles: Record<string, string> = {
    '/home': t('nav.home'),
    '/home/ask': t('nav.askQuestion'),
    '/home/questions': t('mySubs.title'),
    '/home/faqs': t('faq.title'),
    '/home/profile': t('nav.profile'),
    '/home/wallet': t('nav.wallet'),
    '/home/payment-methods': t('profile.paymentMethods'),
    '/home/terms': t('profile.termsOfService'),
    '/home/privacy': t('profile.privacyPolicy'),
    '/home/notifications': t('notifications.title'),
    '/home/leaderboard': t('leaderboard.title'),
    '/home/reports': t('nav.support'),
  }
  const pageTitle = titles[pathname] ?? (pathname.startsWith('/home/reports/') ? t('nav.support') : undefined)
  const subtitles: Record<string, string> = {
    '/home': t('home.pageSubtitle'),
    '/home/ask': t('ask.pageSubtitle'),
    '/home/questions': t('mySubs.subtitle'),
    '/home/wallet': t('walletUi.subtitle'),
    '/home/profile': t('profileUi.subtitle'),
    '/home/payment-methods': t('paymentUi.subtitle'),
    '/home/notifications': t('pagesUi.notifSubtitle'),
    '/home/leaderboard': t('pagesUi.lbSubtitle'),
    '/home/faqs': t('pagesUi.helpSubtitle'),
    '/home/reports': t('pagesUi.supportSubtitle'),
  }
  const pageSubtitle = subtitles[pathname] ?? (pathname.startsWith('/home/reports/') ? t('pagesUi.supportSubtitle') : undefined)
  const initials = user ? getInitials(user.name || '', user.mobileNumber) : '?'
  // Anveshan users do not use notifications or the leaderboard, so the header shows the theme toggle instead.
  const isAnveshanUser = !!user?.isAnveshanUser
  const unreadCount = useUnreadNotifications(pathname, !isAnveshanUser)
  // On small screens the home page (non-Anveshan) uses the Figma dark-green top band behind the header.
  const darkBand = pathname === '/home' && !isAnveshanUser
  // Below `md` only Home uses this header; other pages get `MobilePageHeader`.
  const hideOnMobile = pathname !== '/home'

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setProfileOpen(false)
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  function handleLogout() {
    setProfileOpen(false)
    setLogoutConfirmOpen(true)
  }

  return (
    <>
    <MobilePageHeader />
    <header
      className={cn(
        'relative z-30 flex h-14 items-center justify-between border-b border-border-subtle bg-white/80 backdrop-blur px-4 sm:px-6 md:h-[76px] md:bg-[#F6F5EF]/80 md:dark:bg-surface/80 md:px-8 dark:border-border-subtle dark:bg-surface/80',
        hideOnMobile && 'max-md:hidden',
        darkBand && 'max-md:border-transparent max-md:bg-[#0B3B27] max-md:backdrop-blur-none dark:max-md:bg-[#0B3B27]',
      )}
    >
      <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
        {/* Hamburger — opens the mobile drawer. Hidden on `md` and above
            where the desktop sidebar is always visible. */}
        {onOpenMobileNav && !darkBand && (
          <button
            type="button"
            onClick={onOpenMobileNav}
            className="flex h-9 w-9 items-center justify-center rounded-md text-text-secondary hover:bg-accent hover:text-text transition-colors md:hidden"
            aria-label={t('chrome.openMenu')}
            title={t('chrome.openMenu')}
          >
            <Menu className="h-5 w-5" />
          </button>
        )}
        {pageTitle && (
          <div className="hidden min-w-0 md:block">
            <h1 className="truncate font-['Plus_Jakarta_Sans',system-ui,sans-serif] text-[28px] font-bold leading-tight text-foreground">
              {pageTitle}
            </h1>
            {pageSubtitle && (
              <p className="truncate text-[15px] text-text-secondary">{pageSubtitle}</p>
            )}
          </div>
        )}
        <button
          onClick={() => navigate('/home')}
          className={cn('flex min-w-0 items-center gap-1.5 hover:opacity-80 transition-opacity sm:gap-2', pageTitle && 'md:hidden')}
          aria-label={t('publicHeader.annadathaGoToHome')}
        >
          <BrandLogo className="h-6 w-6 shrink-0 sm:h-8 sm:w-8" />
          <span className="flex min-w-0 flex-col">
            <span className={cn("truncate text-sm sm:text-base font-bold text-foreground leading-tight", darkBand && "max-md:font-['Plus_Jakarta_Sans',system-ui,sans-serif] max-md:text-[18px] max-md:text-[#F1F5EE]")}>{t('app.name')}</span>
            {isAnveshanUser && (
              <span className="truncate text-[10px] font-medium leading-tight text-text-tertiary sm:text-[11px]">{ANVESHAN_TAGLINE}</span>
            )}
          </span>
        </button>
      </div>
      <div className="flex shrink-0 items-center gap-1 sm:gap-2">
        {/* Theme and language live on the profile page on small screens to keep the header uncluttered.
            Anveshan users get the theme toggle on every screen size, in place of notifications and leaderboard. */}
        <button onClick={toggleTheme} className={`${isAnveshanUser ? 'flex' : 'hidden'} items-center justify-center rounded-md p-1.5 text-text-secondary hover:bg-surface-variant hover:text-foreground transition-colors`} aria-label={theme === 'dark' ? t('profile.themeLight') : t('profile.themeDark')} title={theme === 'dark' ? t('profile.themeLight') : t('profile.themeDark')}>
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
        {!isAnveshanUser && !darkBand && (
          <button onClick={() => navigate('/home/leaderboard')} className="flex md:hidden items-center justify-center rounded-md p-1.5 text-text-secondary hover:bg-surface-variant hover:text-foreground transition-colors" aria-label={t('leaderboard.title')} title={t('leaderboard.title')}>
            <Trophy className="h-4 w-4" />
          </button>
        )}
        <button onClick={() => setLanguageOpen(true)} className="hidden sm:flex h-10 items-center gap-2 rounded-xl border border-border-subtle bg-card px-3 text-sm text-foreground hover:bg-surface-variant transition-colors" aria-label={t('auth.selectLanguage')} title={t('auth.selectLanguage')}>
          <Globe className="h-4 w-4 text-text-secondary" />
          <span className="hidden md:inline">{nativeName}</span>
          <ChevronDown className="hidden h-3.5 w-3.5 text-text-secondary md:inline" />
        </button>
        {!isAnveshanUser && (
        <button onClick={() => navigate('/home/notifications')} className={cn("relative flex items-center justify-center rounded-md p-1.5 text-text-secondary hover:bg-surface-variant hover:text-foreground transition-colors md:h-10 md:w-10 md:rounded-xl md:border md:border-border-subtle md:bg-card md:text-foreground", darkBand && "max-md:h-10 max-md:w-10 max-md:rounded-xl max-md:border max-md:border-white/20 max-md:bg-white/10 max-md:text-[#F1F5EE] max-md:hover:bg-white/20 max-md:hover:text-white")} aria-label={t('notifications.title')} title={t('notifications.title')}>
          <Bell className="h-4 w-4" />
          {unreadCount > 0 && (
            <>
              <span className={cn("absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-0.5 text-[9px] font-bold leading-none text-white md:hidden", darkBand && "max-md:hidden")}>
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
              <span aria-hidden className={cn("absolute right-2.5 top-2.5 hidden h-2 w-2 rounded-full bg-[#C2410C] md:block", darkBand && "max-md:block")} />
            </>
          )}
        </button>
        )}
        
        <div className={cn("relative", darkBand && "max-md:hidden")} ref={menuRef}>
          <button onClick={() => setProfileOpen((o) => !o)} className="flex items-center gap-2 rounded-md p-1.5 hover:bg-surface-variant transition-colors">
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#0B3B27] text-[11px] sm:text-xs font-bold text-[#F2B544] md:h-10 md:w-10 md:text-[15px]">{initials}</div>
            {user?.name && <span className="text-xs sm:text-sm font-medium text-foreground hidden sm:block md:hidden truncate max-w-[150px]">{user.name}</span>}
          </button>
          {profileOpen && (
            <div className="absolute right-0 top-full mt-1.5 w-52 rounded-lg border border-border-subtle bg-white shadow-lg z-50 overflow-hidden dark:bg-surface">
              <div className="border-b border-border-subtle px-3 py-2.5">
                <p className="text-xs sm:text-xs sm:text-sm font-semibold text-foreground truncate">{user?.name || 'User'}</p>
                <p className="text-[11px] sm:text-[11px] sm:text-xs text-text-tertiary truncate">{user?.mobileNumber}</p>
              </div>
              <div className="py-1">
                <Link to="/home/profile" onClick={() => setProfileOpen(false)} className="flex items-center gap-2.5 px-3 py-2 text-xs sm:text-xs sm:text-sm text-foreground hover:bg-accent transition-colors">
                  <User className="h-4 w-4 text-text-tertiary" />
                  {t('nav.profile')}
                </Link>
              </div>
              <div className="border-t border-border-subtle py-1">
                <button onClick={toggleTheme} className="flex w-full items-center gap-2.5 px-3 py-2 text-xs sm:text-sm text-foreground hover:bg-accent transition-colors">
                  {theme === 'dark' ? <Sun className="h-4 w-4 text-text-tertiary" /> : <Moon className="h-4 w-4 text-text-tertiary" />}
                  {theme === 'dark' ? t('profile.themeLight') : t('profile.themeDark')}
                </button>
                <button onClick={handleLogout} className="flex w-full items-center gap-2.5 px-3 py-2 text-xs sm:text-xs sm:text-sm text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors">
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
    </>
  )
}