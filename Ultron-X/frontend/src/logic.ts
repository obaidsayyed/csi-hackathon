import type { Finding, Job, Scan, Summary, Verification } from './types'
export const verdicts = { reachable: 'Reachable', no_path_found: 'No path found', unknown: 'Unknown' }
export const dateLabel = (d: string) => d.slice(0, 10)
export const pretty = (s: string) => s.replaceAll('_', ' ')
export function hearts(summary?: Summary) {
  if (!summary?.priorities || !summary.packages || summary.unresolved === summary.packages) return null
  const { critical, high, medium, low, review } = summary.priorities
  if (review && !(critical + high + medium + low)) return null
  return Math.max(0, 10 - critical * 2 - high - medium / 2 - low / 4)
}
export function projected(scan: Scan, verification?: Verification) {
  const rec = verification?.recommendation
  if (!rec || !verification?.original_unchanged || verification.summary.decision !== 'verified')
    return null
  const ids = scan.findings.map((f) => f.package + '/' + f.advisory_id)
  const compared = new Set([...rec.resolved, ...rec.remaining])
  if (
    compared.size !== ids.length ||
    new Set(ids).size !== ids.length ||
    ids.some((id) => !compared.has(id))
  )
    return null
  const priorities = { ...scan.summary.priorities }
  const gone = new Set(rec.resolved)
  scan.findings.forEach((f, i) => {
    if (gone.has(ids[i])) priorities[f.assessment.priority]--
  })
  return hearts({ ...scan.summary, priorities })
}
export const terminal = (job: Job) => ['completed', 'failed', 'cancelled'].includes(job.status)
export const urgent = (f: Finding) => ['critical', 'high'].includes(f.assessment.priority)
export const usageLabels: Record<string, string> = {
  package_used: 'Package called',
  imported_only: 'Import only',
  no_usage_observed: 'No direct import seen',
  unknown: 'Usage unresolved',
}
export function matchesUsage(f: Finding, category: string) {
  const a = f.assessment
  if (a.classification === 'unknown' && category === 'gap:' + (a.review_detail?.code ?? a.reason_code))
    return true
  return !!a.usage && category === 'usage:' + a.usage.level
}
export function evidenceTerms(f: Finding) {
  const { usage, knowledge, review_detail: detail } = f.assessment
  return [
    knowledge?.area,
    knowledge?.condition,
    detail?.expected,
    detail?.observation,
    detail?.code,
    detail?.gap,
    ...(detail?.parents ?? []).map((link) => link.parent),
    ...(detail?.related_calls ?? []).map((c) => c.symbol + ' ' + c.file),
    ...(usage?.calls ?? []).flatMap((c) => Object.keys(c.options ?? {})),
    ...(knowledge?.cwes ?? []),
    ...(usage?.calls ?? []).map((c) => c.symbol + ' ' + c.file),
  ].join(' ')
}
export function filterFindings(fs: Finding[], category: string, query: string) {
  const term = query.trim().toLowerCase()
  return fs.filter(
    (f) =>
      (!category ||
        matchesUsage(f, category) ||
        (category === 'kev'
          ? f.threat?.kev === 'listed'
          : category === 'epss'
            ? f.threat?.epss != null
            : category === 'urgent'
              ? urgent(f)
              : category === f.assessment.classification || category === f.assessment.priority)) &&
      [f.package, f.version, f.scope, f.advisory_id, ...f.identifiers, evidenceTerms(f)]
        .join(' ')
        .toLowerCase()
        .includes(term),
  )
}
export const stepNames: Record<string, string> = {
  queued: 'In the queue',
  reading: 'Reading project files',
  inventory: 'Building inventory',
  matching: 'Checking advisory matches',
  source_analysis: 'Following Python calls',
  source_reuse: 'Reusing unchanged evidence',
  contextual_risk: 'Assessing context',
  saving: 'Saving evidence',
  checking_revision: 'Checking the original revision',
  planning: 'Preparing upgrade plans',
  checking_sandbox: 'Checking Docker',
  baseline: 'Checking the baseline',
  testing_candidate: 'Checking candidate',
  checking_original: 'Checking original files',
  selecting: 'Comparing results',
}
