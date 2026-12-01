import path from 'node:path'

import { expect, expectAccessible, makeDocument, signUp, test } from './support'

const files = path.join(import.meta.dirname, 'files')

test('a new document from pasted text opens on its first version', async ({ page }) => {
  await signUp(page.request)
  await page.goto('/documents')
  await page.getByRole('button', { name: 'New document' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'New document' })
  await expect(dialog).toBeVisible()
  await expectAccessible(page, 'the new document dialog')
  await dialog.getByRole('tab', { name: 'Paste text' }).click()
  await dialog.getByLabel('Title').fill('Consulting Agreement')
  await dialog.getByLabel('Text', { exact: true }).fill('1. Services. The consultant advises on data retention.')
  await dialog.getByRole('button', { name: 'Create document' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Consulting Agreement.' })).toBeVisible()
  await expect(page.getByText('The consultant advises on data retention.')).toBeVisible()
})

for (const [file, words] of [
  ['lease.pdf', 'The tenant pays rent on the first day of each month.'],
  ['supply.docx', 'Deliveries arrive within ten business days.'],
] as const) {
  test(`a new document from ${file} keeps its text`, async ({ page }) => {
    await signUp(page.request)
    await page.goto('/documents')
    await page.getByRole('button', { name: 'New document' }).first().click()
    const dialog = page.getByRole('dialog', { name: 'New document' })
    await dialog.getByRole('tab', { name: 'Upload a file' }).click()
    await dialog.getByLabel(/choose a file/i).setInputFiles(path.join(files, file))
    await dialog.getByRole('button', { name: 'Upload and create' }).click()
    await expect(page.getByRole('heading', { level: 1 })).not.toHaveText('Documents.')
    await expect(page.getByText(words)).toBeVisible()
  })
}

test('search narrows the list; pages of 20 page with Next and Previous', async ({ page }) => {
  await signUp(page.request)
  for (let i = 1; i <= 21; i++) await makeDocument(page.request, `Brief ${String(i).padStart(2, '0')}`, `Brief number ${i}.`)
  await makeDocument(page.request, 'Lease for the harbour office', 'The tenant pays rent monthly.')

  await page.goto('/documents')
  const table = page.getByRole('table', { name: /your documents/i })
  await expect(table.getByRole('row')).toHaveCount(21) // the header and 20
  await expect(page.getByText('1–20 of 22')).toBeVisible()
  await expectAccessible(page, 'the documents list')

  await page.getByRole('button', { name: 'Next page' }).click()
  await expect(page.getByText('21–22 of 22')).toBeVisible()
  await page.getByRole('button', { name: 'Previous page' }).click()
  await expect(page.getByText('1–20 of 22')).toBeVisible()

  await page.getByRole('searchbox', { name: 'Search documents' }).fill('harbour')
  await expect(table.getByRole('row')).toHaveCount(2)
  await expect(table.getByRole('link', { name: 'Lease for the harbour office' })).toBeVisible()

  await page.getByRole('searchbox', { name: 'Search documents' }).fill('zebra')
  await expect(page.getByText('Nothing matches “zebra”.')).toBeVisible()
  await page.getByRole('button', { name: 'Clear the search' }).click()
  await expect(page.getByText('1–20 of 22')).toBeVisible()
})
