import { test } from 'node:test'
import assert from 'node:assert/strict'
import { order, route } from '../src/world/islands'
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
import { filterFindings, hearts, projected, terminal } from '../src/logic'
import type { Summary, Finding, Scan, Job, Verification } from '../src/types'
const summary = {
  packages: 3,
  unresolved: 0,
  priorities: { critical: 1, high: 2, medium: 1, low: 2, review: 1 },
} as Summary
test('whole snapshot heart weights, floor and manual review', () => {
  assert.equal(hearts(), null)
  assert.equal(hearts(summary), 5)
  assert.equal(hearts({ ...summary, priorities: { ...summary.priorities, low: 1 } }), 5.25)
  assert.equal(hearts({ ...summary, priorities: { ...summary.priorities, high: 100 } }), 0)
  assert.equal(hearts({ ...summary, unresolved: 3 }), null)
  assert.equal(
    hearts({ ...summary, priorities: { critical: 0, high: 0, medium: 0, low: 0, review: 4 } }),
    null,
  )
})
const row = (scope: string) =>
  ({
    scope,
    package: 'same',
    identifiers: [],
    version: '1',
    advisory_id: 'A',
    assessment: { classification: 'unknown', priority: 'high' },
  }) as unknown as Finding
test('filter covers repeated package names beyond first page', () => {
  const fs = Array.from({ length: 501 }, (_, i) => row('app-' + i))
  assert.equal(filterFindings(fs, 'urgent', '').length, 501)
  assert.equal(filterFindings(fs, 'unknown', 'app-500').length, 1)
  assert.equal(filterFindings(fs, 'reachable', '').length, 0)
  assert.equal(filterFindings([], '', '').length, 0)
})
test('no projection on absent, incomplete or ambiguous comparison', () => {
  const scan = { summary, findings: [row('a')] } as Scan
  const verification = {
    summary: { decision: 'verified' },
    original_unchanged: true,
    recommendation: { resolved: ['same/A'], remaining: [] },
  } as unknown as Verification
  assert.equal(projected(scan), null)
  assert.equal(projected(scan, verification), 6)
  assert.equal(projected({ ...scan, findings: [row('a'), row('b')] }, verification), null)
  assert.equal(projected(scan, { ...verification, original_unchanged: false }), null)
  assert.equal(hearts(summary), 5)
})
test('queued jobs are never results', () => {
  for (const status of ['queued', 'running', 'completed', 'failed', 'cancelled'])
    assert.equal(terminal({ status } as Job), !['queued', 'running'].includes(status))
})
import { observe } from '../src/api'
test('SSE closes after the terminal event and ignores duplicate or outdated messages', () => {
  class Feed extends EventTarget {
    static source: Feed
    closed = false
    constructor() {
      super()
      Feed.source = this
    }
    close() {
      this.closed = true
    }
    send(seq: number, status: string) {
      this.dispatchEvent(
        new MessageEvent('scan', { lastEventId: String(seq), data: JSON.stringify({ status }) }),
      )
    }
  }
  Object.assign(globalThis, { window: { EventSource: Feed }, EventSource: Feed })
  try {
    const seen: string[] = []
    const stop = observe(
      { id: 'test', status: 'queued' } as Job,
      (j) => seen.push(j.status),
      (e) => {
        throw e
      },
    )
    const feed = Feed.source
    feed.send(10, 'running')
    feed.send(10, 'running')
    feed.send(9, 'queued')
    feed.send(12, 'completed')
    feed.send(14, 'failed')
    assert.deepEqual(seen, ['running', 'completed'])
    assert.equal(feed.closed, true)
    stop()
  } finally {
    Reflect.deleteProperty(globalThis, 'window')
    Reflect.deleteProperty(globalThis, 'EventSource')
  }
})
