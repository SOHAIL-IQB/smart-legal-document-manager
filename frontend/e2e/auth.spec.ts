import { expect, expectAccessible, expectSettledOnStart, signUp, slowCpu, test } from './support'

test('sign up checks the fields first, then opens an empty set of documents', async ({ page }) => {
  await page.goto('/sign-up')
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByText('Enter your name.')).toBeVisible()
  await expectAccessible(page, 'sign up with errors')

  await page.getByLabel('Name').fill('Rowan Patel')
  await page.getByLabel('Email').fill(`e2e-signup-${Date.now()}@example.com`)
  await page.getByLabel('Password', { exact: true }).fill('short')
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByText('Use at least 8 characters.')).toBeVisible()

  await page.getByLabel('Password', { exact: true }).fill('a longer password')
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Documents.' })).toBeVisible()
  await expect(page.getByText('No documents yet.')).toBeVisible()
  await expectAccessible(page, 'the empty documents page')
})

test('sign out, a wrong password, then sign in again', async ({ page, consoleErrors }) => {
  const me = await signUp(page.request, 'Rowan Patel')
  await page.goto('/documents')
  await expect(page.getByRole('heading', { level: 1, name: 'Documents.' })).toBeVisible()
  await slowCpu(page) // signing out raced the page's guard on slower devices
  await page.getByRole('button', { name: /account menu/i }).click()
  await page.getByRole('menuitem', { name: 'Sign out' }).click()
  await expectSettledOnStart(page)
  await slowCpu(page, 1)

  // The API refuses the wrong password, and the browser logs that refusal.
  consoleErrors.allow(/status of 401/)
  await page.goto('/sign-in')
  await page.getByLabel('Email').fill(me.email)
  await page.getByLabel('Password', { exact: true }).fill('not the password')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.getByLabel('Password', { exact: true })).toHaveValue('')

  await page.getByLabel('Password', { exact: true }).fill(me.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Documents.' })).toBeVisible()
})

test('a signed-out visitor sent to a document comes back to it after signing in', async ({ page, browser }) => {
  const me = await signUp(page.request)
  const created = await page.request.post('/api/documents', {
    data: { title: 'Return path', content: 'A short text.' },
    headers: { 'X-Requested-With': 'XMLHttpRequest' },
  })
  const { document_id: id } = (await created.json()) as { document_id: number }

  const fresh = await browser.newPage()
  await fresh.goto(`/documents/${id}`)
  await expect(fresh.getByRole('heading', { level: 1, name: 'Sign in.' })).toBeVisible()
  await fresh.getByLabel('Email').fill(me.email)
  await fresh.getByLabel('Password', { exact: true }).fill(me.password)
  await fresh.getByRole('button', { name: 'Sign in' }).click()
  await expect(fresh.getByRole('heading', { level: 1, name: 'Return path.' })).toBeVisible()
  await fresh.close()
})
