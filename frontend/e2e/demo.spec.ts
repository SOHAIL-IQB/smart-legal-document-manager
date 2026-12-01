import { expect, expectAccessible, test } from './support'

// Each run opens one workspace per size; the API allows a few per address an hour.
test('the turned corner opens a private demo workspace; its people can be switched', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /open your demo workspace/i }).first().click()
  await expect(page.getByRole('heading', { level: 1, name: 'Documents.' })).toBeVisible()
  const table = page.getByRole('table', { name: /your documents/i })
  await expect(table.getByRole('row')).not.toHaveCount(1)
  await expect(table.getByRole('link', { name: /Master Services Agreement/ })).toBeVisible()
  await expectAccessible(page, 'the demo documents')

  await page.getByRole('button', { name: /account menu/i }).click()
  const switchTo = page.getByRole('menuitem', { name: /^Switch to / }).first()
  const person = ((await switchTo.textContent()) ?? '').replace(/^Switch to /, '').trim()
  await switchTo.click()
  await expect(page.getByText(`You are now ${person}.`)).toBeVisible()
  await expect(page.getByRole('button', { name: new RegExp(`account menu: ${person}`, 'i') })).toBeVisible()

  // A demo account's deletion is the workspace's own.
  await page.goto('/account')
  await expect(page.getByText(/deleted with its workspace/i)).toBeVisible()
})
