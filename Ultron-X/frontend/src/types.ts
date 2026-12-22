export type Island = 'dashboard' | 'fixes' | 'reports' | 'settings'
export type Verdict = 'reachable' | 'no_path_found' | 'unknown'
export type Priority = 'critical' | 'high' | 'review' | 'medium' | 'low'
export type Answers = Record<string, string>
export type ReportKind = 'pdf' | 'json' | 'sbom' | 'sarif' | 'vex' | 'bundle'
export type Strategy = 'balanced' | 'minimum' | 'coverage'
export type Status = 'passed' | 'failed' | 'unverified'
export interface Threat {
  kev: 'listed' | 'not_listed' | 'unknown'
  listed: string[]
  epss_cve: string | null
  epss: number | null
  percentile: number | null
  kev_date: string | null
  epss_date: string | null
  current_at_scan: boolean
  cve_count: number
  scored_aliases: number
}
export interface Catalog {
  feeds?: { type: string; published?: string; records?: number }[]
  built_utc: string
  latest_record_modified: string
  records: number
  revision: string
}
interface KnowledgeStatus {
  status: string
  packages?: number
  conditions?: number
  direct_rules?: number
}
export interface Health {
  sandbox_limits?: { cpu: number; memory: number; timeout: number }
  knowledge?: KnowledgeStatus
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
export interface ParentEvidence {
  kind: 'submitted' | 'annotation' | 'release_metadata'
  parent: string
  parent_version: string | null
  source: string
  line?: number
}
export interface Coverage {
  python_files: number
  parsed: number
  excluded_tests_or_setup: number
  omitted: number
  not_processed: number
  unassigned: number
  incomplete: number
  scopes: number
  entries: number
  call_edges: number
  findings: number
  mapped: number
  rule_kinds: Record<string, number>
  unknown_reasons: Record<string, number>
  limitation_sites: Record<string, number>
  dependency: {
    parent_links: Record<string, number>
    truncated_packages: number
    ambiguous_names: number
    roles: Record<string, number>
    missing_children: number
    package_rows: number
  }
  packages: {
    name: string
    scope: string
    version: string
    findings: number
    mapped?: number
    reachable?: number
    no_path_found?: number
    unknown?: number
  }[]
}
interface Observation {
  options?: Record<string, string | boolean>
  symbol: string
  file: string
  line: number
}
export interface Assessment {
  review_detail?: {
    code: string
    gap: string
    expected: string
    observation: string
    next_step: string
    rule_kind: string
    parents?: ParentEvidence[]
    scope_limits?: { code: string; file: string | null; line?: number | null }[]
    related_calls: (Observation & { parent: string; kind: string })[]
  }
  receiver_evidence?: Observation & { format: string }
  usage?: {
    level: string
    detail: string
    calls: Observation[]
    imports: Observation[]
    settings?: Observation[]
  }
  knowledge?: {
    area?: string
    condition?: string
    cwes?: string[]
    facts?: { source: string; published?: string | null; modified?: string | null }[]
  }
  classification: Verdict
  priority: Priority
  reason: string
  reason_code: string
  mapping: null | {
    positive_only?: boolean
    format?: string
    symbols: string[]
    condition: string
    reference: string
  }
  input_origin: Location | null
  call_path: Location[]
  answers: Answers
  rationale: { code: string; text: string }[]
  history: { utc: string; previous_priority: Priority; priority: Priority; answers: Answers }[]
}
export interface Finding extends Match {
  threat?: Threat
  context?: Record<
    string,
    {
      kev?: { action?: string; ransomware?: string; date_added?: string }
      epss?: number
      percentile?: number
    }
  >
  finding_id: string
  identifiers: string[]
  sources: string[]
  severity_labels: string[]
  published_fixes: string[]
  assessment: Assessment
  relationship: string
}
export interface Package {
  parent_evidence?: ParentEvidence[]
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
    coverage?: Coverage
    knowledge?: KnowledgeStatus
    usage_counts?: Record<string, number>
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
  strategy?: Strategy
  ranking_policy?: string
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
