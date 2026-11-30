import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'

import type { DocumentSummary, Role } from '@/api/document'

import { ShareDialog } from './dialogs'

// The share dialog on its own: a modal that keeps focus inside and gives it back, every control
// named, and the role selects.

afterEach(() => vi.unstubAllGlobals())

type Call = { method: string; url: string; body: unknown }

function fakeApi() {
  const calls: Call[] = []
  const members = [
    { user_id: 1, name: 'Asha Rao', email: 'asha@demo.example', role: 'owner', added_at: '2026-11-27T00:00:00Z' },
    { user_id: 3, name: 'Chloe Martin', email: 'chloe@demo.example', role: 'viewer', added_at: '2026-11-27T00:00:00Z' },
  ]
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
      calls.push({ method, url, body })
      const json = (data: unknown, status = 200) =>
        new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })
      if (url === '/api/documents/9/members' && method === 'GET') return json(members)
      if (url === '/api/documents/9/members' && method === 'POST') {
        if (body.email === 'chloe@demo.example') {
          return json({ error: { code: 'conflict', message: 'Chloe Martin already has access.', details: null, request_id: 'r1' } }, 409)
        }
        return json({ user_id: 2, name: 'Ben Carter', email: body.email, role: body.role, added_at: '2026-11-30T00:00:00Z' }, 201)
      }
      if (url === '/api/documents/9/members/3' && method === 'PATCH') return json({ ...members[1], role: body.role })
      return json({ error: { code: 'not_found', message: 'No fake.', details: null, request_id: 'r0' } }, 404)
    }),
  )
  return calls
}

const doc = (role: Role) => ({ id: 9, title: 'Master Services Agreement', my_role: role }) as DocumentSummary

/** The dialog as the page uses it: a Share button outside it that opens it. */
function Harness({ role }: { role: Role }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Share
      </button>
      <ShareDialog document={doc(role)} me={1} open={open} onOpenChange={setOpen} />
    </>
  )
}

async function openShare(role: Role = 'owner') {
  const calls = fakeApi()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter([{ path: '/documents/9', element: <Harness role={role} /> }], {
    initialEntries: ['/documents/9'],
  })
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  const user = userEvent.setup()
  const trigger = screen.getByRole('button', { name: 'Share' })
  await user.click(trigger)
  const dialog = await screen.findByRole('dialog')
  await within(dialog).findByRole('list', { name: 'People with access' })
  return { calls, dialog, trigger, user }
}

test('it is a modal named by its title and described; the page behind it is hidden from assistive tech', async () => {
  const { dialog } = await openShare()
  expect(dialog.getAttribute('aria-labelledby')).toBeTruthy()
  expect(screen.getByRole('dialog', { name: 'Share this document' })).toBe(dialog)
  expect(screen.getByRole('dialog', { description: /Owners manage access/ })).toBe(dialog)
  // Radix hides everything outside the dialog: the Share button is out of the accessibility tree
  expect(screen.queryByRole('button', { name: 'Share' })).toBeNull()
})

test('focus moves into the dialog, Tab and Shift+Tab stay inside, and Escape returns it to Share', async () => {
  const { dialog, trigger, user } = await openShare()
  expect(dialog.contains(document.activeElement)).toBe(true)

  for (let i = 0; i < 12; i++) {
    await user.tab()
    expect(dialog.contains(document.activeElement)).toBe(true)
  }
  for (let i = 0; i < 12; i++) {
    await user.tab({ shift: true })
    expect(dialog.contains(document.activeElement)).toBe(true)
  }

  await user.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(document.activeElement).toBe(trigger)
})

test('the close button is named, and closing with it also returns focus to Share', async () => {
  const { dialog, trigger, user } = await openShare()
  await user.click(within(dialog).getByRole('button', { name: 'Close' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(document.activeElement).toBe(trigger)
})

test('every control is named for what and whom it acts on', async () => {
  const { dialog } = await openShare()
  expect(within(dialog).getByRole('textbox', { name: 'Email' })).toBeTruthy()
  expect(within(dialog).getByRole('combobox', { name: 'Role for the new person' })).toBeTruthy()
  expect(within(dialog).getByRole('combobox', { name: 'Role for Chloe Martin' })).toBeTruthy()
  expect(within(dialog).getByRole('button', { name: 'Remove Chloe Martin' })).toBeTruthy()
  expect(within(dialog).getByRole('button', { name: 'Add' })).toBeTruthy()
  // you can't change your own role or remove yourself from here
  expect(within(dialog).queryByRole('combobox', { name: 'Role for Asha Rao' })).toBeNull()
  expect(within(dialog).getByText('(you)')).toBeTruthy()
})

test('the role selects offer owner, editor and viewer; a new person starts as a viewer', async () => {
  const { dialog, calls, user } = await openShare()
  const newRole = within(dialog).getByRole('combobox', { name: 'Role for the new person' }) as HTMLSelectElement
  expect(Array.from(newRole.options).map((o) => [o.value, o.textContent])).toEqual([
    ['owner', 'Owner'],
    ['editor', 'Editor'],
    ['viewer', 'Viewer'],
  ])
  expect(newRole.value).toBe('viewer')
  const chloe = within(dialog).getByRole('combobox', { name: 'Role for Chloe Martin' }) as HTMLSelectElement
  expect(chloe.value).toBe('viewer')

  await user.type(within(dialog).getByRole('textbox', { name: 'Email' }), 'ben@demo.example')
  await user.selectOptions(newRole, 'editor')
  await user.click(within(dialog).getByRole('button', { name: 'Add' }))
  await waitFor(() =>
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ email: 'ben@demo.example', role: 'editor' }),
  )

  await user.selectOptions(chloe, 'owner')
  await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ role: 'owner' }))
})

test('an empty or refused email is written on the field and marks it invalid', async () => {
  const { dialog, user } = await openShare()
  const email = within(dialog).getByRole('textbox', { name: 'Email' })
  await user.click(within(dialog).getByRole('button', { name: 'Add' }))
  expect(within(dialog).getByText('Enter their email address.')).toBeTruthy()
  expect(email.getAttribute('aria-invalid')).toBe('true')

  await user.type(email, 'chloe@demo.example')
  await user.click(within(dialog).getByRole('button', { name: 'Add' }))
  expect(await within(dialog).findByText('Chloe Martin already has access.')).toBeTruthy()
  expect(email.getAttribute('aria-describedby')).toBeTruthy()
})

test('anyone else sees who has access, read-only, and can leave', async () => {
  const { dialog } = await openShare('viewer')
  expect(screen.getByRole('dialog', { name: 'Who has access' })).toBe(dialog)
  expect(within(dialog).queryAllByRole('combobox')).toHaveLength(0)
  expect(within(dialog).queryByRole('textbox')).toBeNull()
  expect(within(dialog).getByText('Viewer')).toBeTruthy()
  expect(within(dialog).getByRole('button', { name: 'Leave this document' })).toBeTruthy()
})
