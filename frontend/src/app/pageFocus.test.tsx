import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'

import { sessionKey } from '@/auth/session'

import { AppLayout } from './AppLayout'

// Moving to another page puts focus on its heading, so the next Tab starts there and a screen
// reader says where the visitor is (Phase 10 accessibility audit: focus was left on the page).

afterEach(() => vi.unstubAllGlobals())

const asha = { id: 1, name: 'Asha Rao', email: 'asha@example.com', created_at: '2026-11-27T00:00:00Z', is_demo: false }

/** A page whose heading arrives late, as a document's does once its data is in. */
function SlowPage() {
  const [ready, setReady] = useState(false)
  if (!ready) setTimeout(() => setReady(true), 30)
  return <main>{ready ? <h1>Lease.</h1> : <p role="status">Opening…</p>}</main>
}

function mount(at: string) {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ items: [], total: 0, unread: 0, limit: 4, offset: 0 }), { status: 200 })))
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  client.setQueryData(sessionKey, asha)
  const router = createMemoryRouter(
    [
      {
        element: <AppLayout />,
        children: [
          { path: '/documents', element: <main><h1>Documents.</h1></main> },
          { path: '/documents/:id', element: <SlowPage /> },
        ],
      },
    ],
    { initialEntries: [at] },
  )
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return router
}

test('arriving at the first page leaves focus where the browser put it', async () => {
  mount('/documents')
  await screen.findByRole('heading', { level: 1, name: 'Documents.' })
  await act(async () => new Promise((resolve) => setTimeout(resolve, 50)))
  expect(document.activeElement).toBe(document.body)
})

test('moving to another page focuses its heading, once the heading is there', async () => {
  const router = mount('/documents')
  await screen.findByRole('heading', { level: 1, name: 'Documents.' })
  await act(async () => router.navigate('/documents/9'))
  const heading = await screen.findByRole('heading', { level: 1, name: 'Lease.' })
  await waitFor(() => expect(document.activeElement).toBe(heading))
  expect(heading.getAttribute('tabindex')).toBe('-1')
})

test('a change of query on the same page (a filter, a version) does not move focus', async () => {
  const router = mount('/documents')
  const heading = await screen.findByRole('heading', { level: 1, name: 'Documents.' })
  await act(async () => router.navigate('/documents?q=lease'))
  await act(async () => new Promise((resolve) => setTimeout(resolve, 50)))
  expect(document.activeElement).not.toBe(heading)
})
