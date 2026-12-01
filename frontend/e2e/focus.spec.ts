import type { Page } from '@playwright/test'

import { expect, makeDocument, signUp, test } from './support'

// Every control the keyboard reaches shows that it has focus (WCAG 2.4.7), and an outline stands
// out from what is behind it (3:1, as for any non-text indicator, 1.4.11). Found by the Phase 10
// accessibility audit: a cream ring on the cream ground, and text areas with no indicator at all.

type Problem = { element: string; problem: string }

/** Tab through the page, then compare each reached element focused and unfocused. */
async function sweep(page: Page, steps = 40): Promise<Problem[]> {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  for (let i = 0; i < steps; i++) {
    await page.keyboard.press('Tab')
    await page.evaluate((n) => {
      const el = document.activeElement
      if (!el || el === document.body || el.hasAttribute('data-sweep')) return
      el.setAttribute('data-sweep', String(n))
      const props = ['outlineStyle', 'outlineColor', 'outlineWidth', 'boxShadow', 'borderBottomColor', 'backgroundColor'] as const
      const snap = (node: Element | null) => (node ? props.map((p) => getComputedStyle(node)[p]).join('|') : '')
      el.setAttribute('data-sweep-focused', snap(el) + '#' + snap(el.parentElement))
      const style = getComputedStyle(el)
      el.setAttribute('data-sweep-outline', `${style.outlineStyle}|${style.outlineWidth}|${style.outlineColor}`)
    }, i)
  }
  return page.evaluate(() => {
    ;(document.activeElement as HTMLElement | null)?.blur()
    const props = ['outlineStyle', 'outlineColor', 'outlineWidth', 'boxShadow', 'borderBottomColor', 'backgroundColor'] as const
    const snap = (node: Element | null) => (node ? props.map((p) => getComputedStyle(node)[p]).join('|') : '')
    const rgb = (value: string) => (value.match(/[\d.]+/g) ?? []).map(Number)
    const luminance = ([r, g, b]: number[]) => {
      const channel = (c: number) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
      return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
    }
    const ratio = (a: number[], b: number[]) => {
      const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
      return (hi + 0.05) / (lo + 0.05)
    }
    const behind = (el: Element) => {
      for (let node = el.parentElement; node; node = node.parentElement) {
        const [r, g, b, a = 1] = rgb(getComputedStyle(node).backgroundColor)
        if (a > 0.5) return [r, g, b]
      }
      return [255, 255, 255]
    }
    const problems: { element: string; problem: string }[] = []
    for (const el of Array.from(document.querySelectorAll('[data-sweep]'))) {
      const name = `${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 40)}"`
      const unfocused = snap(el) + '#' + snap(el.parentElement)
      if (unfocused === el.getAttribute('data-sweep-focused')) problems.push({ element: name, problem: 'nothing changes on focus' })
      const [style, width, color] = (el.getAttribute('data-sweep-outline') ?? '').split('|')
      if (style !== 'none' && parseFloat(width) > 0) {
        const contrast = ratio(rgb(color), behind(el))
        if (contrast < 3) problems.push({ element: name, problem: `outline contrast ${contrast.toFixed(2)}:1` })
      }
    }
    return problems
  })
}

test('the documents list and the account page: every focus is visible', async ({ page }) => {
  await signUp(page.request)
  await makeDocument(page.request, 'Focus check', 'Some text.')
  await page.goto('/documents')
  await expect(page.getByRole('heading', { level: 1, name: 'Documents.' })).toBeVisible()
  expect(await sweep(page), 'documents').toEqual([])

  await page.goto('/account')
  await expect(page.getByRole('heading', { level: 1, name: 'Account.' })).toBeVisible()
  expect(await sweep(page), 'account').toEqual([])
})

test('a document, writing a version: every focus is visible, the text box included', async ({ page }) => {
  await signUp(page.request)
  const id = await makeDocument(page.request, 'Focus check', 'First text.', 'Second text.')
  await page.goto(`/documents/${id}`)
  await page.getByRole('button', { name: 'New version' }).click()
  await expect(page.getByLabel('Text of the new version')).toBeVisible()
  expect(await sweep(page, 30), 'a document').toEqual([])
})

test('in a long history, every version the keyboard reaches is on screen', async ({ page }) => {
  await signUp(page.request)
  const texts = Array.from({ length: 14 }, (_, i) => `Clause ${i + 1}. ${'A longer paragraph of text. '.repeat(40)}`)
  const id = await makeDocument(page.request, 'Long history', ...texts)
  await page.goto(`/documents/${id}`)
  await expect(page.getByRole('list', { name: 'Versions' }).getByRole('listitem')).toHaveCount(14)
  const offScreen: string[] = []
  for (let i = 0; i < 45; i++) {
    await page.keyboard.press('Tab')
    const where = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null
      if (!el?.closest('.workspace__margin')) return null
      const box = el.getBoundingClientRect()
      return { name: (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30), top: box.top, bottom: box.bottom, height: innerHeight }
    })
    if (where && (where.top < 0 || where.bottom > where.height)) offScreen.push(`${where.name} at ${Math.round(where.top)}px`)
  }
  expect(offScreen, 'focused but out of sight (WCAG 2.4.11)').toEqual([])
})
