import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'

import { noticeHref, type Notice } from '@/api/notifications'
import { AppLayout } from '@/app/AppLayout'
import { sessionKey } from '@/auth/session'

import { Account } from './Account'
import { NotFound } from './NotFound'
import { Notifications } from './Notifications'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const asha = { id: 1, name: 'Asha Rao', email: 'asha@example.com', created_at: '2026-11-01T09:00:00Z', is_demo: false }
const HOUR = 3600_000
const ago = (h: number) => new Date(Date.now() - h * HOUR).toISOString()

function notice(id: number, extra: Record<string, unknown> = {}) {
  return {
    id,
    kind: 'version_created',
    message: `Chloe Martin saved version ${id} of “Master Services Agreement”.`,
    actor_id: 3,
    actor_name: 'Chloe Martin',
    document_id: 9,
    version_number: id,
    created_at: ago(id),
    read_at: null,
    ...extra,
  }
}

type Call = { method: string; url: string; body: unknown }

function fakeApi({ demo = false } = {}) {
  const calls: Call[] = []
  const state = {
    notices: [
      notice(5),
      notice(4),
      notice(3, { read_at: ago(1) }),
      notice(2, { kind: 'document_deleted', message: 'Ben Carter deleted “Old NDA”.', document_id: null, version_number: null, read_at: ago(1) }),
    ],
    deleteAnswer: 'ok' as 'ok' | 'wrong' | 'owner' | 'tries',
  }
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
  const problem = (status: number, code: string, message: string, details?: unknown) =>
    json({ error: { code, message, details, request_id: 'req-3' } }, status)
  const unread = () => state.notices.filter((n) => !n.read_at).length

  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const method = (init.method ?? 'GET').toUpperCase()
      const body = typeof init.body === 'string' ? JSON.parse(init.body) : init.body
      calls.push({ method, url, body })
      const u = new URL(url, 'http://x')
      const path = u.pathname
      if (path === '/api/auth/session') return json({ user: { ...asha, is_demo: demo } })
      if (path === '/api/demo/workspaces/current') {
        return demo
          ? json({ workspace: { id: 5, expires_at: new Date(Date.now() + 20 * HOUR).toISOString() }, accounts: [] })
          : problem(404, 'not_found', 'Not a demo account.')
      }
      if (path === '/api/notifications/unread-count') return json({ unread: unread() })
      if (path === '/api/notifications' && method === 'GET') {
        const onlyUnread = u.searchParams.get('unread_only') === 'true'
        const items = state.notices.filter((n) => !onlyUnread || !n.read_at)
        const limit = Number(u.searchParams.get('limit') ?? 20)
        return json({ items: items.slice(0, limit), total: items.length, unread: unread(), limit, offset: 0 })
      }
      if (path === '/api/notifications/read-all' && method === 'POST') {
        const updated = unread()
        state.notices.forEach((n) => (n.read_at ??= new Date().toISOString()))
        return json({ updated })
      }
      const read = path.match(/^\/api\/notifications\/(\d+)\/read$/)
      if (read && method === 'POST') {
        const n = state.notices.find((x) => x.id === Number(read[1]))!
        n.read_at ??= new Date().toISOString()
        return json(n)
      }
      if (path === '/api/auth/me/export') {
        return new Response(JSON.stringify({ format_version: 1 }), {
          status: 200,
          headers: { 'Content-Disposition': 'attachment; filename="inkstep-export-1-2026-11-30.json"' },
        })
      }
      if (path === '/api/auth/me' && method === 'DELETE') {
        if (state.deleteAnswer === 'wrong') return problem(403, 'forbidden', 'That password is incorrect.')
        if (state.deleteAnswer === 'tries') return problem(429, 'rate_limited', 'Too many wrong passwords. Try again in 30 seconds.')
        if (state.deleteAnswer === 'owner') {
          return problem(
            409,
            'conflict',
            'You are the last owner of documents other people still use. Make someone else an owner, or delete those documents, then try again.',
            { documents: [{ id: 9, title: 'Master Services Agreement' }] },
          )
        }
        return new Response(null, { status: 204 })
      }
      return json({ items: [], total: 0, limit: 20, offset: 0 })
    }),
  )
  return { calls, state }
}

function renderAt(path: string, { signedIn = true, demo = false } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  client.setQueryData(sessionKey, signedIn ? { ...asha, is_demo: demo } : null)
  const router = createMemoryRouter(
    [
      {
        element: <AppLayout />,
        children: [
          { path: '/documents', element: <p>the register</p> },
          { path: '/documents/:id', element: <p>a document</p> },
          { path: '/notifications', element: <Notifications /> },
          { path: '/account', element: <Account /> },
        ],
      },
      { path: '/', element: <p>the landing page</p> },
      { path: '*', element: <NotFound /> },
    ],
    { initialEntries: [path] },
  )
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return { client, router, user: userEvent.setup() }
}

// --- the inbox in the header -------------------------------------------------------------------

test('the header names the unread count; the inbox opens the notice’s version and clears it', async () => {
  const { calls } = fakeApi()
  const { router, user } = renderAt('/documents')
  const trigger = await screen.findByRole('button', { name: 'Notifications, 2 unread' })
  await user.click(trigger)
  const inbox = await screen.findByRole('dialog', { name: 'Notifications' })
  const items = await within(inbox).findAllByRole('listitem')
  expect(items).toHaveLength(4)
  expect(within(items[0]).getByText('Unread')).toBeTruthy()
  expect(within(items[2]).queryByText('Unread')).toBeNull()
  expect(calls.some((c) => c.url.startsWith('/api/notifications?') && c.url.includes('limit=4'))).toBe(true)

  await user.click(within(items[0]).getByRole('link', { name: /saved version 5/ }))
  await waitFor(() => expect(router.state.location.pathname + router.state.location.search).toBe('/documents/9?v=5'))
  expect(calls.some((c) => c.method === 'POST' && c.url === '/api/notifications/5/read')).toBe(true)
  expect(await screen.findByRole('button', { name: 'Notifications, 1 unread' })).toBeTruthy()
})

test('mark all read from the inbox; See all opens the page', async () => {
  fakeApi()
  const { router, user } = renderAt('/documents')
  await user.click(await screen.findByRole('button', { name: 'Notifications, 2 unread' }))
  const inbox = await screen.findByRole('dialog', { name: 'Notifications' })
  const markAll = within(inbox).getByRole('button', { name: 'Mark all read' })
  await user.click(markAll)
  expect(await screen.findByRole('button', { name: 'Notifications' })).toBeTruthy() // no count left
  // Nothing left to mark, yet still focused inside the open inbox (accessibility audit).
  expect(markAll.getAttribute('aria-disabled')).toBe('true')
  expect(document.activeElement).toBe(markAll)
  await user.click(within(screen.getByRole('dialog', { name: 'Notifications' })).getByRole('link', { name: 'See all notifications' }))
  await waitFor(() => expect(router.state.location.pathname).toBe('/notifications'))
})

// --- the notifications page --------------------------------------------------------------------

test('a notice leads to its version, its document, or nowhere once you no longer have it', () => {
  const at = (extra: Record<string, unknown>) => noticeHref(notice(1, extra) as unknown as Notice)
  expect(at({ version_number: 5 })).toBe('/documents/9?v=5')
  expect(at({ kind: 'document_shared', version_number: null })).toBe('/documents/9')
  // removed from it, the document still exists but would only answer 404
  expect(at({ kind: 'removed_from_document', version_number: null })).toBeNull()
  expect(at({ kind: 'document_deleted', version_number: null })).toBeNull()
})

test('the page lists every notice, with Unread as a filter in the address', async () => {
  const { calls } = fakeApi()
  const { router, user } = renderAt('/notifications')
  expect(await screen.findByRole('heading', { level: 1, name: 'Notifications.' })).toBeTruthy()
  expect(document.title).toBe('Notifications · Inkstep')
  const list = await screen.findByRole('list', { name: 'Notifications' })
  expect(within(list).getAllByRole('listitem')).toHaveLength(4)
  // a deleted document's notice has nowhere to go
  expect(within(within(list).getAllByRole('listitem')[3]).queryByRole('link')).toBeNull()

  await user.click(screen.getByRole('tab', { name: /^Unread/ }))
  expect(router.state.location.search).toBe('?show=unread')
  await waitFor(() => expect(within(screen.getByRole('list', { name: 'Notifications' })).getAllByRole('listitem')).toHaveLength(2))
  expect(calls.some((c) => c.url.includes('unread_only=true'))).toBe(true)
})

test('mark one read, or all, from the page', async () => {
  const { calls } = fakeApi()
  const { user } = renderAt('/notifications')
  const list = await screen.findByRole('list', { name: 'Notifications' })
  await user.click(within(list).getAllByRole('button', { name: /^Mark read/ })[0])
  await waitFor(() => expect(calls.some((c) => c.method === 'POST' && c.url === '/api/notifications/5/read')).toBe(true))
  await waitFor(() => expect(within(list).getAllByText('Unread')).toHaveLength(1))
  // Its button is gone; focus is on the notice itself, not the page (accessibility audit).
  expect(document.activeElement?.textContent).toContain('saved version 5')

  const markAll = screen.getByRole('button', { name: 'Mark all read' })
  await user.click(markAll)
  await waitFor(() => expect(within(list).queryAllByText('Unread')).toHaveLength(0))
  expect(markAll.getAttribute('aria-disabled')).toBe('true')
  expect(document.activeElement).toBe(markAll)
  await user.click(markAll)
  expect(calls.filter((c) => c.url === '/api/notifications/read-all')).toHaveLength(1) // a no-op now
})

// --- the account page --------------------------------------------------------------------------

test('the account page shows who you are and downloads your data as a file', async () => {
  const { calls } = fakeApi()
  const created = vi.fn(() => 'blob:export')
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: created, revokeObjectURL: vi.fn() }))
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  const { user } = renderAt('/account')
  expect(await screen.findByRole('heading', { level: 1, name: 'Account.' })).toBeTruthy()
  expect(screen.getByText('asha@example.com')).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Download your data' }))
  await waitFor(() => expect(click).toHaveBeenCalled())
  const anchor = click.mock.instances[0] as unknown as HTMLAnchorElement
  expect(anchor.download).toBe('inkstep-export-1-2026-11-30.json')
  expect(calls.some((c) => c.url === '/api/auth/me/export')).toBe(true)
})

test('deleting needs the password, and says why it was refused', async () => {
  const { state, calls } = fakeApi()
  const { user } = renderAt('/account')
  const password = await screen.findByLabelText('Password', { exact: true })
  const remove = screen.getByRole('button', { name: 'Delete my account' })

  await user.click(remove)
  expect(await screen.findByText('Enter your password to confirm.')).toBeTruthy()
  expect(document.activeElement).toBe(password) // to the field the error is about

  state.deleteAnswer = 'wrong'
  await user.type(password, 'guess')
  await user.click(remove)
  expect(await screen.findByText('That password is incorrect.')).toBeTruthy()
  expect(password.getAttribute('aria-invalid')).toBe('true')
  expect(document.activeElement).toBe(password)

  state.deleteAnswer = 'owner'
  await user.click(remove)
  const alert = await screen.findByRole('alert')
  expect(alert.textContent).toContain('last owner')
  expect(within(alert).getByRole('link', { name: 'Master Services Agreement' }).getAttribute('href')).toBe('/documents/9')

  state.deleteAnswer = 'tries'
  await user.click(remove)
  expect((await screen.findByRole('alert')).textContent).toContain('Try again in 30 seconds')
  expect(calls.filter((c) => c.method === 'DELETE').at(-1)?.body).toEqual({ password: 'guess' })
})

test('a deleted account signs out and leaves for the start', async () => {
  fakeApi()
  const { client, router, user } = renderAt('/account')
  await user.type(await screen.findByLabelText('Password', { exact: true }), 'correct horse')
  await user.click(screen.getByRole('button', { name: 'Delete my account' }))
  await waitFor(() => expect(router.state.location.pathname).toBe('/'))
  expect(client.getQueryData(sessionKey)).toBeNull()
  expect(client.getQueryCache().getAll().map((q) => q.queryKey[0])).toEqual(['session'])
})

test('a demo account explains that its workspace deletes itself', async () => {
  fakeApi({ demo: true })
  renderAt('/account', { demo: true })
  expect(await screen.findByText(/deleted with its workspace/i)).toBeTruthy()
  expect(screen.queryByLabelText('Password', { exact: true })).toBeNull()
  expect(screen.getByRole('button', { name: 'Download your data' })).toBeTruthy()
})

test('a member is never asked about a demo workspace: no request, so no 404 in the console', async () => {
  const { calls } = fakeApi()
  const { user } = renderAt('/account')
  expect(await screen.findByRole('heading', { level: 1, name: 'Account.' })).toBeTruthy()
  await user.click(screen.getByRole('button', { name: /Asha Rao/ })) // the account menu
  expect(await screen.findByRole('menuitem', { name: 'Sign out' })).toBeTruthy()
  expect(calls.filter((c) => c.url.startsWith('/api/demo/'))).toEqual([])
  expect(screen.getByLabelText('Password', { exact: true })).toBeTruthy() // the member's deletion form
})

// --- the 404 ---------------------------------------------------------------------------------

test('an unknown address says so and offers the ways back', async () => {
  fakeApi()
  renderAt('/no/such/page', { signedIn: false })
  expect(await screen.findByRole('heading', { level: 1, name: 'No such page.' })).toBeTruthy()
  expect(document.title).toBe('Page not found · Inkstep')
  expect(screen.getByText('/no/such/page')).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Go to the start' }).getAttribute('href')).toBe('/')
  expect(screen.queryByRole('link', { name: 'Your documents' })).toBeNull()
})

test('signed in, the 404 also offers your documents', async () => {
  fakeApi()
  renderAt('/no/such/page')
  expect((await screen.findByRole('link', { name: 'Your documents' })).getAttribute('href')).toBe('/documents')
})
