import { expect, expectAccessible, isPhone, test } from './support'

test('the landing page folds to a chosen version and keeps its text in view', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: 'One sheet. Every fold kept.' })).toBeVisible()
  await expectAccessible(page, 'the landing page')

  // On a phone the sheet's text is shown below it, as an excerpt.
  const text = isPhone(page) ? page.locator('.hero__excerpt') : page.getByRole('figure')
  const slider = page.getByRole('slider', { name: 'Versions of the sample agreement' })
  await page.locator('.folds__row').first().click()
  await expect(slider).toHaveAttribute('aria-valuenow', '1')
  await expect(text).toContainText('Service Levels')
  // It lies flat once the fold is over: the text panel was once left on its edge (LOG 042).
  await expect.poll(() => text.evaluate((el) => getComputedStyle(el).transform)).toBe('none')

  await page.locator('.folds__row').nth(2).click()
  await expect(slider).toHaveAttribute('aria-valuenow', '3')
  await expect(text).toContainText('Limitation of Liability')
  await expect.poll(() => text.evaluate((el) => getComputedStyle(el).transform)).toBe('none')
})

test('Replay folds through the whole history and comes to rest on the current version', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Replay the history' }).click()
  await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Replay the history' })).toBeVisible({ timeout: 15_000 })
  await expect(page.getByRole('slider')).toHaveAttribute('aria-valuenow', '4')
})

test('the sign-in and sign-up pages', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in.' })).toBeVisible()
  await expectAccessible(page, 'sign in')
  await page.getByRole('link', { name: 'Create an account' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Create an account.' })).toBeVisible()
  await expectAccessible(page, 'sign up')
})

test('an unknown address is a page of its own, with a way back', async ({ page }) => {
  await page.goto('/no/such/page')
  await expect(page.getByRole('heading', { level: 1, name: 'No such page.' })).toBeVisible()
  await expect(page.getByText('/no/such/page')).toBeVisible()
  await expectAccessible(page, 'the 404 page')
  await page.getByRole('link', { name: 'Go to the start' }).click()
  await expect(page).toHaveURL('/')
})
