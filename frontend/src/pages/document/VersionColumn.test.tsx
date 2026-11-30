import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { expect, test, vi } from 'vitest'

import type { VersionSummary } from '@/api/document'

import { lineForm, VersionColumn } from './VersionColumn'

// The margin column on its own: each version's state by line form and in words, which one is being
// read, the keyboard, and the compare toggles.

function version(n: number, extra: Partial<VersionSummary> = {}): VersionSummary {
  return {
    id: 100 + n,
    version_number: n,
    edited_by: 1,
    edited_by_name: 'Asha Rao',
    change_note: null,
    content_hash: `h${n}`,
    created_at: new Date(Date.now() - (10 - n) * 3600_000).toISOString(),
    source: 'manual',
    source_filename: null,
    restored_from: null,
    word_count: 14,
    is_deleted: false,
    deleted_at: null,
    deleted_by: null,
    ...extra,
  } as VersionSummary
}

// Newest first, as the page passes them: 05 restores 02, 04 is withdrawn, 03 came from a file.
const VERSIONS = [
  version(5, { source: 'restore', restored_from: 2, change_note: 'Back to the agreed cap' }),
  version(4, { is_deleted: true, deleted_at: new Date().toISOString(), deleted_by: 1 }),
  version(3, { source: 'upload', source_filename: 'msa-draft.docx', edited_by_name: 'Chloe Martin' }),
  version(2),
  version(1),
]

type Props = Parameters<typeof VersionColumn>[0]

function renderColumn(props: Partial<Props> = {}) {
  const router = createMemoryRouter(
    [{ path: '/documents/9', element: <VersionColumn versions={VERSIONS} reading={5} current={5} {...props} /> }],
    { initialEntries: ['/documents/9'] },
  )
  render(<RouterProvider router={router} />)
  const items = within(screen.getByRole('list', { name: 'Versions' })).getAllByRole('listitem')
  return { router, items, user: userEvent.setup() }
}

test('lineForm: withdrawn wins over everything, then a restore, else live', () => {
  expect(lineForm(version(1))).toBe('live')
  expect(lineForm(version(1, { source: 'upload' }))).toBe('live')
  expect(lineForm(version(1, { source: 'restore', restored_from: 1 }))).toBe('restored')
  expect(lineForm(version(1, { source: 'restore', is_deleted: true }))).toBe('withdrawn')
})

test('every version is listed newest first, its state drawn by line form and said in words', () => {
  const { items } = renderColumn()
  expect(items.map((li) => li.querySelector('.versions__number')?.textContent)).toEqual(['05', '04', '03', '02', '01'])
  expect(items.map((li) => li.dataset.state)).toEqual(['restored', 'withdrawn', 'live', 'live', 'live'])

  // the state is never only the drawn line: each one is also written
  expect(items[0].textContent).toContain('restores 02')
  expect(items[0].textContent).toContain('Back to the agreed cap')
  expect(items[1].textContent).toContain('withdrawn, kept on the record')
  expect(items[2].textContent).toContain('from msa-draft.docx')
  expect(items[2].textContent).toContain('Chloe Martin')

  // "current" is written on the current version only
  expect(within(items[0]).getByText(/current/)).toBeTruthy()
  expect(items.slice(1).every((li) => !/current/.test(li.textContent ?? ''))).toBe(true)
})

test('the version being read is the one marked aria-current, and only it', () => {
  const { items } = renderColumn({ reading: 3 })
  const marked = items.map((li) => within(li).getByRole('link').getAttribute('aria-current'))
  expect(marked).toEqual([null, null, 'true', null, null])
  expect(items[2].dataset.reading).toBe('true')
})

test('comparing, nothing is marked as being read', () => {
  const { items } = renderColumn({ reading: undefined, compare: { from: 2, to: 5, pick: vi.fn() } })
  expect(items.every((li) => within(li).getByRole('link').getAttribute('aria-current') === null)).toBe(true)
})

test('the keyboard reaches each version in order and Enter opens it', async () => {
  const { router, user } = renderColumn()
  const links = screen.getAllByRole('link')
  for (const link of links) {
    await user.tab()
    expect(document.activeElement).toBe(link)
  }
  // back to 03 and open it, as a keyboard user would
  await user.tab({ shift: true })
  await user.tab({ shift: true })
  expect(document.activeElement?.textContent).toContain('03')
  await user.keyboard('{Enter}')
  expect(router.state.location.search).toBe('?v=3')
})

test('compare toggles: named for their version, pressed for the pair, absent on a withdrawn version', async () => {
  const pick = vi.fn()
  const { items, user } = renderColumn({ reading: undefined, compare: { from: 2, to: 5, pick } })

  expect(within(items[1]).queryAllByRole('button')).toHaveLength(0) // 04 is withdrawn
  const pressed = screen
    .getAllByRole('button')
    .filter((b) => b.getAttribute('aria-pressed') === 'true')
    .map((b) => b.getAttribute('aria-label'))
  expect(pressed).toEqual(['Compare to version 5', 'Compare from version 2'])

  // a toggle works from the keyboard: Tab to it, then Space
  screen.getByRole('button', { name: 'Compare from version 3' }).focus()
  await user.keyboard(' ')
  expect(pick).toHaveBeenCalledWith('from', 3)
  await user.click(screen.getByRole('button', { name: 'Compare to version 1' }))
  expect(pick).toHaveBeenLastCalledWith('to', 1)
})
