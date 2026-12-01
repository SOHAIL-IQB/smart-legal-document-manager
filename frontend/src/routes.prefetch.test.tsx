import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider, type LoaderFunctionArgs, type RouteObject } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'

import { sessionKey } from '@/auth/session'
import { DocumentPage } from '@/pages/DocumentPage'

import { createRoutes, prefetchSession } from './routes'

// Phase 10 V4: a signed-in page's requests start when the visitor navigates, alongside the page's
// code, instead of after every lazy chunk and then one after another.

afterEach(() => vi.unstubAllGlobals())

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 })
const LEASE = {
  id: 9,
  title: 'Lease',
  created_at: '2026-11-27T00:00:00Z',
  updated_at: '2026-11-27T00:00:00Z',
  created_by: 1,
  created_by_name: 'Asha Rao',
  my_role: 'owner',
  latest_version: 1,
  version_count: 1,
  word_count: 0,
}
const asha = { id: 1, name: 'Asha Rao', email: 'asha@example.com', created_at: '2026-11-27T00:00:00Z', is_demo: false }

function fakeApi(user: typeof asha | null) {
  const requests: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      requests.push(url)
      if (url === '/api/auth/session') return json({ user })
      if (url === '/api/documents/9') return json(LEASE)
      return json([])
    }),
  )
  return requests
}

function find(routes: RouteObject[], test: (route: RouteObject) => boolean): RouteObject {
  for (const route of routes) {
    if (test(route)) return route
    const inside = route.children && find(route.children, test)
    if (inside) return inside
  }
  return undefined as unknown as RouteObject
}

const args = (documentId?: string) =>
  ({ params: documentId ? { documentId } : {}, request: new Request('http://x/'), context: {} }) as unknown as LoaderFunctionArgs

async function settled(client: QueryClient) {
  await vi.waitFor(() => expect(client.isFetching()).toBe(0))
}

test('the app starts the session check at once, without waiting for it', async () => {
  const requests = fakeApi(asha)
  const client = new QueryClient()
  expect(prefetchSession(client)).toBeUndefined() // returns at once
  await settled(client)
  expect(requests).toEqual(['/api/auth/session'])
  expect(client.getQueryData(sessionKey)).toEqual(asha)
})

test('opening a document starts its summary, versions and members as soon as the session is known', async () => {
  const requests = fakeApi(asha)
  const client = new QueryClient()
  const route = find(createRoutes(client), (r) => r.path === '/documents/:documentId')
  expect(await (route.loader as (a: LoaderFunctionArgs) => unknown)(args('9'))).toBeNull()
  await settled(client)
  expect(requests.sort()).toEqual([
    '/api/auth/session',
    '/api/documents/9',
    '/api/documents/9/members',
    '/api/documents/9/versions?include_deleted=true',
  ])
  // The same cache entries the page reads, so nothing is asked twice.
  expect(client.getQueryData(['document', 9])).toEqual(LEASE)
  expect(client.getQueryData(['versions', 9])).toEqual([])
  expect(client.getQueryData(['members', 9])).toEqual([])
})

test('signed out, or at an address that is no document, nothing about a document is asked', async () => {
  const requests = fakeApi(null)
  const client = new QueryClient()
  const route = find(createRoutes(client), (r) => r.path === '/documents/:documentId')
  const load = route.loader as (a: LoaderFunctionArgs) => unknown
  load(args('9'))
  load(args('abc'))
  await settled(client)
  expect(requests).toEqual(['/api/auth/session'])
})

test('the page then uses what was prefetched, asking for nothing a second time', async () => {
  const requests = fakeApi(asha)
  const client = new QueryClient()
  const route = find(createRoutes(client), (r) => r.path === '/documents/:documentId')
  ;(route.loader as (a: LoaderFunctionArgs) => unknown)(args('9'))
  await settled(client)
  const router = createMemoryRouter([{ path: '/documents/:documentId', element: <DocumentPage /> }], {
    initialEntries: ['/documents/9'],
  })
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  expect(await screen.findByRole('heading', { level: 1, name: 'Lease.' })).toBeTruthy()
  await settled(client)
  const asked = (url: string) => requests.filter((r) => r === url).length
  expect(asked('/api/documents/9')).toBe(1)
  expect(asked('/api/documents/9/versions?include_deleted=true')).toBe(1)
  expect(asked('/api/documents/9/members')).toBe(1)
})
