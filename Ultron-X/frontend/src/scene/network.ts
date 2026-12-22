import { forceCollide, forceManyBody, forceSimulation } from 'd3-force-3d'
import { matchesUsage } from '../logic'
import { hierarchy, treemap } from 'd3-hierarchy'
import type { Finding, useData } from '../console/data'
import type { Package, Scan } from '../types'
export type Snapshot = ReturnType<typeof useData>
export type SheetKind = 'pdf' | 'sarif' | 'sbom' | 'json' | 'vex'
export const formats: SheetKind[] = ['pdf', 'sarif', 'sbom', 'json', 'vex']
export const docNames = ['Summary PDF', 'SARIF', 'SBOM', 'JSON findings', 'VEX']
export const hues = {
  reachable: '#ff453a',
  no_path_found: '#ff9f0a',
  unknown: '#929ca9',
  library: '#697588',
  passed: '#30d158',
  failed: '#ff453a',
  unverified: '#8e99a6',
}
export type Point = {
  id: string
  matches: Finding[]
  item?: Package
  name: string
  version: string
  x: number
  y: number
  z: number
  r: number
  parents: string[]
  direct: boolean
  f?: Finding
  kind: 'package' | 'root' | 'input' | 'module' | 'extra'
}
// Screen-space anchors in a 1200 x 640 composition, relaxed in three dimensions.
const layout = [
  [846, 228],
  [498, 257],
  [375, 416],
  [709, 487],
  [682, 152],
  [254, 247],
  [578, 92],
  [858, 431],
  [533, 475],
  [279, 353],
  [771, 326],
  [749, 61],
  [987, 352],
  [1023, 158],
  [920, 97],
  [1072, 256],
  [251, 464],
  [331, 521],
  [425, 557],
  [222, 546],
  [390, 580],
  [129, 418],
  [100, 480],
  [776, 573],
  [631, 561],
  [671, 47],
  [811, 130],
  [153, 198],
  [921, 512],
  [473, 530],
  [538, 584],
  [443, 453],
  [185, 326],
  [442, 111],
  [576, 183],
  [700, 414],
  [807, 405],
  [345, 182],
]
const radius = { critical: 43, high: 37, review: 31, medium: 28, low: 22 }
function key(scope: string, name: string, version: string | null) {
  return JSON.stringify([scope, name.toLowerCase().replace(/[-_.]+/g, '-'), version])
}
export function packageId(p: Pick<Package, 'scope' | 'name' | 'version'>) {
  return key(p.scope, p.name, p.version)
}
export function matchesFilter(f: Finding, filter: string) {
  return f.reachability === filter || matchesUsage(f.original, filter)
}
function group(s: Snapshot) {
  const byPackage = new Map<string, Finding[]>()
  for (const f of s.findings) {
    const id = key(f.scope, f.package, f.version)
    const rows = byPackage.get(id) ?? []
    rows.push(f)
    byPackage.set(id, rows)
  }
  return byPackage
}
// The canvas is a window into the full inventory. Each cluster retains all of its findings.
export function network(s: Snapshot, edges: Scan['edges'], focus?: string, filter = '') {
  const byPackage = group(s)
  const points: Point[] = [
    {
      id: 'root',
      name: s.project.name || 'Ultron X',
      version: '',
      x: 613,
      y: 343,
      z: 18,
      r: 47,
      parents: [],
      direct: true,
      kind: 'root',
      matches: [],
    },
  ]
  const parents = new Map<string, Set<string>>()
  const versions = new Map<string, Set<string>>()
  for (const p of s.components) {
    const k = key(p.scope, p.name, null)
    if (!versions.has(k)) versions.set(k, new Set())
    versions.get(k)!.add(packageId(p))
  }
  for (const edge of edges) {
    if (!edge.in_inventory) continue
    const target = key(edge.scope, edge.dependency, null)
    if (versions.get(target)?.size !== 1) continue
    if (!parents.has(target)) parents.set(target, new Set())
    parents.get(target)!.add(key(edge.scope, edge.parent, edge.parent_version))
  }
  const ordered = [...new Map(s.components.map((p) => [packageId(p), p])).entries()].map(
    ([id, item]) => {
      const matches = byPackage.get(id) ?? []
      const chosen = matches.find((f) => f.id === focus)
      const visible = matches.find((f) => matchesFilter(f, filter))
      return {
        id,
        item,
        matches,
        f:
          chosen && matchesFilter(chosen, filter)
            ? chosen
            : (visible ?? chosen ?? matches.find((f) => f.reachability === 'reachable') ?? matches[0]),
        rank: chosen ? 3 : visible ? 2 : matches.length ? 1 : 0,
      }
    },
  )
  // Retain stable anchors unless we need to bring an off-screen package into view.
  if (ordered.length > layout.length) ordered.sort((a, b) => b.rank - a.rank)
  for (const [i, { id, item, matches, f }] of ordered.slice(0, layout.length).entries()) {
    const [x, y] = layout[i]
    const direct = item.relationship === 'direct'
    const links = [...(parents.get(key(item.scope, item.name, null)) ?? [])]
    if (direct) links.push('root')
    points.push({
      id,
      item,
      matches,
      name: item.name,
      version: item.version ?? 'Unresolved',
      x,
      y,
      z: f ? 52 : 62 * Math.sin(i * 3.7),
      r: f ? radius[f.priority] : direct ? 21 : 13,
      parents: links,
      direct,
      kind: 'package',
      f,
    })
  }
  const hit = points.find((p) => p.f?.id === focus && !!focus)
  const f = hit?.f
  if (f?.reachability === 'reachable' && f.callPath.length && f.callPath.length <= 12) {
    const origin = f.original.assessment.input_origin
    const path = origin ? [origin.file + ':' + origin.line, ...f.callPath] : f.callPath
    path.forEach((label, i) =>
      points.push({
        id: 'step:' + i,
        matches: hit?.matches ?? [f],
        item: hit?.item,
        name: label,
        version: '',
        x: 122 + i * Math.min(107, 740 / Math.max(1, path.length - 1)),
        y: 315 + 24 * Math.sin(i * 0.7),
        z: 65,
        r: origin && i === 0 ? 22 : 14,
        parents: [],
        direct: false,
        kind: origin && i === 0 ? 'input' : 'module',
        f,
      }),
    )
  }
  if (points.length > 1)
    forceSimulation(points, 3)
      .stop()
      .force(
        'avoid',
        forceCollide<Point>((n) => n.r + 6),
      )
      .force('spread', forceManyBody().strength(-2))
      .tick(12)
  return points
}
export function links(nodes: Point[]) {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  return nodes.flatMap((n) =>
    n.parents.flatMap((id) => {
      const parent = byId.get(id)
      return parent && parent !== n ? [{ child: n, parent }] : []
    }),
  )
}
export function inventory(s: Snapshot) {
  const matches = group(s)
  if (!s.components.length) return []
  const root = hierarchy<{ name: string; value: number; children?: { name: string; value: number }[] }>({
    name: 'root',
    value: 0,
    children: s.components
      .slice(0, 80)
      .map((p) => ({ name: p.name, value: 1 + 4 * (matches.get(packageId(p))?.length ?? 0) })),
  })
    .sum((d) => d.value)
    .sort((a, b) => (b.value ?? 0) - (a.value ?? 0))
  return treemap<typeof root.data>().size([220, 118]).padding(2)(root).leaves()
}
export function bars(s: Snapshot) {
  return (['reachable', 'no_path_found', 'unknown'] as const).map((k) => ({
    color: hues[k],
    height:
      (100 * s.findings.filter((f) => f.reachability === k).length) / Math.max(1, s.findings.length),
  }))
}
