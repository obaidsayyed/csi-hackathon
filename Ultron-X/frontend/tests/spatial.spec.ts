import { test, expect, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import type { Scan } from '../src/types'
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true }).first()
const selection = (p: Page) =>
  p.evaluate(() => JSON.parse(sessionStorage.getItem('r5.selection.1') || '{}'))
test.beforeEach(async ({ page: p }) => {
  p.on('pageerror', (e) => {
    throw e
  })
  p.on('request', (req) => {
    if (req.url().startsWith('http')) expect(new URL(req.url()).hostname).toBe('127.0.0.1')
  })
  await p.emulateMedia({ reducedMotion: 'reduce' })
  p.setDefaultTimeout(20000)
})
test('Static multi-advisory project keeps every row, usage and backend JSON across views', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 1360, height: 850 })
  await p.goto('/dashboard')
  await p.getByLabel('ZIP input').first().setInputFiles('../examples/spatial-static/spatial-multi.zip')
  await expect(p.locator('.readout')).toBeVisible()
  const { sid } = await selection(p)
  const scan: Scan = await (await p.request.get('/api/v1/scans/' + sid + '/result')).json()
  expect(scan.findings.length).toBeGreaterThan(40)
  const brotli = scan.findings.filter((f) => f.package === 'brotli')
  expect(brotli).toHaveLength(2)
  for (const f of brotli) {
    expect(f.assessment.classification).toBe('unknown')
    expect(f.assessment.usage?.level).toBe('package_used')
  }
  const count = scan.findings.length
  console.log(
    'GENERATED_STATIC_REGRESSION',
    JSON.stringify({
      count,
      pillow: scan.findings.filter((f) => f.package === 'pillow').length,
      brotli: brotli.length,
      paths: scan.summary.reachability,
    }),
  )
  await p.locator('svg [role=button][aria-label=brotli]').press('Enter')
  const choice = p.getByLabel('Advisory on this package')
  await expect(choice.locator('option')).toHaveCount(2)
  for (const f of brotli) {
    await choice.selectOption(f.finding_id)
    await expect(p.locator('.callout')).toContainText(f.advisory_id)
    expect((await selection(p)).focus).toBe(f.finding_id)
  }
  await button(p, 'Close finding').click()
  await button(p, 'Details').click()
  const rows = p.locator('#findings tbody tr')
  await expect(rows).toHaveCount(40)
  for (let offset = 40; offset < count; offset += 40) await button(p, 'Show more findings').click()
  await expect(rows).toHaveCount(count)
  await p.getByLabel('Search findings').fill('pillow')
  await expect(rows).toHaveCount(scan.findings.filter((f) => f.package === 'pillow').length)
  await p.keyboard.press('Escape')
  await button(p, 'World').click()
  await expect(button(p, 'All findings')).toContainText(count + ' findings')
  await button(p, 'All findings').click()
  await p.getByRole('searchbox').fill('brotli')
  for (const f of brotli) await expect(p.locator('dialog')).toContainText(f.advisory_id)
  await p.keyboard.press('Escape')
  await button(p, 'Studio').click()
  const download = p.waitForEvent('download')
  await button(p, 'Export JSON').click()
  const report = JSON.parse(readFileSync(await (await download).path(), 'utf8'))
  expect(report.original.findings).toEqual(scan.findings)
  expect((await selection(p)).sid).toBe(sid)
})
test('World routes survive direct entry, refresh, Back and Forward with a visible Studio dock', async ({
  page: p,
}) => {
  await p.goto('/world')
  await expect(p).toHaveURL(/world\/dashboard$/)
  for (const step of ['dashboard', 'fixes', 'reports', 'settings']) {
    await p.goto('/world/' + step)
    await expect(button(p, 'Studio')).toBeVisible()
    await p.reload()
    await button(p, 'Studio').click()
    await expect(p.getByRole('link', { name: step, exact: false })).toHaveAttribute(
      'aria-current',
      'page',
    )
    await expect(p.locator('footer.dock')).toBeInViewport({ ratio: 0.99 })
    await p.goBack()
    await expect(button(p, 'Studio')).toBeVisible()
    await p.goForward()
    await expect(p.locator('footer.dock')).toBeVisible()
    await expect(p.locator('[data-honeycomb]')).toHaveCount(0)
  }
})
test('Switching during a real result request keeps one job and the original upload for verification', async ({
  page: p,
}) => {
  let scans = 0,
    checks = 0
  p.on('request', (r) => {
    if (r.method() === 'POST' && r.url().endsWith('/scans')) scans++
    if (r.method() === 'POST' && r.url().includes('/verify?')) checks++
  })
  let release = () => {}
  const paused = new Promise<void>((done) => {
    release = done
  })
  await p.route(
    '**/scans/*/result',
    async (route) => {
      await paused
      await route.continue()
    },
    { times: 1 },
  )
  await p.goto('/dashboard')
  const fetching = p.waitForRequest('**/scans/*/result')
  await p.getByLabel('ZIP input').first().setInputFiles('../backend/samples/zips/07-remediation.zip')
  await fetching
  const { sid } = await selection(p)
  await button(p, 'World').click()
  await expect(button(p, 'Studio')).toBeVisible()
  release()
  await expect(button(p, 'Findings (2)')).toBeVisible()
  await button(p, 'Studio').click()
  await p.getByRole('link', { name: 'Fixes', exact: true }).click()
  await expect(p.locator('.seal')).toContainText('plan-')
  await button(p, 'Run sandbox test').click()
  const posting = p.waitForResponse((r) => r.url().includes('/verify?strategy=balanced'))
  await button(p, 'Verify in Docker').click()
  const response = await posting
  expect(response.status()).toBe(202)
  const vid = (await response.json()).id
  await button(p, 'World').click()
  await expect(button(p, 'Studio')).toBeVisible()
  expect(await selection(p)).toMatchObject({ sid, vid })
  expect([scans, checks]).toEqual([1, 1])
})
test('WebGL Studio retains one canvas across all four steps and switches through the honeycomb', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 1200, height: 800 })
  await p.emulateMedia({ reducedMotion: 'no-preference' })
  await p.goto('/dashboard')
  await button(p, 'Try demo').click()
  await button(p, '07-remediation').click()
  await expect(p.locator('.readout')).toBeVisible()
  await button(p, '3D').click()
  const canvas = p.locator('.studio canvas')
  await expect(canvas).toBeVisible()
  await expect(p.locator('.nodeLabel').filter({ hasText: 'idna' }).first()).toBeVisible()
  await canvas.evaluate((el) => el.setAttribute('data-tracked', 'yes'))
  for (const name of ['Fixes', 'Reports', 'Settings']) {
    await p.getByRole('link', { name, exact: true }).click()
    await expect(canvas).toHaveAttribute('data-tracked', 'yes')
    if (name === 'Fixes') {
      await expect(p.locator('.tileLabel')).toHaveCount(3)
      await p.locator('.tileLabel').last().click()
      await expect(p.locator('.seal')).toContainText('plan-03')
    }
    if (name === 'Reports') await expect(p.locator('.turns button')).toHaveCount(5)
    if (name === 'Settings') await expect(p.locator('.dial')).toHaveCount(3)
  }
  await button(p, 'World').click()
  await expect(p.locator('[data-honeycomb=world]')).toHaveCount(1)
  await expect(button(p, 'Studio')).toBeVisible()
  await button(p, 'Studio').click()
  await expect(p.locator('[data-honeycomb=studio]')).toHaveCount(1)
  await expect(canvas).toBeVisible()
  await expect(p.locator('[data-honeycomb]')).toHaveCount(0)
  await expect(p).toHaveURL(/\/settings$/)
})
test('Static core example shows actual call evidence, a complete inventory and scan history', async ({
  page: p,
}) => {
  await p.goto('/')
  await p.getByLabel('ZIP input').first().setInputFiles('../examples/spatial-static/spatial-core.zip')
  await expect(p.locator('.readout')).toBeVisible()
  const { sid } = await selection(p)
  const scan: Scan = await (await p.request.get('/api/v1/scans/' + sid + '/result')).json()
  expect(scan.summary.reachability).toEqual({ reachable: 1, no_path_found: 0, unknown: 1 })
  const cert = scan.findings.find((f) => f.package === 'certifi')
  expect(cert?.assessment.usage?.level).toBe('package_used')
  await p.locator('svg [role=button][aria-label=certifi]').press('Enter')
  await expect(p.locator('.callout')).toContainText(cert!.advisory_id)
  await button(p, 'Add to scope').click()
  await button(p, 'Close finding').click()
  await button(p, 'Details').click()
  await expect(p.locator('.modal.sheet')).toContainText('Inspection scope · 1')
  await p.keyboard.press('Escape')
  await button(p, 'More actions').click()
  await button(p, 'Dependencies').click()
  await expect(p.locator('.modal.sheet')).toContainText('Inventory · 2 entries')
  await p.keyboard.press('Escape')
  await button(p, 'Scan history').click()
  await expect(p.locator('.modal.sheet')).toContainText('spatial-core.zip')
})
test('Studio report sheets download real files from the original review', async ({ page: p }) => {
  await p.setViewportSize({ width: 1240, height: 820 })
  await p.goto('/')
  await p.getByLabel('ZIP input').first().setInputFiles('../backend/samples/zips/05-context.zip')
  await expect(p.locator('.readout')).toBeVisible()
  const { sid } = await selection(p)
  await p.getByRole('link', { name: 'Reports', exact: true }).click()
  for (const kind of ['pdf', 'json', 'sbom', 'sarif', 'vex']) {
    const route = '/api/v1/scans/' + sid + '/reports/' + kind
    const real = p.waitForResponse((r) => new URL(r.url()).pathname === route)
    const download = p.waitForEvent('download')
    await p.locator('svg [aria-label="Download ' + kind.toUpperCase() + '"]').press('Enter')
    const response = await real
    expect(response.status()).toBe(200)
    const bytes = readFileSync(await (await download).path())
    expect(bytes.equals(await response.body())).toBe(true)
    if (kind === 'pdf') expect(bytes.subarray(0, 4).toString()).toBe('%PDF')
    if (kind === 'vex')
      expect(JSON.parse(bytes.toString()).vulnerabilities[0].analysis.state).toBe('in_triage')
  }
})
