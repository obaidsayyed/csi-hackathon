import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyFix, reprioritize, resetProject, sample, saveSettings } from '../src/api/mock'
import { compare, counts } from '../src/logic'
import { order, route } from '../../../src/world/islands'
import { downloadReport, payload } from '../src/api/reportsApi'
import JSZip from 'jszip'
test('demo counters and deployment assumptions', () => {
  const s = sample()
  assert.equal(s.components.length, 38)
  assert.deepEqual(counts(s), { reachable: 1, no_path_found: 2, unknown: 1, library: 1 })
  assert.equal(s.project.healthHearts, 4.5)
  const staff = reprioritize(s, { upload: 'Staff', origin: 'Staff' })
  const mixed = reprioritize(s, { upload: 'Staff', origin: 'Customers' })
  assert.ok(staff.project.healthHearts > mixed.project.healthHearts)
  assert.ok(mixed.project.healthHearts > s.project.healthHearts)
  assert.deepEqual(staff.findings[1].evidence, s.findings[1].evidence)
})
test('ranking, tie break, missing requirements and apply guard', async () => {
  const s = await resetProject()
  assert.deepEqual(compare(s).find((c) => c.recommended)?.ids, [1, 2])
  assert.deepEqual(
    compare(reprioritize(s, { upload: 'Staff', origin: 'Staff' })).find((c) => c.recommended)?.ids,
    [1],
  )
  await assert.rejects(applyFix([3]))
  for (const key of ['tests', 'packages', 'docker']) {
    const draft = await saveSettings({ ...s.settings, [key]: false })
    assert.equal(
      compare(draft).some((c) => c.recommended),
      false,
    )
    await assert.rejects(applyFix([1]))
  }
  await resetProject()
  const applied = await applyFix([1, 2])
  assert.equal(applied.findings.length, 2)
  assert.equal(applied.components.find((c) => c.name === 'pyyaml')?.version, '6.0.2')
  await resetProject()
})
test('all bridge chains are continuous in route order', () => {
  for (const a of order)
    for (const b of order) {
      const legs = route(a, b)
      assert.ok(legs.length <= 2)
      let cursor = a
      for (const leg of legs) {
        assert.equal(leg.reverse ? leg.to : leg.from, cursor)
        assert.ok(leg.curve.getLength() > 0)
        cursor = leg.destination
      }
      assert.equal(cursor, b)
    }
  assert.deepEqual(
    route('reports', 'settings').map((c) => c.destination),
    ['dashboard', 'settings'],
  )
})
test('five valid reports in ZIP, including PDF header and machine-readable counts', async () => {
  const s = sample()
  const zip = await JSZip.loadAsync(await (await downloadReport('zip', s)).arrayBuffer())
  assert.equal(Object.keys(zip.files).length, 5)
  const bytes = await zip.file('R5-summary.pdf')!.async('nodebuffer')
  assert.equal(bytes.subarray(0, 5).toString(), '%PDF-')
  const read = async (file: string) => JSON.parse(await zip.file('R5-' + file)!.async('string'))
  assert.equal((await read('results.sarif')).runs[0].results.length, 5)
  assert.equal((await read('sbom.cdx.json')).components.length, 38)
  assert.equal((await read('vex.json')).statements.length, 4)
  assert.deepEqual(await read('findings.json'), payload('json', s))
})
test('passing individual upgrades do not verify an untested combination', () => {
  const s = sample()
  s.testedSets = [[1], [2]]
  const combo = compare(s).find((c) => c.ids.join() === '1,2')
  assert.equal(combo?.verified, false)
  assert.equal(combo?.recommended, false)
})
