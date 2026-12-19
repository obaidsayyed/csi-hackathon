import type { Combination, Finding, Snapshot, Settings } from './types'
export const verdicts = {
  reachable: 'Reachable',
  no_path_found: 'No path found',
  unknown: 'Unknown',
  library: 'Library error',
}
export const labels = { passed: 'Passed ✓', failed: 'Failed ✕', unverified: 'Unverified ?' }
export const tests = ['test_upload', 'test_parser', 'test_auth', 'test_session']
export const dateLabel = (date: string) =>
  new Date(date.slice(0, 7) + '-01T00:00:00Z')
    .toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })
    .toUpperCase()
export const healthy = (fs: Finding[]) =>
  Math.max(0, 10 - Math.round(fs.reduce((n, f) => n + f.priority, 0) / 30) / 2)
export const counts = (s: Snapshot) =>
  Object.fromEntries(
    Object.keys(verdicts).map((k) => [
      k,
      s.findings.filter((f) => (f.reachability ?? 'library') === k).length,
    ]),
  )
export function missing(s: Settings) {
  return [
    !s.docker && 'Docker unavailable',
    !s.packages && 'Packages missing',
    (!s.tests || !s.command.trim()) && 'Tests missing',
  ]
    .filter(Boolean)
    .join(', ')
}
export const same = (a: number[], b: number[]) => a.length === b.length && a.every((i) => b.includes(i))
export function compare(s: Snapshot): Combination[] {
  const rows: Combination[] = []
  const cs = s.candidates
  for (let mask = 1; mask < 2 ** cs.length; mask++) {
    const list = cs.filter((_, i) => mask & (1 << i))
    const resolved = [...new Set(list.flatMap((c) => c.resolvedFindingIds))].filter((id) =>
      s.findings.some((f) => f.id === id),
    )
    const changes = list.flatMap((c) => c.changes)
    rows.push({
      changes,
      resolvedHighPriority: s.findings.filter((f) => resolved.includes(f.id) && f.priority >= 70).length,
      newFailures: [...new Set(list.flatMap((c) => c.failingTests))],
      resolved,
      ids: list.map((c) => c.id),
      changeCount: changes.length,
      recommended: false,
      verified:
        s.testedSets.some((ids) =>
          same(
            ids,
            list.map((c) => c.id),
          ),
        ) &&
        !missing(s.settings) &&
        list.every((c) => c.status !== 'unverified'),
    })
  }
  const best = rows
    .filter((c) => c.verified && !c.newFailures.length)
    .sort((a, b) => b.resolvedHighPriority - a.resolvedHighPriority || a.changeCount - b.changeCount)[0]
  if (best) best.recommended = true
  return rows
}
export function vex(s: Snapshot) {
  return s.findings
    .filter((f) => f.reachability)
    .map((f) => ({
      vulnerability: f.advisoryId,
      product: s.components.find((c) => c.name === f.package)?.purl,
      status:
        f.reachability === 'reachable'
          ? 'affected'
          : f.reachability === 'unknown'
            ? 'under_investigation'
            : 'not_affected',
      justification: f.rationale,
      impact_statement: f.evidence.join(' '),
      finding: f.id,
    }))
}
