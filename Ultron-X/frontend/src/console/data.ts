import { useMemo } from 'react'
import { useUI } from '../store'
import type { Finding as Source } from '../types'

export const priorityOrder = ['low', 'medium', 'review', 'high', 'critical']
function row(f: Source) {
  const a = f.assessment
  const calls = a.call_path
  return {
    original: f,
    id: f.finding_id,
    scope: f.scope,
    advisoryId: f.advisory_id,
    package: f.package,
    version: f.version,
    severity: f.severity_labels.join(', ') || 'Unrated',
    reachability: a.classification,
    priority: a.priority,
    rationale: a.reason,
    evidence: a.rationale.map((reason) => reason.text),
    assumptions: Object.entries(a.answers).map(([k, v]) => k.replaceAll('_', ' ') + ' · ' + v),
    files: calls.map((c) => ({ path: c.file, line: c.line })),
    callPath: calls.map((c) => c.symbol || c.file + ':' + c.line),
    inputSource: a.input_origin ? a.input_origin.file + ':' + a.input_origin.line : 'Input unresolved',
  }
}
export type Finding = ReturnType<typeof row>
export function useData() {
  const { scan, source } = useUI()
  return useMemo(
    () => ({
      project: {
        name: source?.name || '',
        scanDate: source?.created_utc || '',
        osvDbDate: scan?.catalog.built_utc || '',
        files: scan?.input.files_seen || 0,
      },
      findings: scan?.findings.map(row) || [],
      components: scan?.packages || [],
    }),
    [scan, source],
  )
}
