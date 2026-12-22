import { test } from 'node:test'
import assert from 'node:assert/strict'
import { network, links, packageId, type Snapshot } from '../src/scene/network'
import type { Package } from '../src/types'
import type { Finding } from '../src/console/data'

const pkg = (scope: string, name: string, version: string | null = '1.0', relationship = 'direct') =>
  ({ scope, name, version, relationship }) as Package
const advisory = (scope: string, id: string) =>
  ({
    scope,
    id,
    package: 'lib-a',
    version: '1.0',
    priority: 'review',
    reachability: 'reachable',
    callPath: ['app', 'wrapper', 'wrapper', 'lib_a.operation'],
    original: { assessment: { input_origin: null } },
  }) as unknown as Finding
const snapshot = (components: Package[], findings: Finding[] = []) =>
  ({ project: { name: 'static analysis' }, components, findings }) as Snapshot

test('Scoped package graph groups advisory IDs and separates versions and paths', () => {
  const s = snapshot(
    [pkg('one', 'Lib.A'), pkg('two', 'LIB_A'), pkg('one', 'lib-a', '2.0')],
    [advisory('one', 'a'), advisory('two', 'b'), advisory('one', 'c')],
  )
  const points = network(s, [], 'c')
  assert.equal(new Set(points.map((x) => x.id)).size, points.length)
  assert.deepEqual(
    points.filter((x) => x.kind === 'package').map((x) => x.matches.map((f) => f.id)),
    [['a', 'c'], ['b'], []],
  )
  assert.equal(points[1].f?.id, 'c')
  assert.equal(points.filter((n) => n.kind === 'input').length, 0)
  assert.equal(points.filter((n) => n.kind === 'module').length, 4)
})
test('Graph uses recorded parents only when the target version is unambiguous', () => {
  const parents = [pkg('one', 'parent'), pkg('one', 'lib_a', '1.0', 'transitive')]
  const edge = {
    scope: 'one',
    parent: 'parent',
    parent_version: '1.0',
    dependency: 'lib-a',
    in_inventory: true,
  }
  const points = network(snapshot(parents), [edge])
  const matches = links(points).filter((x) => x.parent.id === packageId(parents[0]))
  assert.equal(matches.length, 1)
  assert.equal(matches[0].child.id, packageId(parents[1]))
  const many = network(snapshot([...parents, pkg('one', 'LIB.A', '2.0', 'transitive')]), [edge])
  assert.equal(links(many).filter((x) => x.parent.id === packageId(parents[0])).length, 0)
})
test('The bounded canvas retains a selected package and only draws observed input', () => {
  const f = advisory('scope80', 'selected')
  f.original.assessment.input_origin = { file: 'app.py', line: 16, kind: 'input' }
  const s = snapshot(
    Array.from({ length: 81 }, (_, i) => pkg('scope' + i, 'lib_a')),
    [f],
  )
  const points = network(s, [], f.id)
  assert.equal(points.filter((p) => p.kind === 'package').length, 38)
  assert.equal(points.find((p) => p.kind === 'input')?.name, 'app.py:16')
  assert.equal(s.components.length, 81)
  assert.equal(network(snapshot([]), []).length, 1)
})
