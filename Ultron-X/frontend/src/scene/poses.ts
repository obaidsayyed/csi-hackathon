import { Vector3 } from 'three'
import { sheetOffset, tileX, type Studio } from './model'
import { formats, hues, type Point } from './network'
export const point = (n: Point) => new Vector3((n.x - 600) / 100, (320 - n.y) / 100, n.z / 100)
export type Triple = [number, number, number]
export function pose(m: Studio, i: number) {
  const n = m.nodes.find((p) => p.id === m.slots[i])
  const c = m.s.candidates[i]
  const active = !!c && m.ui.selected.includes(c.id),
    k = formats[i],
    state = m.states[k]
  const status = c?.status
  const failed = status === 'failed'
  const offset = sheetOffset(i, m)
  let pos: Triple = [0, 0, 0],
    rot: Triple = [0, 0, 0],
    size: Triple = [0.001, 0.001, 0.001],
    color = '#c4ceda'
  if (m.step === 0 && n) {
    pos = point(n).toArray()
    const r = (n.r / 50) * (m.o.hover === n.id ? 1.12 : 1)
    size = [r, r, r]
    color = hues[n.f?.reachability ?? 'library']
  } else if (m.step === 1 && c) {
    pos = [
      tileX(m.s.candidates.indexOf(c), m) / 100,
      (active ? -0.1 : 0.33) + (m.ui.running ? 0.37 : 0),
      active ? 0.3 : -0.32,
    ]
    rot = [-0.05, active ? -0.18 : 0.32, failed ? -0.16 : 0]
    size = [1.98, 2.54, 0.44]
    color = m.prefs.night ? '#617082' : '#d9e2ed'
  } else if (m.step === 2 && i < formats.length) {
    const done = state === 'done',
      over = m.o.hover === k
    pos = [
      done ? (i - 2) * 0.84 : offset * 2.14,
      done ? -2.06 : over ? 0.38 : -0.05 - Math.abs(offset) * 0.075,
      done ? 1.7 : state === 'loading' ? 2 : 1 - Math.abs(offset) * 0.76,
    ]
    rot = [done ? -1.17 : -0.09, -offset * 0.22 + (over ? 0.16 : 0), offset * -0.034]
    size = done ? [0.72, 0.93, 0.07] : [2.02, 2.85, 0.13]
    color = '#e6ebf1'
  } else if (m.step === 3 && i < formats.length) {
    const walls: Triple[] = [
      [-1.45, 0.22, 0],
      [1.45, 0.22, 0],
      [0, 0.22, -1.44],
      [0, 1.65, 0],
      [0, -1.21, 0],
    ]
    pos = walls[i]
    rot = [i >= 3 ? Math.PI / 2 : 0, i < 2 ? Math.PI / 2 : 0, 0]
    size = [2.91, 2.9, 0.105]
    color = '#c2d5e9'
  }
  return { n, c, k, pos, rot, size, color, state, status, active }
}
