import { expect, makeDocument, signUp, test } from './support'

// The page's structure for assistive tech, from the Phase 10 accessibility audit's low findings.

test('sign in, sign up and the 404 each have one main landmark, holding the page heading', async ({ page }) => {
  for (const path of ['/sign-in', '/sign-up', '/no/such/page']) {
    await page.goto(path)
    await expect(page.getByRole('main'), path).toHaveCount(1)
    await expect(page.getByRole('main').getByRole('heading', { level: 1 }), path).toHaveCount(1)
  }
})

test('the toast area is named apart from the notifications', async ({ page }) => {
  await page.goto('/sign-in')
  await expect(page.getByRole('region', { name: /^Messages/ })).toHaveCount(1)
  await expect(page.getByRole('region', { name: /^Notifications/ })).toHaveCount(0)
})

test('a skip link is the first stop, and takes the keyboard to the page', async ({ page }) => {
  await signUp(page.request)
  await page.goto('/documents')
  await expect(page.getByRole('heading', { level: 1, name: 'Documents.' })).toBeVisible()
  await page.keyboard.press('Tab')
  const skip = page.getByRole('link', { name: 'Skip to the page' })
  await expect(skip).toBeFocused()
  // Its target exists and takes focus, so it works as a plain link too (Lighthouse's check).
  await expect(page.locator('#page[tabindex="-1"]')).toHaveCount(1)
  await expect(skip).toBeVisible() // shown while focused
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { level: 1, name: 'Documents.' })).toBeFocused()
})

test('compare: its panels are headed, changed words are said as added or removed, and nothing scrolls sideways at 320px', async ({ page }) => {
  await signUp(page.request)
  const word = 'Indemnificationandholdharmlessobligations'
  const id = await makeDocument(page.request, 'Long words', `The ${word} survive.`, `The ${word}clause survives termination.`)
  await page.setViewportSize({ width: 320, height: 720 })
  await page.goto(`/documents/${id}`)
  await page.getByRole('tab', { name: 'Compare' }).click()
  await expect(page.getByRole('heading', { name: 'Compare versions' })).toHaveCount(1)
  await expect(page.locator('table.diff')).toBeVisible()

  const marks = await page.evaluate(() => ({
    ins: getComputedStyle(document.querySelector('.diff ins')!, '::before').content,
    del: getComputedStyle(document.querySelector('.diff del')!, '::before').content,
  }))
  expect(marks.ins).toContain('added')
  expect(marks.del).toContain('removed')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

  await page.getByRole('tab', { name: 'Activity' }).click()
  await expect(page.getByRole('heading', { name: 'Activity' })).toHaveCount(1)
})
