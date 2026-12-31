import type { Notification } from '@/types'
import { invalidateCache, request } from '@/services/http'

// ─── Notifications API ─────────────────────────────────────────────────────

export const notificationApi = {
  // getNotifications: (params: { page?: number; limit?: number } = {}) => {
  //   const p = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined)) as Record<string, string>
  //   const qs = new URLSearchParams(p).toString()
  //   return request<{ notifications: Notification[]; unread: number; total: number }>(
  //     `/users/me/notifications${qs ? `?${qs}` : ''}`,
  //   )
  // },

  getNotifications: (params: { page?: number; limit?: number } = {}) => {
    const p = Object.fromEntries(
      Object.entries(params)
        .filter(([, v]) => v !== undefined)
        .map(([key, value]) => [key, String(value)]),
    ) as Record<string, string>;

    const qs = new URLSearchParams(p).toString();

    return request<{
      notifications: Notification[];
      unread: number;
      total: number;
    }>(`/users/me/notifications${qs ? `?${qs}` : ""}`);
  },

  markRead: (id: string) =>
    request<void>(
      `/users/me/notifications/${id}/read`,
      { method: "PATCH" },
      false,
    ).finally(() => invalidateCache("/api/users/me/notifications")),

  markAllRead: () =>
    request<void>(
      `/users/me/notifications/read-all`,
      { method: "PATCH" },
      false,
    ).finally(() => invalidateCache("/api/users/me/notifications")),
};
