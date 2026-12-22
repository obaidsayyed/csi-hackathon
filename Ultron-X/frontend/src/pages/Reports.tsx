import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { formats, report } from '../api'
import { checkConflict, openFinding, prepare, problem, state, useUI } from '../store'
import { dateLabel, pretty } from '../logic'
import { Download, Hearts, PageList, Raw } from '../ui/shared'
import { Parents } from '../ui/Evidence'
import { Decision } from './Fixes'
import type { ReportKind } from '../types'

export function Preview({ kind }: { kind: ReportKind }) {
  const { sid, review } = useUI()
  const vid = review?.verification_id || undefined
  const [url, set] = useState(''),
    [text, write] = useState('')
  const q = useQuery({
    queryKey: ['preview', sid, vid, review?.updated_utc, kind],
    queryFn: async () => {
      try {
        return (await report(sid!, kind, vid)).blob
      } catch (e) {
        if (state().review === review) checkConflict(e)
        throw e
      }
    },
    enabled: !!review,
    staleTime: 0,
    gcTime: 0,
  })
  useEffect(() => {
    if (!q.data) return
    const u = URL.createObjectURL(q.data)
    let cancelled = false
    set(u)
    if (kind !== 'pdf')
      void q.data
        .slice(0, 100000)
        .text()
        .then((t) => {
          if (!cancelled) write(t)
        })
    return () => {
      cancelled = true
      URL.revokeObjectURL(u)
    }
  }, [q.data, kind])
  if (q.error) return <p>{problem(q.error)}</p>
  if (!url) return <p>Preparing preview…</p>
  return kind === 'pdf' ? (
    <iframe title="Backend PDF" className="w-full h-[50vh]" src={url} />
  ) : (
    <>
      <pre>{text}</pre>
      {q.data && q.data.size > 100000 && <p>Preview limited to 100 KB. Download the full file below.</p>}
    </>
  )
}
export function Inventory() {
  const s = useUI(),
    scan = s.scan!,
    [search, set] = useState(''),
    [filter, select] = useState('')
  const packages = scan.packages.filter(
    (p) =>
      [p.name, p.version, p.scope, p.status, ...(p.parent_evidence ?? []).map((x) => x.parent)]
        .join(' ')
        .toLowerCase()
        .includes(search.toLowerCase()) &&
      (!filter || p.status === filter || p.relationship === filter),
  )
  const edges = new Map<string, string[]>()
  for (const e of scan.edges) {
    const key = JSON.stringify([e.scope, e.parent, e.parent_version])
    if (!edges.has(key)) edges.set(key, [])
    edges.get(key)!.push(e.dependency + (e.in_inventory ? '' : ' (missing)'))
  }
  return (
    <div className="stack">
      <h2>Inventory · {packages.length} entries</h2>
      <p>
        Roles follow the submitted manifests. A flat pin is a declaration. Possible parents from
        annotations and offline release metadata are listed separately.
      </p>
      <input
        type="search"
        aria-label="Search packages"
        placeholder="Package, version or scope"
        value={search}
        onChange={(e) => set(e.target.value)}
      />
      <select aria-label="Filter packages" value={filter} onChange={(e) => select(e.target.value)}>
        <option value="">All packages</option>
        {[
          'direct',
          'declared',
          'transitive',
          'matched',
          'unresolved',
          'unknown',
          'no_match_in_snapshot',
        ].map((k) => (
          <option value={k} key={k}>
            {pretty(k)}
          </option>
        ))}
      </select>
      <PageList
        key={filter + search}
        items={packages}
        render={(p, i) => {
          const children = edges.get(JSON.stringify([p.scope, p.name, p.version]))
          return (
            <section key={i}>
              <h3>
                {p.name} {p.version || 'unresolved'}
              </h3>
              <p>
                {p.scope} · {p.relationship} · {pretty(p.status)}
              </p>
              {p.dependency_path?.length > 0 && <p>{p.dependency_path.join(' → ')}</p>}
              {children && (
                <ul className="tree">
                  {children.map((n, i) => (
                    <li key={i}>↳ {n}</li>
                  ))}
                </ul>
              )}
              <Parents links={p.parent_evidence} />
              <Raw data={p.evidence} label="Declaration evidence" />
            </section>
          )
        }}
      />
      <Download kind="sbom" />
    </div>
  )
}
interface Statement {
  id: string
  'bom-ref': string
  analysis: { state: string; detail: string }
}
export function Vex() {
  const { sid, review, scan } = useUI()
  const vid = review?.verification_id || undefined
  const [search, set] = useState('')
  const q = useQuery({
    queryKey: ['preview', sid, vid, review?.updated_utc, 'statements'],
    queryFn: async () => {
      try {
        return await (
          await report(sid!, 'vex', vid)
        ).blob
          .text()
          .then((t) => JSON.parse(t) as { vulnerabilities: Statement[] })
      } catch (e) {
        if (state().review === review) checkConflict(e)
        throw e
      }
    },
    enabled: !!review,
    gcTime: 0,
  })
  if (q.error) return <p>{problem(q.error)}</p>
  if (!q.data) return <p>Reading VEX…</p>
  const fs = new Map(scan!.findings.map((f) => [f.finding_id, f]))
  return (
    <div className="stack">
      <h2>Original project · VEX</h2>
      <input
        type="search"
        aria-label="Search VEX"
        value={search}
        onChange={(e) => set(e.target.value)}
      />
      <PageList
        key={search}
        items={q.data.vulnerabilities.filter((v) =>
          (v.id + ' ' + v.analysis.detail + ' ' + fs.get(v['bom-ref'].slice(2))?.package)
            .toLowerCase()
            .includes(search.toLowerCase()),
        )}
        render={(v) => {
          const id = v['bom-ref'].slice(2)
          return (
            <section key={id}>
              <button className="link" onClick={() => openFinding(id)}>
                {fs.get(id)?.package} · {v.id}
              </button>
              <p>{v.analysis.state}</p>
              {v.analysis.detail}
            </section>
          )
        }}
      />
      <Download kind="vex" />
    </div>
  )
}
export default function Reports() {
  const s = useUI(),
    scan = s.scan!,
    [kind, set] = useState<ReportKind>('pdf')
  if (s.drawer === 'vex') return <Vex />
  if (s.drawer === 'preview')
    return (
      <div className="stack">
        <div className="row">
          {Object.keys(formats)
            .filter((k) => k !== 'bundle')
            .map((k) => (
              <button
                key={k}
                className={'button ' + (k === kind ? 'primary' : '')}
                onClick={() => set(k as ReportKind)}
              >
                {k}
              </button>
            ))}
        </div>
        <Preview key={kind + s.review?.updated_utc + s.vid} kind={kind} />
        <Download kind={kind} />
        <Download kind="bundle" />
      </div>
    )
  return (
    <div className="stack">
      <h2>{s.source?.name}</h2>
      <Hearts />
      <p>Advisory snapshot · {dateLabel(scan.catalog.built_utc)}</p>
      <p>
        {scan.summary.version_matches} version matches · {scan.summary.unresolved} unresolved ·{' '}
        {scan.summary.warning_count} warnings
      </p>
      <p>{scan.analysis.coverage_note}</p>
      <Decision />
      {s.verification && (
        <>
          <p>
            {s.verification.summary.tested} candidates tested · {s.verification.summary.rejected}{' '}
            rejected
          </p>
          <button className="button" onClick={() => s.show('comparison')}>
            View test evidence
          </button>
        </>
      )}
      <p>{s.notice}</p>
      <p>{s.review?.findings[0]?.action || 'Check coverage and unresolved dependencies.'}</p>
      {s.exportError && (
        <button className="link" onClick={prepare}>
          {s.exportError} · Retry
        </button>
      )}
      <div className="row">
        {(Object.keys(formats) as ReportKind[]).map((k) => (
          <Download key={k} kind={k} />
        ))}
      </div>
      <Raw data={scan.summary} label="Review counts" />
    </div>
  )
}
