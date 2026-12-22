import { CatmullRomCurve3, Vector3 } from 'three'
import type { Island } from '../types'
export const order: Island[] = ['dashboard', 'fixes', 'reports', 'settings']
export const tabs = ['Project dashboard', 'Tested fixes', 'SBOM & reports', 'Settings']
export const names = ['The project house', 'Tested fixes', 'The archive', 'Offline engine']
export const number = (id: Island) => '0' + (order.indexOf(id) + 1)
export const view = new Vector3(0, 0.49, 0.872).normalize()
export const home = (x: number, z: number, height: number, aim: number) => ({
  position: new Vector3(x, 0, z),
  height,
  target: new Vector3(x, aim, z),
})
export const islands = {
  dashboard: home(0, 0, 30, 1.4),
  fixes: home(22, 17, 26, 1),
  reports: home(-20, 19, 26, 1),
  settings: home(23, -10, 29, 4.25),
}
export const mapPose = { target: new Vector3(2, 2.45, 3), height: 45 }
export interface Bridge {
  from: Island
  to: Island
  curve: CatmullRomCurve3
}
function bridge(
  from: Island,
  to: Island,
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  bend: number,
): Bridge {
  const a = new Vector3(x1, 0.15, z1),
    b = new Vector3(x2, 0.15, z2)
  const side = b
    .clone()
    .sub(a)
    .normalize()
    .cross(new Vector3(0, 1, 0))
  const curve = new CatmullRomCurve3(
    [0, 0.25, 0.5, 0.75, 1].map((t) =>
      a
        .clone()
        .lerp(b, t)
        .addScaledVector(side, Math.sin(Math.PI * t) * bend)
        .add(new Vector3(0, -Math.sin(Math.PI * t) * 1.05, 0)),
    ),
  )
  return { from, to, curve }
}
export const bridges = [
  bridge('dashboard', 'settings', 8, -3, 16, -8, 0.45),
  bridge('dashboard', 'fixes', 8, 4, 16, 13, 0.75),
  bridge('fixes', 'reports', 15, 19, -13, 20, 1.2),
  bridge('dashboard', 'reports', -7, 5, -15, 14, -0.55),
]
export const adjacency = Object.fromEntries(
  order.map((id) => [
    id,
    bridges.filter((b) => b.from === id || b.to === id).map((b) => (b.from === id ? b.to : b.from)),
  ]),
) as Record<Island, Island[]>
export function route(from: Island, to: Island) {
  const q: Island[][] = [[from]]
  while (q.length) {
    const p = q.shift()!,
      last = p[p.length - 1]
    if (last === to)
      return p.slice(1).map((id, i) => {
        const b = bridges.find((b) => [b.from, b.to].includes(p[i]) && [b.from, b.to].includes(id))!
        return { ...b, reverse: b.to !== id, destination: id }
      })
    for (const next of adjacency[last]) if (!p.includes(next)) q.push([...p, next])
  }
  return []
}
