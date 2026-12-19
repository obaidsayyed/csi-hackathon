import { test, expect } from '@playwright/test'
// This suite is launched separately with isolated, deterministic transport doubles.
for (const sample of ['07-remediation', '08-regression']) {
  test('controlled Docker transcript only · ' + sample, async ({ page: p }) => {
    expect((await (await p.request.get('/api/v1/sandbox')).json()).image).toBe('test double')
    await p.goto('/dashboard')
    await p
      .locator('.bar input[aria-label="ZIP input"]')
      .setInputFiles('../backend/samples/zips/' + sample + '.zip')
    await p.locator('.speech select').first().selectOption('staff')
    await expect(p.locator('.speech select').last()).toBeEnabled()
    await p.locator('.speech select').last().selectOption('external')
    await expect(p.locator('.line b')).toHaveText('high')
    await p.getByText('Continue', { exact: true }).click()
    await p.getByText('Verify in Docker', { exact: true }).click()
    await expect(p.locator('.line')).toContainText('Reports ready')
    const { vid } = await p.evaluate(() => JSON.parse(sessionStorage.getItem('r5.selection.1')!))
    const r = await (await p.request.get('/api/v1/scans/' + vid + '/result')).json()
    expect(r.summary.tested).toBe(3)
    expect(r.recommendation).toBeTruthy()
    await expect(p.locator('.line')).toContainText(r.recommendation.candidate_id)
    await p.getByText('Review outcome', { exact: true }).click()
    await expect(p.locator('dialog')).toContainText('Projected hearts')
    await p.getByText('View test evidence', { exact: true }).click()
    await expect(p.locator('dialog')).toContainText('Original baseline')
    await expect(p.locator('dialog .regression')).toHaveCount(sample.startsWith('08') ? 2 : 0)
    if (sample.startsWith('08'))
      await expect(p.locator('dialog')).toContainText('test_fixture.py::compatibility')
    await expect(p.locator('dialog')).toContainText('No edits applied')
  })
}
