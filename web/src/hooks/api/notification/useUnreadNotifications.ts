import { useEffect, useState } from 'react'
import { notificationApi } from '@/services/api'

/**
 * Unread notification count for the public shell. Refreshes whenever the route changes
 * (except on the notifications page itself) so the badge catches up after notifications are read.
 */
export function useUnreadNotifications(pathname: string, enabled: boolean): number {
  const [unread, setUnread] = useState(0)

  useEffect(() => {
    if (!enabled || pathname === '/home/notifications') return
    let alive = true
    notificationApi
      .getNotifications({ page: 1, limit: 1 })
      .then((res) => {
        if (alive) setUnread(res.unread)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [pathname, enabled])

  return unread
}
