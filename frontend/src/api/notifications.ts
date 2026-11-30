import { api } from '@/api/client'
import type { components } from '@/api/schema'

export type Notice = components['schemas']['NotificationItem']
export type NoticePage = components['schemas']['NotificationPage']

export function listNotifications(
  { unreadOnly = false, limit = 20, offset = 0 }: { unreadOnly?: boolean; limit?: number; offset?: number },
  signal?: AbortSignal,
) {
  const query = new URLSearchParams({ limit: String(limit), offset: String(offset) })
  if (unreadOnly) query.set('unread_only', 'true')
  return api<NoticePage>(`/notifications?${query}`, { signal })
}

export const unreadCount = (signal?: AbortSignal) =>
  api<components['schemas']['UnreadCount']>('/notifications/unread-count', { signal })

export const markRead = (id: number) => api<Notice>(`/notifications/${id}/read`, { method: 'POST' })

export const markAllRead = () =>
  api<components['schemas']['ReadAllResponse']>('/notifications/read-all', { method: 'POST' })

/** Where a notice leads: the version it is about, the document, or nowhere (a deleted document). */
export function noticeHref(notice: Notice): string | null {
  if (notice.document_id === null || notice.document_id === undefined) return null
  if (notice.kind === 'removed_from_document' || notice.kind === 'document_deleted') return null
  return notice.version_number
    ? `/documents/${notice.document_id}?v=${notice.version_number}`
    : `/documents/${notice.document_id}`
}
