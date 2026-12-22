import { test } from 'node:test'
import assert from 'node:assert/strict'
import { filterFindings } from '../src/logic'
import type { Finding } from '../src/types'
const row = {
  package: 'Pillow',
  version: '1',
  scope: 'p',
  advisory_id: 'A',
  identifiers: ['A'],
  assessment: { classification: 'unknown' },
} as Finding
test('historical unknowns are searchable without fabricated package evidence', () => {
  assert.deepEqual(filterFindings([row], 'unknown', 'Pillow'), [row])
  assert.deepEqual(filterFindings([row], 'usage:unknown', ''), [])
})
test('source evidence can be searched without changing the path verdict', () => {
  const f: Finding = {
    ...row,
    assessment: {
      ...row.assessment,
      usage: {
        level: 'package_used',
        detail: '',
        calls: [{ symbol: 'PIL.Image.new', file: 'labels.py', line: 10 }],
        imports: [],
      },
      knowledge: { area: 'Image conversion', cwes: ['CWE-400'] },
    },
  }
  for (const q of ['pil.image.new', 'CWE-400', 'labels.py', 'Image conversion']) {
    assert.deepEqual(filterFindings([row, f], 'usage:package_used', q), [f])
    assert.deepEqual(filterFindings([row, f], 'reachable', q), [])
  }
})
