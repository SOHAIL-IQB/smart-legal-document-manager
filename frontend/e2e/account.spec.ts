import { expect, expectAccessible, expectSettledOnStart, makeDocument, share, signUp, slowCpu, test } from './support'

test('notifications: the inbox opens the version and clears it; the page filters unread', async ({ page, browser }) => {
  await signUp(page.request, 'Jordan Reyes')
  const id = await makeDocument(page.request, 'Board Minutes', 'Minutes of the March meeting.')
  const other = await browser.newContext()
  const colleague = await other.newPage()
  const them = await signUp(colleague.request, 'Priya Natarajan')
  await share(page.request, id, them.email, 'editor')
  // Priya saves a version: Jordan, the owner, is told.
  const saved = await colleague.request.post(`/api/documents/${id}/versions`, {
    data: { content: 'Minutes of the March meeting, approved.', change_note: 'Approved' },
    headers: { 'X-Requested-With': 'XMLHttpRequest' },
  })
  expect(saved.status()).toBe(201)
  await other.close()

  await page.goto('/documents')
  await page.getByRole('button', { name: 'Notifications, 1 unread' }).click()
  const inbox = page.getByRole('dialog', { name: 'Notifications' })
  await expectAccessible(page, 'the notifications inbox')
  await inbox.getByRole('link', { name: /saved version 2/ }).click()
  await expect(page).toHaveURL(new RegExp(`/documents/${id}\\?v=2`))
  await expect(page.getByRole('article')).toContainText('approved')
  await expect(page.getByRole('button', { name: 'Notifications' })).toBeVisible()

  await page.goto('/notifications')
  await expect(page.getByRole('heading', { level: 1, name: 'Notifications.' })).toBeVisible()
  await expect(page.getByRole('list', { name: 'Notifications' }).getByRole('listitem')).toHaveCount(1)
  await expectAccessible(page, 'the notifications page')
  await page.getByRole('tab', { name: /^Unread/ }).click()
  await expect(page).toHaveURL(/unread/)
  await expect(page.getByRole('list', { name: 'Notifications' }).getByRole('listitem')).toHaveCount(0)
})

test('the account page downloads your data', async ({ page }) => {
  const me = await signUp(page.request, 'Avery Lindqvist')
  await page.goto('/account')
  await expect(page.getByRole('heading', { level: 1, name: 'Account.' })).toBeVisible()
  await expect(page.getByText(me.email)).toBeVisible()
  await expectAccessible(page, 'the account page')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download your data' }).click()
  expect((await download).suggestedFilename()).toMatch(/^inkstep-export-\d+-\d{4}-\d{2}-\d{2}\.json$/)
})

test('deleting an account: refused while others rely on its documents, then done', async ({ page, browser, consoleErrors }) => {
  const me = await signUp(page.request, 'Avery Lindqvist')
  const id = await makeDocument(page.request, 'Shared Policy', 'Retention: seven years.')
  const other = await browser.newContext()
  const colleague = await other.newPage()
  const them = await signUp(colleague.request, 'Kai Moreau')
  await share(page.request, id, them.email, 'editor')

  // The API refuses a wrong password (403) and the last owner of a shared document (409).
  consoleErrors.allow(/status of 403/)
  consoleErrors.allow(/status of 409/)
  await page.goto('/account')
  const password = page.getByLabel('Password', { exact: true })
  await password.fill('not the password')
  await page.getByRole('button', { name: 'Delete my account' }).click()
  await expect(page.getByText('That password is incorrect.')).toBeVisible()

  await password.fill(me.password)
  await page.getByRole('button', { name: 'Delete my account' }).click()
  await expect(page.getByRole('link', { name: 'Shared Policy' })).toBeVisible()
  await expectAccessible(page, 'a refused deletion')

  // Make Kai an owner too; now the account can go.
  const members = (await (await page.request.get(`/api/documents/${id}/members`)).json()) as { user_id: number; email: string }[]
  const kai = members.find((m) => m.email === them.email)!
  const promoted = await page.request.patch(`/api/documents/${id}/members/${kai.user_id}`, {
    data: { role: 'owner' },
    headers: { 'X-Requested-With': 'XMLHttpRequest' },
  })
  expect(promoted.status()).toBe(200)
  await password.fill(me.password)
  await slowCpu(page) // leaving raced the page's guard on slower devices, as signing out did
  await page.getByRole('button', { name: 'Delete my account' }).click()
  await expect(page).toHaveURL('/')
  await expectSettledOnStart(page)

  // Kai still has the document.
  await colleague.goto(`/documents/${id}`)
  await expect(colleague.getByRole('heading', { level: 1, name: 'Shared Policy.' })).toBeVisible()
  await other.close()
})
