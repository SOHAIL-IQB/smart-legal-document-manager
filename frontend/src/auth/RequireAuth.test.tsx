import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'

import { RequireAuth } from './RequireAuth'

afterEach(() => vi.unstubAllGlobals())

function SignInProbe() {
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from
  return <p>sign-in page, return to {from}</p>
}

function renderAt(path: string) {
  const router = createMemoryRouter(
    [
      { path: '/sign-in', element: <SignInProbe /> },
      {
        element: <RequireAuth />,
        children: [{ path: '/documents', element: <p>the documents</p> }],
      },
    ],
    { initialEntries: [path] },
  )
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

// Answers the session endpoint only, so a test fails if the guard asks anything else.
const sessionAnswer = (user: unknown) =>
  vi.fn(async (url: string) =>
    url === '/api/auth/session'
      ? new Response(JSON.stringify({ user }), { status: 200 })
      : new Response('{}', { status: 404 }),
  )

test('a signed-out visitor goes to sign-in, remembering where they were going', async () => {
  vi.stubGlobal('fetch', sessionAnswer(null))
  renderAt('/documents?q=lease')
  expect(await screen.findByText('sign-in page, return to /documents?q=lease')).toBeTruthy()
  expect(screen.queryByText('the documents')).toBeNull()
})

test('a signed-in user sees the page', async () => {
  vi.stubGlobal('fetch', sessionAnswer({ id: 1, name: 'Asha', email: 'a@x.example', created_at: '2026-11-27T00:00:00Z' }))
  renderAt('/documents')
  expect(await screen.findByText('the documents')).toBeTruthy()
})

test('while the session is being checked, a status says so', () => {
  vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})))
  renderAt('/documents')
  expect(screen.getByRole('status').textContent).toMatch(/checking/i)
})

test('if the session check itself fails, the guard says so, neither admitting nor sending away', async () => {
  let down = true
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      down
        ? new Response(JSON.stringify({ error: { code: 'internal_error', message: 'Something went wrong on our side.', details: null, request_id: 'req-42' } }), { status: 500 })
        : new Response(JSON.stringify({ user: { id: 1, name: 'Asha Rao', email: 'asha@example.com', created_at: '2026-11-27T00:00:00Z' } }), { status: 200 }),
    ),
  )
  renderAt('/documents')
  const alert = await screen.findByRole('alert')
  expect(alert.textContent).toContain('Something went wrong on our side.')
  expect(alert.textContent).toContain('Reference: req-42')
  expect(screen.queryByText('the documents')).toBeNull()
  expect(screen.queryByText(/sign-in page/)).toBeNull()

  down = false
  await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('the documents')).toBeTruthy()
})
