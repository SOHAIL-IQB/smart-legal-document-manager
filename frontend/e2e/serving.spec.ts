import { readFileSync } from 'node:fs'
import path from 'node:path'

import { expect, test } from './support'

// What nginx sends, as a browser receives it (Phase 10 V4).
const budget = JSON.parse(readFileSync(path.join(import.meta.dirname, '..', 'quality.json'), 'utf8')) as {
  bundle_gzip_kb: { initial: number }
}

test('the landing page’s JavaScript arrives compressed within the initial bundle budget', async ({ page }) => {
  const scripts: Promise<number>[] = []
  page.on('requestfinished', (request) => {
    if (request.resourceType() === 'script') scripts.push(request.sizes().then((s) => s.responseBodySize))
  })
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: 'One sheet. Every fold kept.' })).toBeVisible()
  await page.waitForLoadState('networkidle')
  const kB = (await Promise.all(scripts)).reduce((sum, size) => sum + size, 0) / 1000
  // nginx's default gzip level 1 sent 150 kB here; the budget is measured at level 9.
  expect(kB).toBeGreaterThan(0)
  expect(kB).toBeLessThanOrEqual(budget.bundle_gzip_kb.initial)
})

test('a missing build file is not cached, so a deploy can’t leave it missing for a year', async ({ request }) => {
  const missing = await request.get('/assets/no-such-chunk.js')
  expect(missing.status()).toBe(404)
  expect(missing.headers()['cache-control'] ?? '').not.toContain('immutable')
})
