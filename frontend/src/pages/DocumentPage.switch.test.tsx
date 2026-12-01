import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'

import { sessionKey } from '@/auth/session'

import { DocumentPage } from './DocumentPage'

// Moving from one document to another without leaving the page (the inbox, the palette, a link):
// nothing begun on the first may carry over to the second. Found by the Phase 10 code review.

afterEach(() => vi.unstubAllGlobals())

const asha = { id: 1, name: 'Asha Rao', email: 'asha@demo.example', created_at: '2026-11-27T00:00:00Z' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

const version = (n: number) => ({
  id: n,
  version_number: n,
  edited_by: 1,
  edited_by_name: 'Asha Rao',
  change_note: null,
  content_hash: `h${n}`,
  created_at: '2026-11-27T00:00:00Z',
  source: 'manual',
  source_filename: null,
  restored_from: null,
  word_count: 4,
  is_deleted: false,
  deleted_at: null,
  deleted_by: null,
})

const summary = (id: number) => ({
  id,
  title: `Agreement ${id}`,
  created_at: '2026-11-27T00:00:00Z',
  updated_at: '2026-11-27T00:00:00Z',
  created_by: 1,
  created_by_name: 'Asha Rao',
  my_role: 'owner',
  latest_version: 1,
  version_count: 1,
  word_count: 4,
})

function fakeApi() {
  const writes: { url: string; body: unknown }[] = []
  const requests: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      requests.push(url)
      const match = url.match(/^\/api\/documents\/(\d+)(.*)$/)
      if (!match) return json({ items: [], total: 0, limit: 20, offset: 0 })
      const [, id, rest] = match
      if (init.method === 'POST') {
        writes.push({ url, body: JSON.parse(String(init.body)) })
        return json({ document_id: Number(id), version: 2, message: 'Version 2 saved.' }, 201)
      }
      if (rest === '') return json(summary(Number(id)))
      if (rest.startsWith('/versions?')) return json([version(1)])
      if (rest === '/versions/1') return json({ ...version(1), content: `The text of agreement ${id}.` })
      return json([])
    }),
  )
  return { writes, requests }
}

function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  client.setQueryData(sessionKey, asha)
  const router = createMemoryRouter([{ path: '/documents/:documentId', element: <DocumentPage /> }], {
    initialEntries: [path],
  })
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return { router, user: userEvent.setup() }
}

test('a draft begun on one document is not carried to the next, nor saved into it', async () => {
  const { writes } = fakeApi()
  const { router, user } = renderAt('/documents/20')
  await screen.findByRole('heading', { level: 1, name: 'Agreement 20.' }) // now cached

  await router.navigate('/documents/10')
  await screen.findByRole('heading', { level: 1, name: 'Agreement 10.' })
  await user.click(screen.getByRole('button', { name: 'New version' }))
  const draft = await screen.findByLabelText('Text of the new version')
  await waitFor(() => expect((draft as HTMLTextAreaElement).disabled).toBe(false))
  await user.clear(draft)
  await user.type(draft, 'A draft meant for agreement 10')

  await router.navigate('/documents/20') // a notice in the inbox, or the palette
  await screen.findByRole('heading', { level: 1, name: 'Agreement 20.' })
  expect(screen.queryByLabelText('Text of the new version')).toBeNull()
  expect(await screen.findByText('The text of agreement 20.')).toBeTruthy()
  expect(writes).toEqual([])
})

test('an address that is not a document number reads as not found, without asking the API', async () => {
  const { requests } = fakeApi()
  renderAt('/documents/abc')
  expect(await screen.findByRole('heading', { name: 'This document isn’t available' })).toBeTruthy()
  expect(requests.filter((url) => url.startsWith('/api/documents'))).toEqual([])
})
