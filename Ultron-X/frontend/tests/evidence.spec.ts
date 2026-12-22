import { test, expect } from '@playwright/test'
import JSZip from 'jszip'

test('both views explain unknown findings from the same project and filter the evidence', async ({
  page,
}) => {
  page.on('pageerror', (error) => {
    throw error
  })
  page.on('request', (request) => {
    if (request.url().startsWith('http')) expect(new URL(request.url()).hostname).toBe('127.0.0.1')
  })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/dashboard')
  const zip = new JSZip()
  zip.file('requirements.txt', 'certifi==2025.1.31\nrequests==2.32.4')
  zip.file('main.py', 'import certifi\nprint(certifi.where())\n')
  await page
    .locator('[aria-label="ZIP input"]')
    .first()
    .setInputFiles({
      name: 'bundle.zip',
      mimeType: 'application/zip',
      buffer: await zip.generateAsync({ type: 'nodebuffer' }),
    })
  await page.waitForSelector('.readout')
  await page.getByRole('button', { name: 'Details', exact: true }).click()
  await expect(page.locator('#findings tbody tr')).toHaveCount(2)
  await page.locator('.usage-groups button').filter({ hasText: 'Package called' }).click()
  const rows = page.locator('#findings tbody tr')
  await expect(rows).toHaveCount(1)
  await expect(rows).toContainText('certifi')
  await rows.click()
  const detail = page.locator('.source-observations').first()
  await expect(detail).toContainText('Certificate trust store')
  await detail.locator('summary').first().click()
  await expect(detail).toContainText('certifi.where')
  await expect(detail).toContainText('main.py:2')
  await page.keyboard.press('Escape')
  await page.getByLabel('Filter by reachability').selectOption('usage:no_usage_observed')
  await expect(rows).toHaveCount(1)
  await expect(rows).toContainText('requests')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'World', exact: true }).first().click()
  await page.getByRole('button', { name: 'Findings (2)', exact: true }).first().click()
  await page.getByLabel('Filter findings').selectOption('usage:package_used')
  const panel = page.locator('dialog')
  await expect(panel.getByRole('button', { name: /requests 2/ })).toHaveCount(0)
  await panel.getByRole('button', { name: /certifi 2025/ }).click()
  await expect(panel.locator('.source-observations')).toContainText('Certificate trust store')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})
