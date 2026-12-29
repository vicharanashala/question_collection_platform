import { useCallback, useEffect, useRef, useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import { useAuth } from '@/context/AuthContext'
import { adminApi } from '@/api/client'
import type { SidebarCounts } from '@/types'
import { setAnveshanScope, useAnveshanScope } from '@/lib/anveshanMode'
import { setTesterScope, useTesterScope } from '@/lib/testerMode'
import {
  LayoutGrid,
  Users,
  MessageSquare,
  CheckSquare,
  Settings,
  CreditCard,
  LogOut,
  Wallet,
  ScrollText,
  Flag,
  HelpCircle,
  Send,
  Sprout,
  Star,
  FileText,
  FlaskConical,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react'
import annadathaMarkLight from '@/assets/annadatha-mark-light.svg'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { SignOutDialog } from '@/components/SignOutDialog'

interface NavItem {
  to: string
  label: string
  icon: React.ElementType
  roles: string[]
  badgeKey?: 'pendingReviews' | 'pendingWithdrawals' | 'openReports'
}

interface NavGroup {
  title: string
  items: NavItem[]
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: 'OVERVIEW',
    items: [
      { to: '/dashboard', label: 'Dashboard', icon: LayoutGrid, roles: ['curator', 'finance', 'distributor', 'admin', 'super_admin'] },
    ],
  },
  {
    title: 'CONTENT',
    items: [
      { to: '/questions', label: 'Questions', icon: MessageSquare, roles: ['curator', 'admin', 'super_admin'] },
      { to: '/reviews', label: 'Review queue', icon: CheckSquare, roles: ['curator', 'super_admin'], badgeKey: 'pendingReviews' },
      { to: '/agri-entities', label: 'Agri entities', icon: Sprout, roles: ['curator', 'admin', 'super_admin'] },
      { to: '/distributions', label: 'Distributions', icon: Send, roles: ['distributor', 'admin', 'super_admin'] },
      { to: '/admin/faqs', label: 'FAQ management', icon: HelpCircle, roles: ['admin', 'super_admin'] },
    ],
  },
  {
    title: 'PEOPLE & MONEY',
    items: [
      { to: '/users', label: 'User management', icon: Users, roles: ['finance', 'admin', 'super_admin'] },
      { to: '/wallets', label: 'Wallets', icon: Wallet, roles: ['finance', 'admin', 'super_admin'] },
      { to: '/withdrawals', label: 'Withdrawals', icon: CreditCard, roles: ['finance', 'admin', 'super_admin'], badgeKey: 'pendingWithdrawals' },
    ],
  },
  {
    title: 'SUPPORT',
    items: [
      { to: '/reports', label: 'Reports', icon: Flag, roles: ['admin', 'super_admin', 'curator'], badgeKey: 'openReports' },
      { to: '/feedbacks', label: 'App feedback', icon: Star, roles: ['admin', 'super_admin'] },
    ],
  },
  {
    title: 'SYSTEM',
    items: [
      { to: '/settings', label: 'Settings', icon: Settings, roles: ['super_admin'] },
      { to: '/audit-logs', label: 'Audit logs', icon: ScrollText, roles: ['super_admin', 'admin', 'finance', 'curator', 'distributor'] },
      { to: '/admin/legal-documents', label: 'Legal policies', icon: FileText, roles: ['super_admin'] },
    ],
  },
]

const COLLAPSED_KEY = 'staff-sidebar-collapsed'
const HINT_DURATION_MS = 2500

function isEditableTarget(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest('input, textarea, select, [contenteditable="true"], [role="combobox"]')
}

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === '1'
  } catch {
    return false
  }
}

export function Sidebar() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(readCollapsed)
  const [hintTo, setHintTo] = useState<string | null>(null)
  const [counts, setCounts] = useState<SidebarCounts | null>(null)
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const navRef = useRef<HTMLElement>(null)
  const hintTimer = useRef<ReturnType<typeof setTimeout>>()
  const anveshanScope = useAnveshanScope()
  const testerScope = useTesterScope()

  const visibleGroups = NAV_GROUPS
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => item.roles.includes(user?.role as string)),
    }))
    .filter((group) => group.items.length > 0)

  const visibleItems = visibleGroups.flatMap((g) => g.items)

  useEffect(() => {
    let cancelled = false
    const load = () => {
      adminApi.getSidebarCounts()
        .then((res) => { if (!cancelled) setCounts(res) })
        .catch(() => { /* ignore */ })
    }
    load()
    const timer = window.setInterval(load, 60_000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [pathname])

  const showHint = useCallback((to: string) => {
    clearTimeout(hintTimer.current)
    setHintTo(to)
    hintTimer.current = setTimeout(() => setHintTo(null), HINT_DURATION_MS)
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey) return
      const inSidebar = navRef.current?.contains(event.target as Node) ?? false
      if (!inSidebar && !event.altKey) return
      if (isEditableTarget(event.target) || document.querySelector('[role="dialog"]')) return
      if (visibleItems.length === 0) return

      event.preventDefault()
      const current = visibleItems.findIndex(({ to }) => pathname === to || pathname.startsWith(`${to}/`))
      const delta = event.key === 'ArrowDown' ? 1 : -1
      const fallback = delta === 1 ? 0 : visibleItems.length - 1
      const next = current === -1 ? fallback : (current + delta + visibleItems.length) % visibleItems.length
      const { to } = visibleItems[next]

      navigate(to)
      showHint(to)
      if (inSidebar) navRef.current?.querySelector<HTMLAnchorElement>(`a[href="${to}"]`)?.focus()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [visibleItems, pathname, navigate, showHint])

  useEffect(() => () => clearTimeout(hintTimer.current), [])

  const toggleCollapsed = () => {
    const next = !collapsed
    setCollapsed(next)
    try {
      localStorage.setItem(COLLAPSED_KEY, next ? '1' : '0')
    } catch {
      // ignore
    }
  }

  const cycleScope = (current: 'all' | 'only' | 'exclude', setter: (v: 'all' | 'only' | 'exclude') => void) => {
    const next = current === 'all' ? 'only' : current === 'only' ? 'exclude' : 'all'
    setter(next)
  }

  const roleLabel = user?.role
    ? user.role === 'super_admin'
      ? 'Super admin'
      : t(`roles.${user.role}`, { defaultValue: user.role.replace(/_/g, ' ') })
    : 'Admin'

  const initials = (user?.name || user?.mobileNumber || 'AD')
    .trim()
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

  return (
    <aside
      className={cn(
        'group/sidebar relative flex h-full flex-col bg-[#083A25] text-white transition-[width] duration-200 select-none',
        collapsed ? 'w-[72px]' : 'w-[256px]',
      )}
    >
      {/* Brand Row */}
      <div
        className={cn(
          'flex items-center pt-[21px] pb-[18px] shrink-0',
          collapsed ? 'flex-col gap-2 px-2' : 'justify-between px-6',
        )}
      >
        <div className="flex items-center gap-[10px] min-w-0">
          <img
            src={annadathaMarkLight}
            alt="AnnaDatha"
            draggable={false}
            className="h-[34px] w-[34px] shrink-0 object-contain"
          />
          {!collapsed && (
            <div className="min-w-0">
              <p className="font-heading text-[17px] font-bold leading-[1.2] text-white tracking-[-0.01em]">
                AnnaDatha
              </p>
              <p className="text-[12px] font-normal leading-[1.25] text-[#8FAA99] mt-0.5">
                Admin console
              </p>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-expanded={!collapsed}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className={cn(
            'flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#7D9E8A] transition-opacity hover:bg-white/10 hover:text-white',
            !collapsed && 'opacity-0 group-hover/sidebar:opacity-100 focus:opacity-100',
          )}
        >
          {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </button>
      </div>

      {/* Grouped Navigation */}
      <TooltipProvider>
        <nav
          ref={navRef}
          className={cn(
            'flex-1 overflow-y-auto pt-1 pb-4 space-y-[18px]',
            collapsed ? 'px-2' : 'px-3',
          )}
        >
          {visibleGroups.map((group) => (
            <div key={group.title} className="space-y-0.5">
              {!collapsed && (
                <p className="px-3 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.07em] text-[#7D9E8A]">
                  {group.title}
                </p>
              )}
              {group.items.map(({ to, label, icon: Icon, badgeKey }) => {
                const badgeValue = badgeKey && counts ? counts[badgeKey] : 0
                return (
                  <Tooltip key={to} open={hintTo === to}>
                    <TooltipTrigger asChild>
                      <div>
                        <NavLink
                          to={to}
                          title={collapsed ? label : undefined}
                          aria-label={collapsed ? label : undefined}
                          className={({ isActive }) =>
                            cn(
                              'group relative flex items-center rounded-[10px] text-[13.5px] leading-[1.25] transition-colors',
                              collapsed ? 'justify-center p-2.5' : 'gap-[12px] px-3 py-[10.5px]',
                              isActive
                                ? 'bg-[#1D4E39] font-semibold text-white'
                                : 'font-normal text-[#C6D8CD] hover:bg-white/[0.06] hover:text-white',
                            )
                          }
                        >
                          {({ isActive }) => (
                            <>
                              {isActive && !collapsed && (
                                <span
                                  className="absolute -left-3 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-[2px] bg-[#F2B544]"
                                  aria-hidden="true"
                                />
                              )}
                              <Icon
                                className={cn(
                                  'h-[17px] w-[17px] shrink-0 stroke-[1.75]',
                                  isActive ? 'text-white' : 'text-[#8FAA99] group-hover:text-white',
                                )}
                              />
                              {!collapsed && (
                                <>
                                  <span className="truncate">{label}</span>
                                  {badgeValue > 0 && (
                                    <span className="ml-auto inline-flex h-5 min-w-[26px] items-center justify-center rounded-full bg-[#F2B544] px-1.5 text-[11px] font-bold leading-none text-[#2B1D00] tabular-nums">
                                      {badgeValue > 99 ? '99+' : badgeValue}
                                    </span>
                                  )}
                                </>
                              )}
                            </>
                          )}
                        </NavLink>
                      </div>
                    </TooltipTrigger>
                    <TooltipContent side="right">{label}</TooltipContent>
                  </Tooltip>
                )
              })}
            </div>
          ))}
        </nav>
      </TooltipProvider>

      {/* Active scope pills (only shown when non-default so sidebar stays identical to Figma by default) */}
      {!collapsed && (anveshanScope !== 'all' || testerScope !== 'all') && (
        <div className="px-3 pb-2 flex flex-wrap gap-1.5">
          {anveshanScope !== 'all' && (
            <button
              type="button"
              onClick={() => cycleScope(anveshanScope, setAnveshanScope)}
              className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/30"
              title="Click to cycle Anveshan scope"
            >
              <Sprout className="h-3 w-3" />
              {anveshanScope === 'only' ? 'Anveshan only' : 'No Anveshan'}
            </button>
          )}
          {testerScope !== 'all' && (
            <button
              type="button"
              onClick={() => cycleScope(testerScope, setTesterScope)}
              className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-2.5 py-0.5 text-[11px] font-medium text-amber-200 hover:bg-amber-400/30"
              title="Click to cycle Tester scope"
            >
              <FlaskConical className="h-3 w-3" />
              {testerScope === 'only' ? 'Testers only' : 'No testers'}
            </button>
          )}
        </div>
      )}

      {/* Bottom Profile Card (exact Figma match) */}
      <div className={cn('shrink-0 pb-4 pt-2', collapsed ? 'px-2' : 'px-3')}>
        <div
          className={cn(
            'flex items-center rounded-[12px] bg-white/[0.06]',
            collapsed ? 'justify-center p-2' : 'gap-[10px] px-3 py-3',
          )}
          title={collapsed ? user?.name || user?.mobileNumber : undefined}
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F2B544] text-[12px] font-bold text-[#2B1D00]">
            {initials}
          </div>
          {!collapsed && (
            <>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-semibold leading-[1.25] text-white">
                  {user?.name || 'Admin'}
                </p>
                <p className="truncate text-[11.5px] leading-[1.25] text-[#8FAA99] mt-0.5">
                  {roleLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLogoutConfirmOpen(true)}
                title={t('profile.signOut')}
                aria-label={t('profile.signOut')}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#9CB5A6] transition-colors hover:bg-white/10 hover:text-white"
              >
                <LogOut className="h-[17px] w-[17px]" />
              </button>
            </>
          )}
        </div>
      </div>

      <SignOutDialog open={logoutConfirmOpen} onOpenChange={setLogoutConfirmOpen} />
    </aside>
  )
}
