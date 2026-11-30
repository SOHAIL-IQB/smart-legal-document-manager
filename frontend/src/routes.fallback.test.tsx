import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'

import { routes } from './routes'

// Its own file: React Router warns once per module, so an earlier test could hide the warning.

afterEach(() => vi.restoreAllMocks())

test('opening a lazily loaded page directly announces loading, with no fallback warning', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const router = createMemoryRouter(routes, { initialEntries: ['/sign-in'] })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  // While the page's code arrives, a screen reader hears that something is loading.
  expect(screen.getByRole('status').textContent).toBe('Loading…')
  expect(await screen.findByRole('heading', { level: 1 })).toBeTruthy()
  expect(warn.mock.calls.flat().join(' ')).not.toMatch(/HydrateFallback/)
})
