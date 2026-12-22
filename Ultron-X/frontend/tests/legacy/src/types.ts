export type Island = 'dashboard' | 'fixes' | 'reports' | 'settings'
export type Verdict = 'reachable' | 'no_path_found' | 'unknown'
export type Person = 'Staff' | 'Customers' | 'Third party'
export interface Context {
  upload: Person
  origin: Person
}
export interface Project {
  id: string
  name: string
  dependencies: number
  files: number
  healthHearts: number
  scanDate: string
  osvDbDate: string
}
export interface Finding {
  id: number
  advisoryId: string
  package: string
  version: string
  severity: 'Critical' | 'High' | 'Medium' | 'Low'
  priority: number
  rationale: string
  reachability: Verdict | null
  files: { path: string; line: number }[]
  callPath: string[]
  inputSource: string
  assumptions: string[]
  evidence: string[]
}
export interface Component {
  name: string
  version: string
  licence: string
  purl: string
  parent: string
}
export type Status = 'passed' | 'failed' | 'unverified'
export interface FixCandidate {
  id: number
  label: string
  changes: string[]
  status: Status
  failingTests: string[]
  resolvedFindingIds: number[]
}
export interface Combination {
  changes: string[]
  resolvedHighPriority: number
  newFailures: string[]
  changeCount: number
  recommended: boolean
  resolved: number[]
  ids: number[]
  verified: boolean
}
export type ReportKind = 'pdf' | 'json' | 'sarif' | 'sbom' | 'vex'
export interface Settings {
  offline: boolean
  updates: boolean
  db: string
  docker: boolean
  packages: boolean
  tests: boolean
  cpu: number
  memory: number
  timeout: number
  command: string
  ast: boolean
  semgrep: boolean
  networkx: boolean
  depth: number
  rules: string
  ai: boolean
  model: string
  preset: string
}
export interface Scan {
  name: string
  date: string
  db: string
  count: number
}
export interface Snapshot {
  project: Project
  findings: Finding[]
  components: Component[]
  history: Scan[]
  settings: Settings
  context: Context
  candidates: FixCandidate[]
  testedSets: number[][]
  applied: string[]
}
export interface ScanProgress {
  percent: number
  message: string
  early: Finding[]
}
export interface TestEvent {
  message: string
  candidate?: FixCandidate
}
