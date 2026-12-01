import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'

import { api } from '@/api/client'
import { createQueryClient } from '@/lib/queryClient'
import { Documents } from '@/pages/Documents'
import { SignIn } from '@/pages/SignIn'

import { RequireAuth } from './RequireAuth'
import { sessionKey } from './session'

// How a session begins and ends, with the real guard mounted: found by the Phase 10 code review.

afterEach(() => vi.unstubAllGlobals())

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const asha = { id: 1, name: 'Asha Rao', email: 'asha@example.com', created_at: '2026-11-27T00:00:00Z', is_demo: false }
const ben = { id: 2, name: 'Ben Carter', email: 'ben@example.com', created_at: '2026-11-27T00:00:00Z', is_demo: false }

function mount(client: QueryClient, routes: Parameters<typeof createMemoryRouter>[0], at: string) {
  const router = createMemoryRouter(routes, { initialEntries: [at] })
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return router
}

test('a failed background check of the session leaves the signed-in page, and its draft, alone', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>502 Bad Gateway</html>', { status: 502 })))
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  client.setQueryData(sessionKey, asha)
  mount(
    client,
    [{ element: <RequireAuth />, children: [{ path: '/documents', element: <textarea aria-label="Draft" defaultValue="An hour of edits" /> }] }],
    '/documents',
  )
  expect(await screen.findByLabelText('Draft')).toBeTruthy()
  // What a refetch on window focus does once the session is stale, during an API restart.
  await act(async () => {
    await client.refetchQueries({ queryKey: sessionKey })
  })
  expect(client.getQueryState(sessionKey)?.status).toBe('error')
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50)) // the query tells the page on a later tick
  })
  expect((screen.getByLabelText('Draft') as HTMLTextAreaElement).value).toBe('An hour of edits')
})

test('a new person signing in sees nothing cached for the one before', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === '/api/auth/login') return json({ user: ben, access_token: 't', token_type: 'bearer', expires_in: 60 })
      if (url.startsWith('/api/documents?')) return new Promise<Response>(() => {}) // Ben's list is slow
      return json({ user: null })
    }),
  )
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  // What Asha's tab still holds when her session lapsed and the guard sent the tab to sign in.
  client.setQueryData(['documents', '', undefined, 'updated_at', 'desc', 0], {
    items: [
      {
        id: 7,
        title: 'Confidential settlement',
        created_at: '2026-11-27T00:00:00Z',
        updated_at: '2026-11-27T00:00:00Z',
        created_by: 1,
        created_by_name: 'Asha Rao',
        my_role: 'owner',
        latest_version: 1,
        version_count: 1,
        word_count: 1,
      },
    ],
    total: 1,
    limit: 20,
    offset: 0,
  })
  client.setQueryData(sessionKey, null)
  mount(
    client,
    [
      { path: '/sign-in', element: <SignIn /> },
      { element: <RequireAuth />, children: [{ path: '/documents', element: <Documents /> }] },
    ],
    '/sign-in',
  )
  const user = userEvent.setup()
  await user.type(screen.getByLabelText('Email'), ben.email)
  await user.type(screen.getByLabelText('Password', { exact: true }), 'bens password')
  await user.click(screen.getByRole('button', { name: 'Sign in' }))
  await screen.findByRole('heading', { level: 1, name: 'Documents.' })
  expect(screen.queryByText('Confidential settlement')).toBeNull()
})

function Secret() {
  const secret = useQuery({ queryKey: ['secret'], queryFn: () => api<{ text: string }>('/secret') })
  return <p>{secret.data?.text ?? 'Loading the secret…'}</p>
}

test('a 401 while signed in ends the session: nothing cached stays, and sign-in offers the way back', async () => {
  let expired = false
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === '/api/secret') {
        return expired
          ? json({ error: { code: 'unauthorized', message: 'Not signed in.', details: null, request_id: 'r1' } }, 401)
          : json({ text: 'The settlement figure' })
      }
      return json({ user: null })
    }),
  )
  const client = createQueryClient()
  client.setQueryData(sessionKey, asha)
  const router = mount(
    client,
    [
      { path: '/sign-in', element: <p>the sign-in page</p> },
      { element: <RequireAuth />, children: [{ path: '/vault', element: <Secret /> }] },
    ],
    '/vault?tab=1',
  )
  expect(await screen.findByText('The settlement figure')).toBeTruthy()

  expired = true // the session lapsed on the server
  await act(async () => {
    await client.refetchQueries({ queryKey: ['secret'] })
  })
  expect(await screen.findByText('the sign-in page')).toBeTruthy()
  expect(router.state.location.state).toEqual({ from: '/vault?tab=1' })
  expect(client.getQueryData(sessionKey)).toBeNull()
  expect(client.getQueryCache().getAll().map((q) => q.queryKey[0])).toEqual(['session'])
})

test('a 401 while signed out, such as a wrong password, is not treated as a lapsed session', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => json({ error: { code: 'unauthorized', message: 'Wrong email or password.', details: null, request_id: 'r2' } }, 401)),
  )
  const client = createQueryClient()
  client.setQueryData(sessionKey, null)
  client.setQueryData(['documents'], { items: [] })
  await expect(
    client.getMutationCache().build(client, { mutationFn: () => api('/auth/login', { method: 'POST' }), meta: { silent: true } }).execute(undefined),
  ).rejects.toBeTruthy()
  expect(client.getQueryData(['documents'])).toEqual({ items: [] })
})
