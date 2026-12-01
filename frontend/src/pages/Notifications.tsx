import { useInfiniteQuery } from '@tanstack/react-query'
import { CheckCheck } from 'lucide-react'
import { Tabs } from 'radix-ui'
import { useSearchParams } from 'react-router'

import { listNotifications } from '@/api/notifications'
import { NoticeItem } from '@/app/NoticeItem'
import { useMarkRead, useUnreadCount } from '@/app/useNotices'
import { ErrorNote } from '@/components/ErrorNote'

import './notifications/notifications.css'

/** Everything that happened to documents you belong to, newest first; Unread is a filter in the address. */
export function Notifications() {
  const [params, setParams] = useSearchParams()
  const unreadOnly = params.get('show') === 'unread'
  const count = useUnreadCount()
  const unread = count.data?.unread ?? 0
  const mark = useMarkRead()

  return (
    <main className="notifications">
      <title>Notifications · Inkstep</title>
      <section className="page-band" aria-labelledby="notifications-title">
        <h1 id="notifications-title" className="page-band__title">
          Notifications.
        </h1>
        <button
          type="button"
          className="tag tag--large"
          // aria-disabled, not disabled: once everything is read it stays focused (accessibility audit).
          aria-disabled={unread === 0 || mark.all.isPending || undefined}
          onClick={() => unread > 0 && !mark.all.isPending && mark.all.mutate()}
        >
          <CheckCheck aria-hidden size={18} /> Mark all read
        </button>
      </section>

      <div className="notifications__body">
        <Tabs.Root value={unreadOnly ? 'unread' : 'all'} onValueChange={(v) => setParams(v === 'unread' ? { show: 'unread' } : {})}>
          <Tabs.List className="tabs__list" aria-label="Which notifications">
            <Tabs.Trigger value="all" className="tabs__tab">
              All
            </Tabs.Trigger>
            <Tabs.Trigger value="unread" className="tabs__tab">
              Unread{unread > 0 && <span className="tabs__count"> {unread}</span>}
            </Tabs.Trigger>
          </Tabs.List>
          <Tabs.Content value="all" className="tabs__panel">
            {!unreadOnly && <NoticeList unreadOnly={false} onMarkRead={(id) => mark.one.mutate(id)} />}
          </Tabs.Content>
          <Tabs.Content value="unread" className="tabs__panel">
            {unreadOnly && <NoticeList unreadOnly onMarkRead={(id) => mark.one.mutate(id)} />}
          </Tabs.Content>
        </Tabs.Root>
      </div>
    </main>
  )
}

function NoticeList({ unreadOnly, onMarkRead }: { unreadOnly: boolean; onMarkRead: (id: number) => void }) {
  const mark = useMarkRead()
  const pages = useInfiniteQuery({
    queryKey: ['notifications', 'list', { unreadOnly, limit: 20 }],
    queryFn: ({ pageParam, signal }) => listNotifications({ unreadOnly, limit: 20, offset: pageParam }, signal),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.offset + last.items.length < last.total ? last.offset + last.items.length : undefined),
    meta: { silent: true },
  })

  if (pages.isPending) return <p role="status" className="notifications__state">Loading your notifications…</p>
  if (pages.isError) return <ErrorNote error={pages.error} retry={() => void pages.refetch()} />

  const items = pages.data.pages.flatMap((page) => page.items)
  if (items.length === 0) {
    return (
      <p className="notifications__state">
        {unreadOnly
          ? 'Nothing unread. You’re up to date.'
          : 'Nothing yet. When someone saves a version of a document you belong to, shares one with you or changes your role, it shows here.'}
      </p>
    )
  }
  return (
    <>
      <ul className="notices" aria-label="Notifications">
        {items.map((notice) => (
          <NoticeItem
            key={notice.id}
            notice={notice}
            onOpen={() => {
              if (!notice.read_at) mark.one.mutate(notice.id)
            }}
            onMarkRead={() => onMarkRead(notice.id)}
          />
        ))}
      </ul>
      {pages.hasNextPage && (
        <button type="button" className="text-button" onClick={() => void pages.fetchNextPage()} disabled={pages.isFetchingNextPage}>
          {pages.isFetchingNextPage ? 'Loading…' : 'Show earlier notifications'}
        </button>
      )}
    </>
  )
}
