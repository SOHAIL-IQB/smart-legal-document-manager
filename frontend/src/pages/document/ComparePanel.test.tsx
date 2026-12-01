import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'

import type { Comparison, DiffRow, VersionSummary } from '@/api/document'

import { ComparePanel } from './ComparePanel'

// The comparison on its own: every row type the API sends, the word segments inside a changed line,
// the counts in words, the approximate notice, and what it asks the API for.

afterEach(() => vi.unstubAllGlobals())

const row = (extra: Partial<DiffRow>): DiffRow => ({ whitespace_only: false, ...extra }) as DiffRow

const ROWS: DiffRow[] = [
  row({ type: 'equal', old_line: 1, new_line: 1, old_text: '1. Definitions.', new_text: '1. Definitions.' }),
  row({ type: 'skip', skipped: 12 }),
  row({
    type: 'replace',
    old_line: 14,
    new_line: 14,
    old_segments: [
      { op: 'equal', text: 'Provider will be available ' },
      { op: 'delete', text: '99.5%' },
      { op: 'equal', text: ' of each month.' },
    ],
    new_segments: [
      { op: 'equal', text: 'Provider will be available ' },
      { op: 'insert', text: '99.9%' },
      { op: 'equal', text: ' of each month.' },
    ],
  } as Partial<DiffRow>),
  row({ type: 'delete', old_line: 15, old_text: 'Credits are capped at 10%.' }),
  row({ type: 'insert', new_line: 15, new_text: 'Credits are uncapped.' }),
  row({ type: 'equal', old_line: 16, new_line: 16, old_text: 'Signed.', new_text: 'Signed. ', whitespace_only: true }),
]

function comparison(extra: Partial<Comparison> = {}): Comparison {
  return {
    version_1: 2,
    version_2: 5,
    approximate: false,
    has_meaningful_changes: true,
    stats: { lines_added: 1, lines_removed: 1, lines_changed: 1, words_added: 1, words_removed: 2 },
    rows: ROWS,
    ...extra,
  } as Comparison
}

function fakeCompare(answer: () => Response) {
  const urls: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      urls.push(String(input))
      return answer()
    }),
  )
  return urls
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const LIVE = [5, 3, 2, 1].map((n) => ({ version_number: n, edited_by_name: n === 3 ? 'Chloe Martin' : 'Asha Rao' })) as VersionSummary[]

function renderPanel(props: { everyLine?: boolean } = {}) {
  const onChange = vi.fn()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <ComparePanel documentId={9} live={LIVE} from={2} to={5} everyLine={props.everyLine ?? false} onChange={onChange} />
    </QueryClientProvider>,
  )
  return { onChange, user: userEvent.setup() }
}

const table = () => screen.findByRole('table', { name: 'Version 2 compared with version 5' })
const bodyRows = async () => within((await table()).querySelector('tbody')!).getAllByRole('row')

test('asks for three lines of context while collapsed, and for every line when asked', async () => {
  const urls = fakeCompare(() => json(comparison()))
  renderPanel()
  await table()
  expect(urls.at(-1)).toBe('/api/documents/9/compare?v1=2&v2=5&context=3')

  cleanup()
  vi.unstubAllGlobals()
  const all = fakeCompare(() => json(comparison()))
  renderPanel({ everyLine: true })
  await waitFor(() => expect(all.at(-1)).toBe('/api/documents/9/compare?v1=2&v2=5'))
})

test('a table with a caption and a header for each version', async () => {
  fakeCompare(() => json(comparison()))
  renderPanel()
  const headers = within(await table()).getAllByRole('columnheader')
  expect(headers.map((h) => h.textContent)).toEqual(['Line', 'Version 2', 'Line', 'Version 5'])
})

test('inside a changed line, removed words are struck and added words underlined; the rest is plain', async () => {
  fakeCompare(() => json(comparison()))
  renderPanel()
  const changed = (await bodyRows())[2]
  expect(changed.dataset.type).toBe('replace')
  const [oldLine, oldText, newLine, newText] = within(changed).getAllByRole('cell')
  expect([oldLine.textContent, newLine.textContent]).toEqual(['14', '14'])
  expect(Array.from(oldText.querySelectorAll('del')).map((d) => d.textContent)).toEqual(['99.5%'])
  expect(oldText.querySelector('ins')).toBeNull()
  expect(Array.from(newText.querySelectorAll('ins')).map((i) => i.textContent)).toEqual(['99.9%'])
  expect(newText.querySelector('del')).toBeNull()
  expect(newText.textContent).toBe('Provider will be available 99.9% of each month.')
})

test('a whole removed line is struck on the left only; a whole added line is underlined on the right only', async () => {
  fakeCompare(() => json(comparison()))
  renderPanel()
  const rows = await bodyRows()
  const removed = within(rows[3]).getAllByRole('cell')
  expect(removed[1].querySelector('del')?.textContent).toBe('Credits are capped at 10%.')
  expect([removed[2].textContent, removed[3].textContent]).toEqual(['', ''])
  const added = within(rows[4]).getAllByRole('cell')
  expect([added[0].textContent, added[1].textContent]).toEqual(['', ''])
  expect(added[3].querySelector('ins')?.textContent).toBe('Credits are uncapped.')
})

test('an unchanged stretch is one control that asks for every line; a spacing-only change says so', async () => {
  fakeCompare(() => json(comparison()))
  const { onChange, user } = renderPanel()
  const rows = await bodyRows()
  await user.click(within(rows[1]).getByRole('button', { name: '12 unchanged lines' }))
  expect(onChange).toHaveBeenCalledWith({ everyLine: true })
  expect(document.activeElement).toBe(await table()) // the button goes; focus doesn't fall to the page
  expect(within(rows[5]).getByText('(spacing only)')).toBeTruthy()
  expect(rows[0].querySelector('ins, del')).toBeNull() // an equal line carries no marks
})

test('the counts are written out, with singulars, and spacing-only comparisons say so', async () => {
  fakeCompare(() => json(comparison()))
  renderPanel()
  await table()
  expect(screen.getByText(/added/).textContent).toBe('1 word added, 2 words removed · 3 lines touched')

  cleanup()
  vi.unstubAllGlobals()
  fakeCompare(() =>
    json(comparison({ has_meaningful_changes: false, stats: { lines_added: 0, lines_removed: 0, lines_changed: 1, words_added: 0, words_removed: 0 } })),
  )
  renderPanel()
  expect(await screen.findByText(/only spacing differs/)).toBeTruthy()
})

test('the approximate notice appears only when the API says the result is approximate', async () => {
  fakeCompare(() => json(comparison()))
  renderPanel()
  await table()
  expect(screen.queryByRole('note')).toBeNull()

  cleanup()
  vi.unstubAllGlobals()
  fakeCompare(() => json(comparison({ approximate: true })))
  renderPanel()
  expect((await screen.findByRole('note')).textContent).toMatch(/approximate/)
})

test('From and To are labelled selects of the live versions, and choosing one reports it', async () => {
  fakeCompare(() => json(comparison()))
  const { onChange, user } = renderPanel()
  const from = screen.getByLabelText('From') as HTMLSelectElement
  expect(Array.from(from.options).map((o) => o.textContent)).toEqual(['05 · Asha Rao', '03 · Chloe Martin', '02 · Asha Rao', '01 · Asha Rao'])
  await user.selectOptions(screen.getByLabelText('To'), '3')
  expect(onChange).toHaveBeenCalledWith({ to: 3 })
  await user.click(screen.getByRole('checkbox', { name: 'Show every line' }))
  expect(onChange).toHaveBeenCalledWith({ everyLine: true })
})

test('a failed comparison shows the API message with its reference and a retry', async () => {
  let fail = true
  fakeCompare(() =>
    fail
      ? json({ error: { code: 'gone', message: 'Version 4 was withdrawn.', details: null, request_id: 'req-7' } }, 410)
      : json(comparison()),
  )
  const { user } = renderPanel()
  expect(await screen.findByText('Version 4 was withdrawn.')).toBeTruthy()
  expect(screen.getByText(/req-7/)).toBeTruthy()
  fail = false
  await user.click(screen.getByRole('button', { name: /try again/i }))
  expect(await table()).toBeTruthy()
})
