import { useQuery } from '@tanstack/react-query'
import { Bell } from 'lucide-react'
import { Popover } from 'radix-ui'
import { useState } from 'react'
import { Link } from 'react-router'

import { listNotifications } from '@/api/notifications'

import { NoticeItem } from './NoticeItem'
import { useMarkRead, useUnreadCount } from './useNotices'

const LATEST = 4 // whole notices fit the slip; the rest are a click away

/** The header's Notifications tag: the unread count, and the latest notices in a washi slip. */
export function Inbox() {
  const [open, setOpen] = useState(false)
  const count = useUnreadCount()
  const unread = count.data?.unread ?? 0
  const latest = useQuery({
    queryKey: ['notifications', 'list', { unreadOnly: false, limit: LATEST }],
    queryFn: ({ signal }) => listNotifications({ limit: LATEST }, signal),
    enabled: open,
    meta: { silent: true },
  })
  const mark = useMarkRead()

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      {/* Named by its content, "Notifications, 2 unread", which starts with the visible word
          (WCAG 2.5.3). An aria-label over the visible word and count failed axe's check; the
          spoken name is one phrase so every engine reads it the same. */}
      <Popover.Trigger className="tag">
        <Bell aria-hidden size={15} />
        <span aria-hidden="true">Notifications</span>
        {unread > 0 && (
          <span className="tag__count" aria-hidden="true">
            {unread}
          </span>
        )}
        <span className="sr-only">{unread ? `Notifications, ${unread} unread` : 'Notifications'}</span>
      </Popover.Trigger>
      <p className="sr-only" aria-live="polite">
        {unread ? `${unread} unread ${unread === 1 ? 'notification' : 'notifications'}` : ''}
      </p>
      <Popover.Portal>
        <Popover.Content className="inbox" align="end" sideOffset={8} aria-label="Notifications">
          <div className="inbox__head">
            <h2 className="inbox__title">Notifications</h2>
            <button
              type="button"
              className="text-button"
              // aria-disabled, not disabled: once everything is read it stays focused (accessibility audit).
              aria-disabled={unread === 0 || mark.all.isPending || undefined}
              onClick={() => unread > 0 && !mark.all.isPending && mark.all.mutate()}
            >
              Mark all read
            </button>
          </div>
          {latest.isPending ? (
            <p role="status" className="inbox__empty">
              Loading…
            </p>
          ) : latest.isError ? (
            <p className="inbox__empty">The notifications couldn’t be loaded. Try again in a moment.</p>
          ) : latest.data.items.length === 0 ? (
            <p className="inbox__empty">Nothing yet. You’ll hear here when a document you belong to changes.</p>
          ) : (
            <ul className="notices notices--compact" aria-label="Latest notifications">
              {latest.data.items.map((notice) => (
                <NoticeItem
                  key={notice.id}
                  notice={notice}
                  onOpen={() => {
                    if (!notice.read_at) mark.one.mutate(notice.id)
                    setOpen(false)
                  }}
                />
              ))}
            </ul>
          )}
          <Link to="/notifications" className="text-button inbox__all" onClick={() => setOpen(false)}>
            See all notifications
          </Link>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
