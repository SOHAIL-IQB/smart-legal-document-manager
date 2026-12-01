import AxeBuilder from '@axe-core/playwright'
import { test as base, expect, type APIRequestContext, type Page } from '@playwright/test'

/** Every test fails on a console error, an uncaught exception or a CSP violation, unless it allows
 *  that one: the browser logs each 4xx a test causes on purpose (a wrong password, say) as an error. */
type ConsoleErrors = { allow: (pattern: RegExp) => void }

export const test = base.extend<{ consoleErrors: ConsoleErrors }>({
  consoleErrors: [
    async ({ page }, use) => {
      const errors: string[] = []
      const allowed: RegExp[] = []
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(`${message.text()} (${message.location().url})`)
      })
      page.on('pageerror', (error) => errors.push(`uncaught: ${error.message}`))
      // A blocked script or style the code catches never reaches the console by itself, so report
      // every CSP violation there too (Zod's eval probe was one: LOG 045).
      await page.addInitScript(() => {
        document.addEventListener('securitypolicyviolation', (e) =>
          console.error(`CSP violation: ${e.violatedDirective} ${e.blockedURI} at ${e.sourceFile}:${e.lineNumber}`),
        )
      })
      await use({ allow: (pattern) => allowed.push(pattern) })
      expect(errors.filter((e) => !allowed.some((pattern) => pattern.test(e))), 'console errors').toEqual([])
    },
    { auto: true },
  ],
})

export { expect }

/** axe-core against WCAG 2.2 A and AA, on whatever the page shows now. */
export async function expectAccessible(page: Page, where: string) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  const found = results.violations.map(
    (v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`,
  )
  expect(found, `accessibility violations on ${where}`).toEqual([])
}

const PASSWORD = 'e2e password 2026'
let counter = 0

export type Account = { name: string; email: string; password: string }

/** A fresh account, signed in on `request`: the page's own `page.request` shares its cookies. */
export async function signUp(request: APIRequestContext, name = 'Dana Whitfield'): Promise<Account> {
  counter += 1
  const email = `e2e-${Date.now()}-${process.pid}-${counter}@example.com`
  const response = await request.post('/api/auth/register', {
    data: { name, email, password: PASSWORD },
    headers: { 'X-Requested-With': 'XMLHttpRequest' },
  })
  expect(response.status(), await response.text()).toBe(201)
  return { name, email, password: PASSWORD }
}

const CSRF = { 'X-Requested-With': 'XMLHttpRequest' }

/** Make a document with versions through the API, as its owner on `request`. */
export async function makeDocument(request: APIRequestContext, title: string, ...texts: string[]) {
  const created = await request.post('/api/documents', { data: { title, content: texts[0] }, headers: CSRF })
  expect(created.status(), await created.text()).toBe(201)
  const { document_id: id } = (await created.json()) as { document_id: number }
  for (const [i, content] of texts.slice(1).entries()) {
    const saved = await request.post(`/api/documents/${id}/versions`, {
      data: { content, change_note: `Edit ${i + 2}` },
      headers: CSRF,
    })
    expect(saved.status(), await saved.text()).toBe(201)
  }
  return id
}

export async function share(request: APIRequestContext, documentId: number, email: string, role: string) {
  const response = await request.post(`/api/documents/${documentId}/members`, { data: { email, role }, headers: CSRF })
  expect(response.status(), await response.text()).toBe(201)
}

export const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 600

/** Slow the CPU the way a modest phone is (Chromium only), for steps whose order depends on
 *  rendering time: sign out once passed on a fast machine and failed on CI's phone run. */
export async function slowCpu(page: Page, rate = 6) {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate })
}

/** On the start page and staying there. A URL check alone can pass on the moment the address is
 *  "/" before a signed-in page's guard redirects to sign-in. */
export async function expectSettledOnStart(page: Page) {
  await expect(page.getByRole('heading', { level: 1, name: 'One sheet. Every fold kept.' })).toBeVisible()
  await page.waitForTimeout(500)
  expect(new URL(page.url()).pathname).toBe('/')
  await expect(page.getByRole('heading', { level: 1, name: 'One sheet. Every fold kept.' })).toBeVisible()
}
