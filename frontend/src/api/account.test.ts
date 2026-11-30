import { afterEach, describe, expect, test, vi } from 'vitest'

import { ApiError } from './client'
import { deleteAccount, downloadExport } from './account'

// The export is a file, fetched outside api(); its failures must still be ApiErrors the page can
// show with the API's words and reference.

// jsdom has no object URLs; each test lends its own and the originals go back after.
const { createObjectURL, revokeObjectURL } = URL
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  Object.assign(URL, { createObjectURL, revokeObjectURL })
})

function objectUrls(created = vi.fn(() => 'blob:export'), revoked = vi.fn()) {
  Object.assign(URL, { createObjectURL: created, revokeObjectURL: revoked })
  return { created, revoked }
}

function stub(answer: () => Response | Promise<Response>) {
  const fetch = vi.fn(async () => answer())
  vi.stubGlobal('fetch', fetch)
  return fetch
}

describe('downloadExport', () => {
  test('saves the file under the name the API gives, then frees the object URL', async () => {
    stub(() => new Response('{"user":{}}', { status: 200, headers: { 'Content-Disposition': 'attachment; filename="inkstep-export-1-2026-11-30.json"' } }))
    const { revoked } = objectUrls()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    expect(await downloadExport()).toBe('inkstep-export-1-2026-11-30.json')
    const anchor = click.mock.contexts[0] as HTMLAnchorElement
    expect([anchor.download, anchor.href]).toEqual(['inkstep-export-1-2026-11-30.json', 'blob:export'])
    expect(revoked).toHaveBeenCalledWith('blob:export')
  })

  test('sends the session cookie and asks for JSON', async () => {
    const fetch = stub(() => new Response('{}', { status: 200 }))
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    objectUrls()
    expect(await downloadExport()).toBe('inkstep-export.json') // no Content-Disposition: a fallback name
    expect(fetch).toHaveBeenCalledWith('/api/auth/me/export', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
  })

  test("the API's error becomes an ApiError with its message and reference", async () => {
    stub(() => new Response(JSON.stringify({ error: { code: 'unauthorized', message: 'Sign in again.', request_id: 'req-5' } }), { status: 401 }))
    const error = await downloadExport().catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 401, message: 'Sign in again.', requestId: 'req-5' })
  })

  test('a failure that is not JSON keeps a plain message and the header reference', async () => {
    stub(() => new Response('<html>bad gateway</html>', { status: 502, headers: { 'X-Request-ID': 'req-9' } }))
    const error = await downloadExport().catch((e: unknown) => e)
    expect(error).toMatchObject({ status: 502, requestId: 'req-9' })
    expect((error as ApiError).message).toMatch(/HTTP 502/)
  })

  test('a network failure becomes an ApiError the person can act on', async () => {
    stub(() => Promise.reject(new TypeError('Failed to fetch')))
    const error = await downloadExport().catch((e: unknown) => e)
    expect(error).toMatchObject({ status: 0, code: 'network_error' })
    expect((error as ApiError).message).toMatch(/can't reach/i)
  })
})

test('deleteAccount sends the password in the body of DELETE /auth/me, with the CSRF header', async () => {
  const fetch = stub(() => new Response(null, { status: 204 }))
  await deleteAccount('correct horse')
  const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
  expect(url).toBe('/api/auth/me')
  expect(init.method).toBe('DELETE')
  expect(JSON.parse(init.body as string)).toEqual({ password: 'correct horse' })
  expect((init.headers as Record<string, string>)['X-Requested-With']).toBe('XMLHttpRequest')
})
