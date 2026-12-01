import { useRef } from 'react'
import { Link } from 'react-router'

import { noticeHref, type Notice } from '@/api/notifications'
import { exactTime, timeAgo } from '@/lib/time'

type Props = { notice: Notice; onOpen?: () => void; onMarkRead?: () => void }

/** One notice: the API's own words, leading to the version it is about. Unread by weight and mark. */
export function NoticeItem({ notice, onOpen, onMarkRead }: Props) {
  const href = noticeHref(notice)
  const unread = !notice.read_at
  // Marked read, its button goes: focus stays on this notice instead of falling to the page.
  const message = useRef<HTMLAnchorElement & HTMLSpanElement>(null)
  return (
    <li className="notice" data-unread={unread || undefined}>
      <span className="notice__mark" aria-hidden="true" />
      <span className="notice__body">
        {unread && <span className="sr-only">Unread</span>}
        {href ? (
          <Link ref={message} to={href} className="notice__message" onClick={onOpen}>
            {notice.message}
          </Link>
        ) : (
          <span ref={message} tabIndex={-1} className="notice__message">
            {notice.message}
          </span>
        )}
        <span className="notice__meta">
          <time className="notice__when" dateTime={notice.created_at} title={exactTime(notice.created_at)}>
            {timeAgo(notice.created_at)}
          </time>
          {onMarkRead && unread && (
            <button
              type="button"
              className="text-button notice__read"
              onClick={() => {
                onMarkRead()
                message.current?.focus()
              }}
            >
              Mark read<span className="sr-only">: {notice.message}</span>
            </button>
          )}
        </span>
      </span>
    </li>
  )
}
