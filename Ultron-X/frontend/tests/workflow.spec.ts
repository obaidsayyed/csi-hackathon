import { test, expect, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import JSZip from 'jszip'
const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true }).first()
const close = async (p: Page) => {
  await p.keyboard.press('Escape')
  await expect(p.locator('dialog')).toHaveCount(0)
}
const file = (n: string) => '../backend/samples/zips/' + n + '.zip'
const saved = (p: Page) => p.evaluate(() => JSON.parse(sessionStorage.getItem('r5.selection.1') || '{}'))
const boot = async (p: Page) => {
  await p.goto('/world/dashboard')
  await expect(p).toHaveURL(/dashboard$/)
}
const upload = async (p: Page, n: string) => {
  await p.locator('.bar input[aria-label="ZIP input"]').setInputFiles(file(n))
}
const q = (p: Page) => p.locator('.speech select')
test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => {
    throw e
  })
  page.on('request', (r) => {
    if (r.url().startsWith('http')) expect(new URL(r.url()).hostname).toBe('127.0.0.1')
  })
})
test('empty state, ZIP scan, three classes, context sequence, evidence and saved answers', async ({
  page: p,
}) => {
  await boot(p)
  await expect(p.getByRole('img', { name: 'Unassessed' })).toBeVisible()
  const event = p.waitForResponse((r) => r.url().includes('/events?'))
  await upload(p, '05-context')
  expect((await event).headers()['content-type']).toContain('text/event-stream')
  await expect(q(p)).toHaveCount(2)
  for (const name of ['Reachable', 'No path found', 'Unknown path'])
    await expect(p.locator('.mobile').getByText(name + ' · 1 finding', { exact: true })).toBeVisible()
  await expect(p.locator('.line')).toContainText('medium')
  for (const [idx, choice, result] of [
    [0, 'public', 'high'],
    [0, 'staff', 'medium'],
    [1, 'external', 'high'],
  ] as const) {
    await q(p).nth(idx).selectOption(choice)
    await expect(p.locator('.line b')).toHaveText(result)
    await expect(q(p).first()).toBeEnabled()
  }
  await btn(p, 'Evidence').click()
  await expect(p.locator('dialog')).toContainText('MEDIUM')
  await expect(p.locator('dialog')).toContainText('formatting.py:5')
  await expect(p.locator('dialog')).toContainText('app.py:7')
  await close(p)
  await p.reload()
  await btn(p, 'Resume guided review').click()
  await expect(q(p).nth(1)).toHaveValue('external')
  await expect(p.locator('body').evaluate((b) => b.scrollWidth)).resolves.toBe(390)
  await btn(p, 'Continue').click()
  await btn(p, 'Skip verification').click()
  await expect(p).toHaveURL(/reports$/)
  await expect(p.locator('.line')).toContainText('Reports ready')
  expect((await saved(p)).vid).toBeUndefined()
})
test('real folder picker, source-only change, invalid ZIP and zero matches', async ({ page: p }) => {
  await boot(p)
  await p.locator('.bar input[aria-label="Folder input"]').setInputFiles('../backend/samples/05-context')
  await expect(q(p)).toHaveCount(2)
  const { sid } = await saved(p)
  const original = await (await p.request.get('/api/v1/scans/' + sid + '/result')).json()
  await btn(p, 'Scan project').click()
  const zip = await JSZip.loadAsync(readFileSync(file('05-context')))
  zip.file('05-context/formatting.py', readFileSync('../backend/samples/06-source-change/formatting.py'))
  await p.locator('dialog input[aria-label="ZIP input"]').setInputFiles({
    name: 'changed.zip',
    mimeType: 'application/zip',
    buffer: await zip.generateAsync({ type: 'nodebuffer' }),
  })
  await expect(p.locator('.mobile').last()).toContainText('No path found · 2 findings')
  const changed = await (await p.request.get('/api/v1/scans/' + (await saved(p)).sid + '/result')).json()
  expect(changed.manifest_fingerprint).toBe(original.manifest_fingerprint)
  expect(changed.source_fingerprint).not.toBe(original.source_fingerprint)
  await btn(p, 'Scan project').click()
  await p
    .locator('dialog input[aria-label="ZIP input"]')
    .setInputFiles({ name: 'bad.zip', mimeType: 'application/zip', buffer: Buffer.from('broken') })
  await expect(p.locator('.speech .error')).toBeVisible()
  await upload(p, '03-unresolved')
  await expect(p.locator('.line')).toContainText('0 matches · 3 unresolved')
  await expect(p.locator('body')).not.toContainText('fixed ✓')
  await btn(p, 'Scan history').click()
  await expect(p.locator('dialog')).toContainText('bad.zip')
  await expect(p.locator('dialog')).toContainText('changed.zip')
})
test('single finding, fallback polling, paging, repeated scopes and filters', async ({ page: p }) => {
  await p.addInitScript(() => Object.defineProperty(window, 'EventSource', { value: undefined }))
  await boot(p)
  await upload(p, '04-alternate')
  await expect(p.locator('.line')).toContainText('1 match')
  await btn(p, 'Scan project').click()
  const z = new JSZip()
  for (let i = 0; i < 45; i++)
    z.file(
      'p' + i + '/requirements.txt',
      readFileSync('../backend/samples/04-alternate/requirements.txt'),
    )
  await p.locator('dialog input[aria-label="ZIP input"]').setInputFiles({
    name: 'many.zip',
    mimeType: 'application/zip',
    buffer: await z.generateAsync({ type: 'nodebuffer' }),
  })
  await btn(p, 'Findings (45)').click()
  await btn(p, 'Next').click()
  await expect(p.locator('dialog')).toContainText('Page 2')
  await p.getByRole('searchbox').fill('p44')
  await expect(p.locator('dialog')).toContainText('p44')
})
test('demo, verification link, assistant, all exports, history and invalidation', async ({
  page: p,
}) => {
  await boot(p)
  await btn(p, 'Try demo').click()
  await btn(p, 'Full demo · 07 with Docker').click()
  await q(p).first().selectOption('staff')
  await expect(q(p).last()).toBeEnabled()
  await q(p).last().selectOption('external')
  await expect(p.locator('.line b')).toHaveText('high')
  await btn(p, 'Continue to Docker').click()
  await expect(p).toHaveURL(/reports$/)
  await expect(p.locator('.line')).toContainText('Reports ready')
  const { sid, vid } = await saved(p)
  expect(vid).toBeTruthy()
  expect(vid).not.toEqual(sid)
  const v = await (await p.request.get('/api/v1/scans/' + vid + '/result')).json()
  expect(v.source_scan_id).toBe(sid)
  expect(v.original_unchanged).toBe(true)
  expect(v.candidates).toHaveLength(3)
  if (!v.sandbox.available) {
    expect(v.summary.tested).toBe(0)
    expect(v.recommendation).toBeNull()
    await expect(p.locator('.line')).toContainText('Unverified')
  }
  await btn(p, 'Ask Ultron X').click()
  await btn(p, 'What was tested?').click()
  await expect(p.locator('dialog section.evidence')).toContainText(/deterministic|ollama/, {
    timeout: 70000,
  })
  await close(p)
  await btn(p, 'Review outcome').click()
  const dl = async (label: string) => {
    const pending = p.waitForEvent('download')
    await p.locator('dialog .stack').getByRole('button', { name: label, exact: true }).click()
    const d = await pending
    return readFileSync(await d.path())
  }
  const data = JSON.parse((await dl('Review JSON')).toString())
  expect(data.verification_id).toBe(vid)
  expect(data.verification).toEqual(v)
  expect((await dl('Summary PDF')).subarray(0, 4).toString()).toBe('%PDF')
  expect(JSON.parse((await dl('SARIF')).toString()).runs[0].results.length).toBe(2)
  expect(JSON.parse((await dl('SBOM')).toString()).components.length).toBe(2)
  expect(JSON.parse((await dl('VEX')).toString()).vulnerabilities[0].analysis.state).toBe('in_triage')
  const bundle = await JSZip.loadAsync(await dl('All five (ZIP)'))
  expect(Object.keys(bundle.files)).toHaveLength(5)
  await close(p)
  await p.reload()
  await expect(p.locator('.line')).toContainText(
    v.recommendation ? v.recommendation.candidate_id : 'Unverified',
  )
  await btn(p, 'Project dashboard').click()
  await btn(p, 'Deployment context').click()
  await p.locator('dialog select').last().selectOption('unknown')
  await expect(p.locator('dialog')).toContainText('historical')
  expect((await saved(p)).vid).toBeUndefined()
  expect((await p.request.get('/api/v1/scans/' + sid + '/review?verification_id=' + vid)).status()).toBe(
    409,
  )
  await close(p)
  await btn(p, 'Scan history').click()
  await p.locator('dialog').getByText('Historical evidence').first().click()
  await expect(p.locator('dialog')).toContainText('Historical comparison')
})
test('manual exploration, resume, reduced motion, report previews and settings', async ({ page: p }) => {
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await boot(p)
  await upload(p, '06-source-change')
  await expect(p.locator('.line')).toContainText('3 matches')
  await btn(p, 'Settings').click()
  await btn(p, 'Local AI').click()
  await expect(p.locator('dialog')).toContainText('qwen2.5:3b')
  await close(p)
  await btn(p, 'Resume guided review').click()
  await expect(p).toHaveURL(/dashboard$/)
  await btn(p, 'Skip verification').click()
  await expect(p).toHaveURL(/reports$/)
  await btn(p, 'Preview').click()
  await p.locator('dialog').getByRole('button', { name: 'json', exact: true }).click()
  await expect(p.locator('dialog pre')).toContainText('r5.review.v1')
  await p.locator('dialog nav').getByText('VEX').click()
  await expect(p.locator('dialog')).toContainText('in_triage')
  await p.locator('dialog nav').getByText('SBOM').click()
  await expect(p.locator('dialog')).toContainText('Inventory · 3')
})
test('WebGL world, bridge travel, escape, camera queue, map and reduced motion', async ({ page: p }) => {
  test.setTimeout(180000)
  await p.setViewportSize({ width: 980, height: 650 })
  await boot(p)
  const canvas = await p.locator('canvas').elementHandle()
  await btn(p, 'World map').click()
  await btn(p, 'Return').click()
  await btn(p, 'Tested fixes').click()
  await expect(p).toHaveURL(/fixes$/)
  await p.keyboard.press('Escape')
  await expect(btn(p, 'Candidates')).toBeVisible()
  await btn(p, 'SBOM & reports').click()
  await btn(p, 'Settings').click()
  await expect(p).toHaveURL(/settings$/)
  await expect(btn(p, 'Advisory DB')).toBeVisible()
  expect(await canvas?.evaluate((c) => c.isConnected)).toBeTruthy()
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await btn(p, 'Project dashboard').click()
  await expect(btn(p, 'Upload ZIP')).toBeVisible()
  await expect(p.locator('.travel')).toHaveCount(0)
})
test('reload needs re-selection, changed revision refused, new run recovers', async ({ page: p }) => {
  await boot(p)
  await upload(p, '07-remediation')
  await expect(q(p)).toHaveCount(2)
  await p.reload()
  await btn(p, 'Resume guided review').click()
  await btn(p, 'Continue').click()
  await btn(p, 'Verify in Docker').click()
  await expect(p.locator('dialog')).toContainText('original revision')
  await p.locator('dialog input[aria-label="ZIP input"]').setInputFiles(file('08-regression'))
  await expect(p.locator('.speech .error')).toContainText('changed')
  await btn(p, 'Return to source').click()
  await btn(p, 'Resume guided review').click()
  await expect(p).toHaveURL(/dashboard$/)
  await btn(p, 'Scan project').click()
  await p.locator('dialog summary').first().click()
  await p.getByPlaceholder('my-project').fill('08-regression')
  await btn(p, 'Scan relative folder').click()
  await expect(p.locator('.line')).toContainText('idna')
  await btn(p, 'Skip').click()
  await btn(p, 'Verify in Docker').click()
  await expect(p.locator('.line')).toContainText('Reports ready')
  const { vid } = await saved(p)
  const v = await (await p.request.get('/api/v1/scans/' + vid + '/result')).json()
  expect(v.original_unchanged).toBe(true)
  if (!v.sandbox.available) {
    expect(v.summary.tested).toBe(0)
    expect(v.recommendation).toBeNull()
  }
})
test('cancel real job, then drag a valid ZIP, reset demo without deleting prior history', async ({
  page: p,
}) => {
  await boot(p)
  const content = Array.from({ length: 12500 }, (_, i) => 'r5sample' + i + '==1.0').join('\n')
  await p
    .locator('.bar input[aria-label="ZIP input"]')
    .setInputFiles({ name: 'requirements.txt', mimeType: 'text/plain', buffer: Buffer.from(content) })
  await p.locator('.speech').getByText('Cancel job').click()
  await expect(p.locator('.speech .error')).toContainText('cancelled')
  const id = (await saved(p)).sid
  await p.evaluate(
    (bytes) => {
      const dt = new DataTransfer()
      dt.items.add(new File([new Uint8Array(bytes)], 'sample.zip', { type: 'application/zip' }))
      document
        .querySelector('main')!
        .dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }))
    },
    Array.from(readFileSync(file('05-context'))),
  )
  await expect(q(p)).toHaveCount(2)
  await btn(p, 'Scan project').click()
  await p.locator('dialog').getByText('Try demo').first().click()
  await btn(p, '05-context').click()
  await expect(q(p)).toHaveCount(2)
  const original = (await saved(p)).sid
  await btn(p, 'Reset demo').click()
  await expect(q(p)).toHaveCount(2)
  expect((await saved(p)).sid).not.toBe(original)
  expect((await p.request.get('/api/v1/scans/' + id)).status()).toBe(200)
})
test('desktop fallback completes without WebGL', async ({ page: p }) => {
  await p.addInitScript(() => {
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', { value: () => null })
  })
  await p.setViewportSize({ width: 1440, height: 900 })
  await boot(p)
  await expect(p.locator('.compact')).toBeVisible()
  await upload(p, '05-context')
  await btn(p, 'Skip').click()
  await btn(p, 'Skip verification').click()
  await expect(p.locator('.line')).toContainText('Reports ready')
  await expect(p.locator('canvas')).toHaveCount(0)
})
test('scripted local UI benchmark | 05 then 07 | staff + external', async ({ page: p }) => {
  test.setTimeout(360000)
  const now = () => Math.round(performance.now())
  const status = await (await p.request.get('/api/v1/assistant')).json()
  let preload_ms: number | null = null
  if (status.model_listed) {
    const t = now()
    const ready = await (await p.request.post('/api/v1/assistant/preload', { data: {} })).json()
    if (ready.loaded) preload_ms = now() - t
  }
  await boot(p)
  await btn(p, 'Try demo').click()
  const begin = now()
  await btn(p, '05-context').click()
  await expect(q(p)).toHaveCount(2)
  const first_ms = now() - begin,
    first = await saved(p)
  await btn(p, 'Skip').click()
  await btn(p, 'Skip verification').click()
  await expect(p.locator('.line')).toContainText('Reports ready')
  await btn(p, 'Project dashboard').click()
  await btn(p, 'Scan project').click()
  await p.locator('dialog').getByText('Try demo').first().click()
  await btn(p, 'Full demo · 07 with Docker').click()
  await q(p).first().selectOption('staff')
  await expect(q(p).last()).toBeEnabled()
  await q(p).last().selectOption('external')
  await expect(p.locator('.line b')).toHaveText('high')
  const explain = async (label: string) => {
    await p.locator('.speaker').click()
    const reply = p.waitForResponse((r) => r.url().endsWith('/explain'), { timeout: 80000 })
    await btn(p, label).click()
    const data = await (await reply).json()
    await expect(p.locator('dialog .evidence').first()).toContainText(data.engine)
    await close(p)
    return data.engine
  }
  const priority = await explain('Why this priority?')
  await btn(p, 'Continue to Docker').click()
  await expect(p.locator('.line')).toContainText('Reports ready', { timeout: 180000 })
  const tests = await explain('What was tested?')
  const elapsed_ms = now() - begin,
    { sid, vid } = await saved(p)
  const r = await (await p.request.get('/api/v1/scans/' + vid + '/result')).json()
  const worker_ms = await Promise.all(
    [first.sid, sid, vid].map(
      async (id) => (await (await p.request.get('/api/v1/scans/' + id)).json()).duration_ms,
    ),
  )
  const passed = (row: typeof r) =>
    row.tests?.passed === 4 && row.tests?.total === 4 && row.tests?.skipped === 0
  const complete = !!(
    priority === 'ollama' &&
    tests === 'ollama' &&
    r.original_unchanged &&
    passed(r.baseline) &&
    r.candidates.length === 3 &&
    r.candidates.every(passed) &&
    r.candidates.filter((c: typeof r) => c.type === 'single' && c.comparison.remaining.length === 1)
      .length === 2 &&
    r.candidates.some(
      (c: typeof r) =>
        c.type === 'combined' &&
        c.id === r.recommendation?.candidate_id &&
        c.comparison.remaining.length === 0,
    )
  )
  console.log(
    'UI_TIMING ' +
      JSON.stringify({
        view: 'compact 390x844',
        preload_ms,
        first_ms,
        elapsed_ms,
        worker_ms,
        human_wait_ms: 0,
        engines: [priority, tests],
        tested: r.summary.tested,
        decision: r.summary.decision,
        blockers: r.blockers,
        first_under_5s: first_ms <= 5000,
        full_target_met: complete ? first_ms <= 5000 && elapsed_ms <= 40000 : null,
      }),
  )
  if (process.env.R5_STRICT === '1') {
    expect(complete).toBeTruthy()
    expect(first_ms).toBeLessThanOrEqual(5000)
    expect(elapsed_ms).toBeLessThanOrEqual(40000)
  }
})
test('WebGL avatar click and real automatic archive travel without duplicate scans', async ({
  page: p,
}) => {
  test.setTimeout(150000)
  await p.setViewportSize({ width: 980, height: 650 })
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await boot(p)
  await expect(p.locator('canvas')).toBeVisible()
  await expect(p.locator('.loader')).toHaveCount(0)
  let submits = 0
  p.on('request', (r) => {
    if (r.method() === 'POST' && r.url().endsWith('/scans')) submits++
  })
  await expect(async () => {
    if (!(await p.locator('dialog').count())) await p.mouse.click(481, 378)
    await expect(p.locator('dialog')).toHaveCount(1, { timeout: 900 })
  }).toPass({ timeout: 20000 })
  await expect(p.locator('dialog')).toContainText('Ask Ultron X')
  await close(p)
  await upload(p, '05-context')
  await expect(q(p)).toHaveCount(2)
  await btn(p, 'Continue').click()
  await p.emulateMedia({ reducedMotion: 'no-preference' })
  await btn(p, 'Skip verification').click()
  await expect(p).toHaveURL(/reports$/)
  await expect(p.locator('.line')).toContainText('Reports ready', { timeout: 40000 })
  expect(submits).toBe(1)
})
