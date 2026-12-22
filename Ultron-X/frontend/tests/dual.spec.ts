import { test, expect, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import JSZip from 'jszip'
const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true }).first()
const saved = (p: Page) => p.evaluate(() => JSON.parse(sessionStorage.getItem('r5.selection.1') || '{}'))
const details = async (p: Page) => {
  await p.locator('footer').getByRole('button', { name: 'Details', exact: true }).click()
  await expect(p.locator('.modal.sheet')).toBeVisible()
}
const close = async (p: Page) => {
  await p.keyboard.press('Escape')
  await expect(p.locator('.modal.sheet')).toHaveCount(0)
}
test.beforeEach(async ({ page: p }) => {
  p.on('pageerror', (e) => {
    throw e
  })
  p.on('request', (r) => {
    if (r.url().startsWith('http')) expect(new URL(r.url()).hostname).toBe('127.0.0.1')
  })
  await p.emulateMedia({ reducedMotion: 'reduce' })
})
test('Studio, World and downloaded review share the same backend scan and context', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 1360, height: 900 })
  let submitted = 0
  p.on('request', (r) => {
    if (r.method() === 'POST' && r.url().endsWith('/scans')) submitted++
  })
  await p.goto('/dashboard')
  await btn(p, 'Try demo').click()
  await btn(p, '05-context').click()
  await expect(p.locator('.readout')).toBeVisible()
  await details(p)
  await expect(p.locator('#findings tbody tr')).toHaveCount(3)
  const { sid } = await saved(p)
  const scan = await (await p.request.get('/api/v1/scans/' + sid + '/result')).json()
  const score = scan.findings.find((f: { package: string }) => f.package === 'idna').threat.epss
  const row = p.locator('#findings tbody tr').filter({ hasText: 'idna' })
  await expect(row).toContainText((score * 100).toFixed(3) + '%')
  await row.click()
  await expect(p.getByRole('dialog').last()).toContainText('FIRST EPSS')
  await p.keyboard.press('Escape')
  await p.locator('#context fieldset').getByText('public', { exact: true }).click()
  await expect(p.locator('#context .priority')).toContainText('high')
  await close(p)
  await btn(p, 'World').click()
  await expect(p.locator('.speech select').first()).toHaveValue('public')
  await p.locator('.speech select').first().selectOption('staff')
  await expect(p.locator('.line b')).toHaveText('medium')
  await btn(p, 'Studio').click()
  await details(p)
  await expect(p.locator('#context .priority')).toContainText('medium')
  expect((await saved(p)).sid).toBe(sid)
  expect(submitted).toBe(1)
  await close(p)
  await p.keyboard.press('Control+k')
  await expect(p.getByPlaceholder('Search commands or advisory IDs')).toBeVisible()
  await p.keyboard.press('Escape')
  await p.getByRole('link', { name: 'Reports', exact: true }).first().click()
  await details(p)
  await expect(p.getByRole('tabpanel')).toContainText('idna')
  await p.getByRole('tab', { name: 'SBOM components' }).click()
  await expect(p.getByRole('tabpanel')).toContainText('requests')
  await p.getByRole('tab', { name: 'Dependency tree' }).click()
  await expect(p.getByRole('tabpanel')).toContainText('Recorded dependency links')
  await close(p)
  const downloaded = p.waitForEvent('download')
  await btn(p, 'Download all (ZIP)').click()
  const z = await JSZip.loadAsync(readFileSync(await (await downloaded).path()))
  const report = JSON.parse(await z.file('review.json')!.async('text'))
  expect(
    report.original.findings.find((f: { package: string }) => f.package === 'idna').assessment.answers
      .exposure,
  ).toBe('staff')
  await p.getByRole('link', { name: 'Settings', exact: true }).first().click()
  await details(p)
  await expect(p.locator('.modal.sheet')).toContainText('FIRST EPSS')
  await close(p)
  await btn(p, 'Toggle theme').click()
  await expect(p.locator('html')).toHaveAttribute('data-theme', 'dark')
})
test('Mobile Studio accepts a project ZIP, preserves the selected ranking on mode switch and restores the project', async ({
  page: p,
}) => {
  await p.goto('/')
  await p
    .locator('[aria-label="ZIP input"]')
    .first()
    .setInputFiles('../backend/samples/zips/07-remediation.zip')
  await expect(p.locator('.readout')).toBeVisible()
  await details(p)
  await expect(p.locator('#overview')).toContainText('07-remediation.zip')
  await btn(p, 'Review fixes').click()
  await expect(p).toHaveURL(/fixes$/)
  await details(p)
  await expect(p.locator('#candidates')).toContainText('plan-03')
  await p.getByLabel('Fix ranking').selectOption('coverage')
  await close(p)
  await btn(p, 'World').click()
  await btn(p, 'Studio').click()
  await details(p)
  await expect(p.getByLabel('Fix ranking')).toHaveValue('coverage')
  const sid = (await saved(p)).sid
  await p.reload()
  await expect(p.locator('.seal')).toContainText('plan-')
  await details(p)
  await expect(p.locator('#candidates')).toContainText('plan-03')
  expect((await saved(p)).sid).toBe(sid)
  expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})
test('Local KEV metadata sample shows a linked CISA entry and score in Studio', async ({ page: p }) => {
  await p.setViewportSize({ width: 1280, height: 900 })
  await p.goto('/')
  await p
    .locator('[aria-label="ZIP input"]')
    .first()
    .setInputFiles('../examples/kev-metadata/requirements.txt')
  await expect(p.locator('.readout')).toBeVisible()
  await details(p)
  await p.getByLabel('Intelligence filter').selectOption('kev')
  const row = p.locator('tbody tr').filter({ hasText: 'CVE-2023-4863' }).first()
  await expect(row).toContainText('listed')
  await row.click()
  await expect(p.getByRole('dialog').last()).toContainText('CISA KEV · listed')
  await expect(p.getByRole('dialog').last()).toContainText('Global 30-day')
})

test('Animated Studio works with unavailable Docker and does not invent a success', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 1366, height: 860 })
  await p.emulateMedia({ reducedMotion: 'no-preference' })
  await p.goto('/dashboard')
  await btn(p, 'Try demo').click()
  await btn(p, '07-remediation').click()
  await expect(p.locator('.readout')).toBeVisible()
  await details(p)
  await expect(p.locator('#overview')).toContainText('07-remediation.zip')
  await btn(p, 'Review fixes').click()
  await expect(p).toHaveURL(/fixes$/)
  await details(p)
  await expect(p.locator('#candidates')).toContainText('plan-03')
  const sandbox = await (await p.request.get('/api/v1/sandbox')).json()
  if (!sandbox.available) {
    await p.locator('.sheet').getByRole('button', { name: 'Run sandbox test', exact: true }).click()
    await expect(btn(p, 'Verify again')).toBeVisible()
    await expect(p.locator('#candidates')).toContainText(/unverified|unavailable/i)
    await expect(p.locator('.best')).toHaveCount(0)
  }
})

test('World close-up retains pause, resume and Escape controls', async ({ page: p }) => {
  await p.setViewportSize({ width: 1100, height: 730 })
  await p.emulateMedia({ reducedMotion: 'no-preference' })
  await p.goto('/fixes')
  await btn(p, 'World').click()
  await expect(p.locator('canvas')).toHaveCount(1)
  await btn(p, 'Close-up').click()
  await btn(p, 'Pause motion').click()
  await expect(btn(p, 'Resume motion')).toBeVisible()
  await btn(p, 'Resume motion').click()
  await p.keyboard.press('Escape')
  await expect(btn(p, 'World map')).toBeVisible()
  await btn(p, 'Studio').click()
  await expect(p).toHaveURL(/fixes$/)
})
