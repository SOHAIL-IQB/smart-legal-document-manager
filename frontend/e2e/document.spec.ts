import { expect, expectAccessible, makeDocument, share, signUp, test } from './support'

const TEXTS = [
  '1. Term. This agreement runs for one year.\n2. Fees. The client pays 30 days after each invoice.',
  '1. Term. This agreement runs for two years.\n2. Fees. The client pays 30 days after each invoice.',
  '1. Term. This agreement runs for two years.\n2. Fees. The client pays 45 days after each invoice.',
]

test('an owner reads, writes, withdraws, restores and compares versions', async ({ page }) => {
  await signUp(page.request)
  const id = await makeDocument(page.request, 'Services Agreement', ...TEXTS)
  await page.goto(`/documents/${id}`)
  await expect(page.getByRole('heading', { level: 1, name: 'Services Agreement.' })).toBeVisible()
  const versions = page.getByRole('list', { name: 'Versions' }).getByRole('listitem')
  await expect(versions).toHaveCount(3)
  await expect(page.getByRole('article')).toContainText('45 days')
  await expectAccessible(page, 'a document')

  // Write a new version in place.
  await page.getByRole('button', { name: 'New version' }).click()
  // Its status region is in the accessibility tree before it has anything to say, so the message
  // is announced when it comes (a region hidden while empty may not be: accessibility audit).
  await expect(page.getByRole('status', { name: 'Editor status' })).toHaveCount(1)
  const editor = page.getByLabel('Text of the new version')
  await editor.fill(`${TEXTS[2]}\n3. Notices. By email.`)
  await page.getByLabel('Change note (optional)').fill('Add notices')
  await expectAccessible(page, 'writing a version')
  await page.getByRole('button', { name: 'Save version 4' }).click()
  await expect(versions).toHaveCount(4)
  await expect(page.getByRole('article')).toContainText('3. Notices. By email.')

  // Withdraw version 2: it stays on the record.
  await versions.filter({ hasText: '02' }).getByRole('link').click()
  await expect(page.getByRole('article')).toContainText('two years')
  await page.getByRole('button', { name: 'Withdraw version 2' }).click()
  const confirm = page.getByRole('alertdialog', { name: 'Withdraw version 2?' })
  await expectAccessible(page, 'the withdraw confirmation')
  await confirm.getByRole('button', { name: 'Withdraw' }).click()
  await expect(versions.filter({ hasText: '02' })).toHaveAttribute('data-state', 'withdrawn')
  await expect(page.getByRole('article')).toContainText(/still on the record/i)

  // Restore version 1 as a new version.
  await versions.filter({ hasText: '01' }).getByRole('link').click()
  await page.getByRole('button', { name: 'Restore as version 5' }).click()
  await expect(versions).toHaveCount(5)
  await expect(page.getByRole('article')).toContainText('one year')

  // Compare, collapsed and then every line.
  await page.getByRole('tab', { name: 'Compare' }).click()
  const table = page.getByRole('table', { name: /compared with version 5/ })
  await expect(table).toBeVisible()
  await expectAccessible(page, 'compare')
  // The choice lives in the address, so the box ticks once the router has moved.
  const everyLine = page.getByRole('checkbox', { name: 'Show every line' })
  await everyLine.click()
  await expect(everyLine).toBeChecked()
  await expect(page).toHaveURL(/[?&]all=1/)
  await expect(table).toBeVisible()

  // Activity reads every step as sentences.
  await page.getByRole('tab', { name: 'Activity' }).click()
  await expect(page.getByRole('list', { name: 'Activity' }).getByRole('listitem')).not.toHaveCount(0)
  await expectAccessible(page, 'activity')
})

test('an owner shares with roles; a viewer reads, cannot write, and leaves', async ({ page, browser }) => {
  await signUp(page.request, 'Morgan Ellis')
  const id = await makeDocument(page.request, 'Shared Lease', ...TEXTS)

  const other = await browser.newContext()
  const viewer = await other.newPage()
  const guest = await signUp(viewer.request, 'Sam Okafor')

  await page.goto(`/documents/${id}`)
  await page.getByRole('button', { name: 'Share' }).click()
  const dialog = page.getByRole('dialog', { name: 'Share this document' })
  await dialog.getByLabel('Email').fill(guest.email)
  await dialog.getByRole('combobox', { name: 'Role for the new person' }).selectOption('editor')
  await dialog.getByRole('button', { name: 'Add' }).click()
  const people = dialog.getByRole('list', { name: 'People with access' })
  await expect(people.getByRole('listitem')).toHaveCount(2)
  await dialog.getByRole('combobox', { name: 'Role for Sam Okafor' }).selectOption('viewer')
  await expectAccessible(page, 'the share dialog')
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('button', { name: 'Share' })).toBeFocused()

  await viewer.goto(`/documents/${id}`)
  await expect(viewer.getByRole('heading', { level: 1, name: 'Shared Lease.' })).toBeVisible()
  await expect(viewer.getByRole('article')).toContainText('45 days')
  await expect(viewer.getByRole('button', { name: 'New version' })).toHaveCount(0)
  await viewer.getByRole('button', { name: 'Share' }).click()
  const access = viewer.getByRole('dialog', { name: 'Who has access' })
  await expect(access.getByText('Morgan Ellis')).toBeVisible()
  await access.getByRole('button', { name: 'Leave this document' }).click()
  await expect(viewer).toHaveURL(/\/documents$/)
  await expect(viewer.getByText('No documents yet.')).toBeVisible()
  await other.close()
})

test('a document you can no longer see reads as not found', async ({ page, browser, consoleErrors }) => {
  const other = await browser.newContext()
  const owner = await other.newPage()
  await signUp(owner.request)
  const id = await makeDocument(owner.request, 'Private Memo', 'Only for the owner.')
  await other.close()

  await signUp(page.request)
  consoleErrors.allow(/status of 404/) // the API answers 404, not 403, to non-members
  await page.goto(`/documents/${id}`)
  await expect(page.getByRole('heading', { name: 'This document isn’t available' })).toBeVisible()
  await expectAccessible(page, 'a document that is not available')
})

test('sharing a document notifies the person added', async ({ page, browser }) => {
  const me = await signUp(page.request, 'Jordan Reyes')
  const other = await browser.newContext()
  const owner = await other.newPage()
  await signUp(owner.request, 'Priya Natarajan')
  const id = await makeDocument(owner.request, 'Board Minutes', 'Minutes of the March meeting.')
  await share(owner.request, id, me.email, 'editor')
  await other.close()

  await page.goto('/documents')
  await expect(page.getByRole('link', { name: 'Board Minutes' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Notifications, 1 unread' })).toBeVisible()
})
