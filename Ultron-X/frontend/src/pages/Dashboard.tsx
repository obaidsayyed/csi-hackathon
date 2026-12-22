import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { active, clearSelection, openFinding, openList, patch, problem, restore, useUI } from '../store'
import { api, scanPath, link } from '../api'
import { dateLabel, filterFindings, pretty, terminal, verdicts } from '../logic'
import { Badge, Hearts, PageList, Raw, rule } from '../ui/shared'
import { Choices } from '../ui/Guide'
import type { Finding, Job, Review, Verification } from '../types'

export function History() {
  const s = useUI(),
    [offset, page] = useState(0),
    [historical, set] = useState<Verification>()
  const h = useQuery({
    queryKey: ['history', offset],
    queryFn: () => api<Job[]>('/scans?limit=25&offset=' + offset),
    staleTime: 0,
  })
  async function remove(j: Job) {
    if (!window.confirm('Delete only ' + j.name + ' (' + j.id + ') from local history?')) return
    try {
      await api(scanPath(j.id), undefined, 'DELETE')
      if (j.id === s.sid || j.id === s.vid) clearSelection()
      set(undefined)
      void h.refetch()
    } catch (e) {
      s.notify(problem(e))
    }
  }
  return (
    <div className="stack">
      <div className="row">
        <button className="button" onClick={() => page(offset - 25)} disabled={!offset}>
          Previous
        </button>
        Page {offset / 25 + 1}
        <button className="button" onClick={() => page(offset + 25)} disabled={h.data?.length !== 25}>
          Next
        </button>
        <button className="button" onClick={() => h.refetch()}>
          Refresh
        </button>
      </div>
      {historical && (
        <section>
          <h3>Historical comparison · {historical.summary.decision}</h3>
          <p>Recorded context may differ from the current review.</p>
          <Raw data={historical} />
        </section>
      )}
      {h.error && <p>{problem(h.error)}</p>}
      {h.isPending && 'Reading history…'}
      {h.data?.length === 0 && 'No saved jobs on this page.'}
      {h.data?.map((j) => (
        <section key={j.id}>
          <h3>{j.name}</h3>
          <p>
            {new Date(j.created_utc).toLocaleString()} · {j.status} · {j.duration_ms ?? '…'} ms
          </p>
          <code>{j.id}</code>
          <p>
            {j.error ||
              j.summary?.decision ||
              (j.summary?.version_matches != null
                ? j.summary.version_matches + ' matches'
                : pretty(j.stage))}
          </p>
          <div className="row">
            {j.status === 'completed' && (
              <button
                className="button"
                disabled={active(s)}
                onClick={() =>
                  restore(
                    j.summary?.source_scan_id || j.id,
                    j.summary?.source_scan_id ? j.id : undefined,
                  )
                }
              >
                Open review
              </button>
            )}
            {j.summary?.source_scan_id && (
              <button
                className="link"
                onClick={async () => {
                  try {
                    set(await api<Verification>(scanPath(j.id) + '/result'))
                    document.querySelector('dialog')?.scrollTo(0, 0)
                  } catch (e) {
                    s.notify(problem(e))
                  }
                }}
              >
                Historical evidence
              </button>
            )}
            {terminal(j) ? (
              <button className="link" disabled={active(s)} onClick={() => remove(j)}>
                Delete
              </button>
            ) : (
              <button
                className="link"
                onClick={async () => {
                  try {
                    await api(scanPath(j.id) + '/cancel', {})
                    void h.refetch()
                  } catch (e) {
                    s.notify(problem(e))
                  }
                }}
              >
                Cancel job
              </button>
            )}
          </div>
        </section>
      ))}
    </div>
  )
}
import { Intel } from '../ui/Intel'
import {
  EvidenceBreakdown,
  EvidenceDetails,
  UsageLabel,
  CoverageReport,
  ReasonOptions,
} from '../ui/Evidence'
import { usageLabels } from '../logic'
function Detail({ f }: { f: Finding }) {
  const s = useUI(),
    a = f.assessment,
    q = s.questions.find((q) => q.finding_id === f.finding_id)
  const pkg = s.scan?.packages.find(
    (p) => p.name === f.package && p.version === f.version && p.scope === f.scope,
  )
  return (
    <div className="stack">
      <h2>
        {f.package} {f.version} · {f.advisory_id}
      </h2>
      <p>
        {f.scope} · {f.relationship} · {f.identifiers.join(' / ')}
      </p>
      <section className="evidence">
        <Badge f={f} />
        <p>Advisory severity · {f.severity_labels.join(', ') || 'Unrated'}</p>
        <EvidenceDetails f={f} />
        <Intel f={f} />
        <h3>Review priority · {a.priority}</h3>
        <p>{a.reason}</p>
        {a.rationale.map((r) => (
          <p key={r.code}>{r.text}</p>
        ))}
        <b>Reachability alone cannot confirm exploitability.</b>
      </section>
      {q && (
        <section className="assumptions">
          <h3>Deployment context</h3>
          <Choices q={q} />
          {s.feedback && s.focus === f.finding_id && <p>{s.feedback}</p>}
          <Raw data={a.history} label="Priority history" />
        </section>
      )}
      <button className="button primary" onClick={() => s.show('chat')}>
        Ask Ultron X about this finding
      </button>
      <section>
        <h3>Supporting evidence</h3>
        {pkg?.evidence.map((e, i) => (
          <p key={i}>
            <code>
              {e.path}
              {e.line ? ':' + e.line : ''}
            </code>
          </p>
        ))}
        {a.mapping && !a.mapping.positive_only && <p>{a.mapping.condition}</p>}
        <h3>Call path</h3>
        {a.call_path.length ? (
          a.call_path.map((c, i) => (
            <p key={i}>
              {i + 1}. {c.symbol} ·{' '}
              <code>
                {c.file}:{c.line}
              </code>
            </p>
          ))
        ) : (
          <p>{a.reason}</p>
        )}
        <h3>Possible input</h3>
        <p>
          {a.input_origin
            ? a.input_origin.kind + ' · ' + a.input_origin.file + ':' + a.input_origin.line
            : 'No origin recorded. Ownership is uncertain.'}
        </p>
        <p>
          Published boundaries · {f.published_fixes.join(', ') || 'None recorded'} · Compatibility
          requires testing.
        </p>
        {f.sources
          .filter((x) => x.startsWith('https://'))
          .map((u) => (
            <p key={u}>
              <a href={u} target="_blank" rel="noreferrer">
                External advisory ↗ {u}
              </a>
            </p>
          ))}
        <Raw data={f} label="Full finding record" />
      </section>
      <button className="button" onClick={() => openList(s.category)}>
        Back to findings
      </button>
    </div>
  )
}
function Findings() {
  const s = useUI(),
    scan = s.scan!,
    [text, search] = useState(''),
    [offset, page] = useState(0)
  const filtered = !!(s.category || text)
  const q = useQuery({
    queryKey: ['review', s.sid, s.vid, s.review?.updated_utc, offset],
    queryFn: () =>
      api<Review>(
        scanPath(s.sid!) +
          '/review' +
          link(s.review?.verification_id || undefined) +
          (s.review?.verification_id ? '&' : '?') +
          'limit=30&offset=' +
          offset,
      ),
    enabled: !!s.review && !filtered && offset > 0,
  })
  const review = offset ? q.data : s.review
  const lookup = new Map(scan.findings.map((f) => [f.finding_id, f]))
  const rows = filtered
    ? filterFindings(scan.findings, s.category, text)
    : review?.findings.map((f) => lookup.get(f.finding_id)!).filter(Boolean) || []
  function render(f: Finding) {
    return (
      <section key={f.finding_id}>
        <button className="link" onClick={() => openFinding(f.finding_id)}>
          {f.package} {f.version} · {f.advisory_id}
        </button>
        <p>
          {f.scope} · Severity {f.severity_labels.join(', ') || 'unrated'}
        </p>
        <Badge f={f} /> · Priority <b>{f.assessment.priority}</b>
        <UsageLabel f={f} />
        <p>{f.assessment.reason}</p>
      </section>
    )
  }
  return (
    <div className="stack">
      <h2>
        {s.source?.name} · {scan.summary.version_matches} matches
      </h2>
      <Hearts />
      <EvidenceBreakdown
        scan={scan}
        filter={s.category}
        onSelect={(category) => {
          patch({ category })
          page(0)
        }}
      />
      <button className="link" onClick={() => s.show('coverage')}>
        Coverage and warnings ({scan.summary.warning_count})
      </button>
      <input
        type="search"
        aria-label="Search findings"
        value={text}
        onChange={(e) => {
          search(e.target.value)
          page(0)
        }}
        placeholder="Package, advisory, scope or version"
      />
      <select
        aria-label="Filter findings"
        value={s.category}
        onChange={(e) => {
          patch({ category: e.target.value })
          page(0)
        }}
      >
        <option value="">All priorities and paths</option>
        <ReasonOptions codes={Object.keys(scan.analysis?.coverage?.unknown_reasons ?? {})} />
        {scan.analysis?.usage_counts && (
          <optgroup label="Unknown findings">
            {Object.entries(usageLabels).map(([k, v]) => (
              <option key={k} value={'usage:' + k}>
                {v}
              </option>
            ))}
          </optgroup>
        )}
        {Object.entries({
          ...verdicts,
          kev: 'KEV listed',
          epss: 'EPSS available',
          urgent: 'Urgent',
          review: 'Manual review',
          critical: 'Critical',
          high: 'High',
          medium: 'Medium',
          low: 'Low',
        }).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
      {scan.summary.version_matches === 0 ? (
        <p>
          No matches in this snapshot within coverage. {scan.summary.unresolved} unresolved versions.
        </p>
      ) : filtered ? (
        <>
          <p>{rows.length} matches · inventory order</p>
          <PageList key={s.category + text} items={rows} render={render} />
        </>
      ) : (
        <>
          <div className="row">
            <button className="button" onClick={() => page(offset - 30)} disabled={!offset}>
              Previous
            </button>
            Page {offset / 30 + 1} · priority order
            <button
              className="button"
              onClick={() => page(offset + 30)}
              disabled={offset + 30 >= scan.summary.version_matches}
            >
              Next
            </button>
          </div>
          {q.error ? (
            <p>{problem(q.error)}</p>
          ) : review && review.updated_utc !== s.review?.updated_utc ? (
            <button className="button" onClick={() => restore(s.sid!)}>
              Refresh changed review
            </button>
          ) : review ? (
            rows.map(render)
          ) : (
            'Loading review…'
          )}
        </>
      )}
    </div>
  )
}
export default function Dashboard() {
  const s = useUI(),
    scan = s.scan!
  if (s.drawer === 'detail') {
    const f = scan.findings.find((f) => f.finding_id === s.focus)
    if (f) return <Detail f={f} />
  }
  if (s.drawer === 'coverage')
    return (
      <div className="stack">
        <Hearts />
        <p>{rule}</p>
        <h2>Source coverage</h2>
        <EvidenceBreakdown scan={scan} />
        <CoverageReport scan={scan} />
        <p>
          OSV {dateLabel(scan.catalog.built_utc)} · {scan.catalog.records} records
        </p>
        <p>
          {scan.input.files_seen} entries · {scan.input.python_files} Python files ·{' '}
          {scan.input.omitted_sources} omitted · {scan.analysis.mapped_findings} mapped findings
        </p>
        <p>
          {scan.summary.unresolved} unresolved versions · {scan.summary.missing_dependency_edges} missing
          edges · {scan.summary.incomplete_advisory_data} packages with incomplete advisory data
        </p>
        <p>{scan.analysis.coverage_note}</p>
        {scan.warnings.map((w, i) => (
          <p className="flag" key={i}>
            {w}
          </p>
        ))}
        <Raw data={scan.analysis} label="Scope limitations" />
        <Raw data={scan.input} label="Input and reuse" />
      </div>
    )
  if (s.drawer === 'context')
    return (
      <div className="stack">
        <Hearts />
        <p>
          Answers apply only to this finding. Select unknown to reset a choice. Editing context detaches
          previous comparisons.
        </p>
        {s.notice && <p>{s.notice}</p>}
        {!s.questions.length ? (
          <p>No eligible context questions for this scan.</p>
        ) : (
          <PageList
            items={s.questions}
            limit={5}
            render={(q) => (
              <section key={q.finding_id} className="assumptions">
                <button className="link" onClick={() => openFinding(q.finding_id)}>
                  {q.package} · {q.advisory_id} · {q.scope}
                </button>
                <h3>Priority · {q.priority}</h3>
                <Choices q={q} />
                {s.focus === q.finding_id && <p>{s.feedback}</p>}
              </section>
            )}
          />
        )}
      </div>
    )
  return <Findings />
}
