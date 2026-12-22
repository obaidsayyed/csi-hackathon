import seed from './sample.json'
import type {
  Context,
  Finding,
  FixCandidate,
  ScanProgress,
  Settings,
  Snapshot,
  TestEvent,
} from '../types'
import { compare, healthy, missing, same, tests } from '../logic'
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
const key = 'r5-demo-v2'
const purl = (name: string, version: string) => 'pkg:pypi/' + name + '@' + version
export function sample(): Snapshot {
  const components = seed.packages.map(([name, version, licence, parent = '']) => ({
    name,
    version,
    licence,
    parent,
    purl: purl(name, version),
  }))
  const findings = seed.findings.map((row) => {
    const [
      id,
      advisoryId,
      pkg,
      severity,
      priority,
      reachability,
      rationale,
      path,
      line,
      callPath,
      inputSource,
      evidence,
    ] = row as [
      number,
      string,
      string,
      Finding['severity'],
      number,
      Finding['reachability'],
      string,
      string,
      number,
      string[],
      string,
      string[],
    ]
    return {
      id,
      advisoryId,
      package: pkg,
      version: components.find((c) => c.name === pkg)!.version,
      severity,
      priority,
      reachability,
      rationale,
      files: [{ path, line }, ...(id === 2 ? [{ path: 'core/documents.py', line: 41 }] : [])],
      callPath,
      inputSource,
      evidence,
      assumptions: [],
    }
  })
  const project = { ...seed.project, healthHearts: healthy(findings), dependencies: components.length }
  return reprioritize(
    {
      project,
      components,
      findings,
      context: seed.context as Context,
      settings: seed.settings,
      history: [
        { name: project.name, date: project.scanDate, db: project.osvDbDate, count: findings.length },
      ],
      candidates: seed.candidates as FixCandidate[],
      testedSets: [[1], [2], [3], [1, 2], [1, 3], [2, 3], [1, 2, 3]],
      applied: [],
    },
    seed.context as Context,
  )
}
export function reprioritize(s: Snapshot, context: Context): Snapshot {
  const { upload, origin } = context
  const priority = upload === 'Staff' ? (origin === 'Staff' ? 24 : 78) : origin === 'Staff' ? 68 : 95
  const findings = s.findings.map((f) =>
    f.id !== 2
      ? f
      : {
          ...f,
          priority,
          assumptions: ['Can upload: ' + upload, 'File creator: ' + origin],
          rationale:
            'Uploaded documents reach the YAML loader. ' +
            (priority === 24
              ? 'Both authorship and access are staff-only.'
              : priority === 78
                ? 'Staff may still process externally created files.'
                : priority === 68
                  ? 'External upload access remains possible.'
                  : 'External users can supply and upload files.'),
        },
  )
  return { ...s, context, findings, project: { ...s.project, healthHearts: healthy(findings) } }
}
function load(): Snapshot {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') ?? sample()
  } catch {
    return sample()
  }
}
let current = load()
function commit(s: Snapshot) {
  current = s
  try {
    localStorage.setItem(key, JSON.stringify(s))
  } catch {
    /* In private storage mode, keep the in-memory session. */
  }
  return s
}
export async function getProject() {
  await wait(160)
  return current
}
export async function getFindings() {
  return current.findings
}
export async function getSettings() {
  return current.settings
}
export async function updateContext(context: Context) {
  return commit(reprioritize(current, context))
}
export async function saveSettings(settings: Settings) {
  const old = current.settings
  const dirty =
    !!missing(settings) ||
    ['command', 'cpu', 'memory', 'timeout'].some(
      (k) => old[k as keyof Settings] !== settings[k as keyof Settings],
    )
  return commit({
    ...current,
    settings,
    testedSets: dirty ? [] : current.testedSets,
    candidates: dirty
      ? current.candidates.map((c) => ({ ...c, status: 'unverified', failingTests: [] }))
      : current.candidates,
  })
}
export async function resetProject() {
  return commit(sample())
}
export async function importAdvisories(file: File) {
  if (file.size > 10_000_000) throw Error('Choose a demo JSON under 10 MB')
  const data = JSON.parse(await file.text())
  const db = String(data.date ?? data.modified ?? data[0]?.modified).slice(0, 7)
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(db))
    throw Error('Expected a JSON date or modified field (YYYY-MM)')
  return saveSettings({ ...current.settings, db })
}
export async function startScan(
  files: File[],
  emit: (p: ScanProgress) => void,
  preview = false,
  folderName?: string,
) {
  const next = sample(),
    first = files[0]
  const name =
    folderName ??
    (first ? first.webkitRelativePath.split('/')[0] || first.name.replace(/\.zip$/i, '') : 'python_app')
  const db = current.settings.db,
    date = new Date().toISOString()
  next.project = {
    ...next.project,
    name,
    files: first && !first.name.endsWith('.zip') ? files.length : next.project.files,
    scanDate: date,
    osvDbDate: db,
  }
  const steps = [
    'Indexing project',
    'Reading lock file',
    'Matching advisories',
    'Building call graph',
    'Checking inputs',
    'Scan complete',
  ]
  for (const [i, message] of steps.entries()) {
    await wait(i === 0 ? 80 : 420)
    emit({ percent: 5 + i * 19, message, early: next.findings.slice(0, i) })
  }
  if (preview) return next
  const settings = current.settings
  const dirty =
    !!missing(settings) ||
    settings.command !== seed.settings.command ||
    settings.cpu !== seed.settings.cpu ||
    settings.memory !== seed.settings.memory ||
    settings.timeout !== seed.settings.timeout
  if (dirty) {
    next.candidates = next.candidates.map((c) => ({ ...c, status: 'unverified', failingTests: [] }))
    next.testedSets = []
  }
  return commit({
    ...next,
    settings,
    history: [{ name, db, date, count: next.findings.length }, ...current.history].slice(0, 12),
  })
}
export async function runSandbox(ids: number[], emit: (p: TestEvent) => void, preview = false) {
  const s = preview ? sample() : current
  const log = (message: string) => emit({ message })
  log('Creating disposable copy · network disabled')
  await wait(350)
  const problem = missing(s.settings)
  if (problem) log(problem)
  else {
    log('Baseline $ ' + s.settings.command)
    await wait(480)
    log(tests.length + ' passed')
  }
  const candidates = [...s.candidates]
  for (const c of candidates.filter((c) => ids.includes(c.id))) {
    log('Testing ' + c.changes.join(', '))
    await wait(720)
    const candidate = problem
      ? { ...c, status: 'unverified' as const, failingTests: [] }
      : (seed.candidates.find((x) => x.id === c.id) as FixCandidate)
    candidates[candidates.indexOf(c)] = candidate
    emit({
      message:
        candidate.label +
        ' ' +
        candidate.status +
        (candidate.failingTests.length ? ' · test_auth expected 200, got 401' : ''),
      candidate,
    })
  }
  if (ids.length > 1 && !problem) {
    log('Rescanning combined environment')
    await wait(450)
    log(ids.includes(3) ? 'Combined · test_auth failed' : 'Combined · all tests passed')
  }
  log('Removed disposable copy')
  const testedSets = problem ? [] : s.testedSets.slice()
  if (!problem)
    for (const group of [...ids.map((i) => [i]), ids]) {
      if (!testedSets.some((existing) => same(existing, group))) testedSets.push([...group])
    }
  return preview ? s : commit({ ...current, candidates, testedSets })
}
export async function applyFix(ids: number[]) {
  const combo = compare(current).find((c) => same(c.ids, ids))
  if (!combo?.verified || combo.newFailures.length)
    throw Error('A verified passing selection is required')
  const findings = current.findings.filter((f) => !combo.resolved.includes(f.id))
  const components = current.components.map((c) => {
    const version = combo.changes.find((v) => v.startsWith(c.name + '=='))?.split('==')[1]
    return version ? { ...c, version, purl: purl(c.name, version) } : c
  })
  return commit({
    ...current,
    findings,
    components,
    project: { ...current.project, healthHearts: healthy(findings) },
    applied: [...current.applied, ...combo.changes],
    testedSets: [],
    candidates: current.candidates
      .filter((c) => !ids.includes(c.id))
      .map((c) => ({ ...c, status: 'unverified', failingTests: [] })),
  })
}
