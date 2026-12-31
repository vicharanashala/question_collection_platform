import { useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, Bell, Moon, Sun } from 'lucide-react'
import { useAuth } from '@/stores/AuthContext'
import { useTheme } from '@/stores/ThemeContext'
import { useUnreadNotifications } from '@/hooks/api/notification/useUnreadNotifications'
import { cn } from '@/lib/utils'
import { isTabPage, MOBILE_HEADER_SLOT_ID } from '@/shared/components/layout/mobileHeaderSlot'

const FONT_HEADING = "font-['Plus_Jakarta_Sans',system-ui,sans-serif]"

/**
 * Phone-width header for every page except Home, following the Figma mobile frames:
 * tab pages get a large title (and the bell), inner pages get a back arrow and title.
 * Hidden from `md` up, where `PublicHeader` draws the desktop header.
 */
export function MobilePageHeader() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { t } = useTranslation()
  const { user } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const isAnveshanUser = !!user?.isAnveshanUser
  const unread = useUnreadNotifications(pathname, !isAnveshanUser)

  // The Ask page draws its own header (it carries the daily-limit chip).
  if (pathname === '/home' || (pathname === '/home/ask' && !isAnveshanUser)) return null

  const titles: Record<string, string> = {
    '/home/ask': t('nav.askQuestion'),
    '/home/questions': t('mySubs.title'),
    '/home/faqs': t('faq.title'),
    '/home/profile': t('nav.profile'),
    '/home/wallet': t('wallet.title'),
    '/home/payment-methods': t('profile.paymentMethods'),
    '/home/terms': t('profile.termsOfService'),
    '/home/privacy': t('profile.privacyPolicy'),
    '/home/notifications': t('notifications.title'),
    '/home/leaderboard': t('leaderboard.title'),
    '/home/reports': t('nav.support'),
  }
  const title = titles[pathname] ?? (pathname.startsWith('/home/reports/') ? t('pagesUi.ticket') : t('app.name'))
  const tab = isTabPage(pathname, isAnveshanUser)
  const dark = pathname === '/home/leaderboard'
  const showBell = !isAnveshanUser && (pathname === '/home/questions' || pathname === '/home/wallet')

  const goBack = () => {
    // A page opened directly (bookmark, notification link) has no in-app history to return to.
    if ((window.history.state?.idx ?? 0) > 0) navigate(-1)
    else navigate('/home')
  }

  return (
    <header
      className={cn(
        'relative z-30 flex h-16 shrink-0 items-center gap-3 px-4 md:hidden',
        !tab && 'h-14 border-b border-border-subtle',
        dark ? 'border-transparent bg-[#0B3B27] text-[#F1F5EE]' : 'bg-[#F6F5EF] text-foreground dark:bg-background',
      )}
    >
      {!tab && (
        <button type="button" onClick={goBack} aria-label={t('common.back')} className="-ml-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full">
          <ArrowLeft className="h-5 w-5" />
        </button>
      )}
      <h1 className={cn('min-w-0 flex-1 truncate font-bold', tab ? 'text-2xl' : 'text-xl', FONT_HEADING)}>{title}</h1>
      <div id={MOBILE_HEADER_SLOT_ID} className="flex shrink-0 items-center gap-2" />
      {showBell && (
        <button type="button" onClick={() => navigate('/home/notifications')} aria-label={t('notifications.title')} className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border-subtle bg-card">
          <Bell className="h-[18px] w-[18px]" />
          {unread > 0 && (
            <span className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#C2410C] px-1 text-[10px] font-bold leading-none text-white">
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </button>
      )}
      {tab && isAnveshanUser && (
        <button type="button" onClick={toggleTheme} aria-label={theme === 'dark' ? t('profile.themeLight') : t('profile.themeDark')} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border-subtle bg-card">
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      )}
    </header>
  )
}
