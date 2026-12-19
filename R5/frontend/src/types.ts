export type Island = 'dashboard' | 'fixes' | 'reports' | 'settings'
export type Verdict = 'reachable' | 'no_path_found' | 'unknown'
export type Priority = 'critical' | 'high' | 'review' | 'medium' | 'low'
export type Answers = Record<string, string>
export type ReportKind = 'pdf' | 'json' | 'sbom' | 'sarif' | 'vex' | 'bundle'
export interface Catalog {
  built_utc: string
  latest_record_modified: string
  records: number
  revision: string
}
export interface Health {
  version: string
  workers: number
  catalog: Catalog
  max_upload_mb: number
  catalogued_mappings: number
  mapping_revision: string
  folder_import: boolean
  offline: boolean
}
export interface Sandbox {
  image: string
  available: boolean
  reason?: string
}
export interface Assistant {
  model: string
  model_listed: boolean
  reason?: string
}
export interface Job {
  id: string
  name: string
  created_utc: string
  updated_utc: string
  percent: number
  stage: string
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled'
  error?: string
  duration_ms?: number
  summary?: {
    kind?: string
    matches?: number
    source_scan_id?: string
    decision?: string
    candidate?: string
    version_preview?: Match[]
    version_matches?: number
    planned_runs?: number
    completed_runs?: number
    processed?: number
    packages?: number
  }
}
export interface Match {
  package: string
  scope: string
  version: string
  advisory_id: string
}
export interface Question {
  prompt: string
  choices: string[]
  condition?: string
}
export interface Context {
  finding_id: string
  package: string
  scope: string
  advisory_id: string
  priority: Priority
  questions: Record<string, Question>
  answers: Answers
}
export interface Location {
  file: string
  line: number
  kind: string
  symbol?: string
}
export interface Assessment {
  classification: Verdict
  priority: Priority
  reason: string
  reason_code: string
  mapping: null | { symbols: string[]; condition: string; reference: string }
  input_origin: Location | null
  call_path: Location[]
  answers: Answers
  rationale: { code: string; text: string }[]
  history: { utc: string; previous_priority: Priority; priority: Priority; answers: Answers }[]
}
export interface Finding extends Match {
  finding_id: string
  identifiers: string[]
  sources: string[]
  severity_labels: string[]
  published_fixes: string[]
  assessment: Assessment
  relationship: string
}
export interface Package {
  scope: string
  name: string
  version: string | null
  status: string
  relationship: string
  dependency_path: string[]
  evidence: { path: string; line?: number }[]
}
export interface Summary {
  version_matches: number
  packages: number
  priorities: Record<Priority, number>
  reachability: Record<Verdict, number>
  unresolved: number
  missing_dependency_edges: number
  incomplete_advisory_data: number
  warning_count: number
}
export interface Scan {
  summary: Summary
  catalog: Catalog
  findings: Finding[]
  packages: Package[]
  warnings: string[]
  input: { files_seen: number; omitted_sources: number; cached_manifests: number; python_files: number }
  edges: {
    scope: string
    parent: string
    parent_version: string
    dependency: string
    in_inventory: boolean
  }[]
  analysis: {
    mapped_findings: number
    worker: string
    semgrep: { status: string }
    coverage_note: string
    scopes: Record<string, unknown>
  }
}
export interface Review {
  scan_id: string
  verification_id: string | null
  updated_utc: string
  conclusion: string
  summary: Summary
  total: number
  findings: (Match & { finding_id: string; action: string })[]
}
export interface Delta {
  resolved: string[]
  remaining: string[]
  introduced: string[]
}
export type Changes = Record<string, { from: string | null; to: string | null }>
export interface Run {
  id: string
  status: 'tested' | 'unverified' | 'verified' | 'rejected'
  reasons?: string[]
  duration_ms?: number
  tests?: {
    total: number
    passed: number
    failed: number
    skipped: number
    outcomes: Record<string, string>
  }
  installed?: Record<string, string>
  rescan?: { findings: Record<string, unknown>; unevaluated_packages: unknown }
  existing_failures?: string[]
}
export interface Candidate extends Run {
  changes: { package: string; from: string; to: string; cached: boolean }[]
  type: string
  projection: Delta
  comparison?: Delta & {
    new_failures: string[]
    new_skips: string[]
    missing_tests: string[]
    extra_tests: string[]
    environment_changes: Changes
  }
  selection?: string
}
export interface Plan {
  candidates: Candidate[]
  missing_baseline_wheels: string[]
  no_upgrade_available: string[]
  manual_review: { finding_id: string; action: string; condition: string }[]
  search: { policy: string; omitted_combinations: number; excluded_targets: string[] }
}
export interface Verification extends Plan {
  kind: 'verification'
  source_scan_id: string
  blockers: string[]
  baseline: Run
  context_at_submission: Record<string, Answers>
  original_unchanged: boolean
  tree_before: string
  tree_after: string
  optimizer: string
  summary: { decision: string; tested: number; eligible: number; rejected: number }
  recommendation: null | {
    candidate_id: string
    reason: string
    changes: Changes
    resolved: string[]
    remaining: string[]
  }
}
export interface Explanation {
  text: string
  engine: string
  reason?: string
  model?: string
  finding_id: string | null
  evidence?: unknown
  next_question?: Question
}
export type Input = File | { folder: string }
