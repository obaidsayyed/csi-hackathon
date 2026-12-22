import { MotionRig, type MotionState } from '../src/world/motion'
import { InstancedMesh } from 'three'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { order } from '../src/world/islands'
test('each island animates at rest with bounded instance buffers and deterministic poses', () => {
  const state: MotionState = {
    time: 0,
    belt: 0,
    engine: 0,
    preset: 0.32,
    lever: 0.68,
    exportAge: 10,
    busy: false,
    running: false,
    candidates: [1, 2, 3],
    results: {},
    findings: [1, 2, 3, 4, 5],
  }
  for (const id of order) {
    const rig = new MotionRig(id)
    const snapshot = (t: number) => {
      rig.update({ ...state, time: t, belt: 0.96 * t, engine: t })
      const values: number[] = []
      for (const mesh of rig.children)
        if (mesh instanceof InstancedMesh) {
          assert.ok(mesh.count <= mesh.instanceMatrix.count)
          const transforms = Array.from(mesh.instanceMatrix.array.slice(0, mesh.count * 16)) as number[]
          assert.ok(transforms.every(Number.isFinite))
          values.push(...transforms)
        }
      return values
    }
    const initial = snapshot(0.1)
    assert.notDeepEqual(initial, snapshot(1.13))
    assert.deepEqual(initial, snapshot(0.1))
    for (let frame = 0; frame < 48; frame++) snapshot(frame * 0.125)
    rig.release()
  }
})
