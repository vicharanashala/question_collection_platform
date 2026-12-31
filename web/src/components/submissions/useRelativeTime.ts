import { useTranslation } from 'react-i18next'

/** Returns a formatter for ISO timestamps: "just now", "5m ago", "3h ago", "2 days ago", then a short date. */
export function useRelativeTime() {
  const { t } = useTranslation()
  return (s: string) => {
    try {
      const d = new Date(s)
      const now = new Date()
      const diffMs = Math.max(0, now.getTime() - d.getTime())
      const diffMin = Math.floor(diffMs / 60000)
      const diffH = Math.floor(diffMs / 3600000)
      if (diffMin < 1) return t('common.justNow')
      if (diffH < 1) return t('common.minutesAgo', { count: diffMin })
      if (diffH < 24) return t('common.hoursAgo', { count: diffH })
      const days = Math.floor(diffH / 24)
      if (days < 7) return t('common.daysAgo', { count: days })
      return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    } catch { return s }
  }
}
