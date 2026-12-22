import type { Finding, ParentEvidence, Scan } from '../types'
import { pretty, usageLabels } from '../logic'
import './evidence.css'

export function EvidenceBreakdown({
  scan,
  filter,
  onSelect,
}: {
  scan: Scan
  filter?: string
  onSelect?: (category: string) => void
}) {
  const counts = scan.analysis?.usage_counts
  const gaps = scan.analysis?.coverage?.unknown_reasons
  if (!counts || !scan.summary.reachability.unknown) return null
  return (
    <div className="usage-breakdown">
      <strong>
        Evidence for {scan.summary.reachability.unknown} unknown{' '}
        {scan.summary.reachability.unknown === 1 ? 'finding' : 'findings'}
      </strong>
      <div className="usage-groups">
        {Object.entries(usageLabels).map(([key, label]) => {
          const count = counts[key]
          if (!count) return null
          const value = 'usage:' + key
          const title = (
            <>
              <b>{count}</b> {label}
            </>
          )
          return onSelect ? (
            <button
              type="button"
              key={key}
              aria-pressed={filter === value}
              onClick={() => onSelect(filter === value ? '' : value)}
            >
              {title}
            </button>
          ) : (
            <span key={key}>{title}</span>
          )
        })}
      </div>
      <small>
        Several findings can share one package call. Reaching the affected function remains unconfirmed.
      </small>
      {gaps && Object.keys(gaps).length > 0 && (
        <details className="ux-gaps">
          <summary>Why are these findings unknown?</summary>
          <div className="usage-groups">
            {Object.entries(gaps).map(([code, count]) => {
              const value = 'gap:' + code
              const label = count + ' · ' + gapLabel(code)
              return onSelect ? (
                <button
                  key={code}
                  type="button"
                  aria-pressed={filter === value}
                  onClick={() => onSelect(filter === value ? '' : value)}
                >
                  {label}
                </button>
              ) : (
                <span key={code}>{label}</span>
              )
            })}
          </div>
          <small>Each unknown has one primary reason. Package calls may support several reviews.</small>
        </details>
      )}
    </div>
  )
}

export function UsageLabel({ f }: { f: Finding }) {
  const { classification, usage } = f.assessment
  if (classification !== 'unknown' || !usage) return null
  return <small className="usage-label">{usageLabels[usage.level]}</small>
}

export function EvidenceDetails({ f }: { f: Finding }) {
  const { usage, knowledge, mapping, review_detail: detail, receiver_evidence: receiver } = f.assessment
  if (!usage) return null
  const points = [...usage.calls, ...usage.imports]
  return (
    <div className="intel source-observations">
      <h3>{knowledge?.area || 'Source evidence'}</h3>
      {detail && f.assessment.classification === 'unknown' && (
        <div className="ux-review">
          <strong>{gapLabel(detail.code)}</strong>
          <p>{detail.gap}</p>
          {detail.observation && <p>{detail.observation}</p>}
          <p>
            <b>Next step</b> · {detail.next_step}
          </p>
        </div>
      )}
      <p>{usage.detail}</p>
      {receiver && (
        <p>
          Opened as <b>{receiver.format}</b> ·{' '}
          <code>
            {receiver.file}:{receiver.line}
          </code>
        </p>
      )}
      {!!detail?.scope_limits?.length && (
        <details>
          <summary>Scope limitations</summary>
          {detail.scope_limits.map((limit, i) => (
            <p key={i}>
              {pretty(limit.code)} · {limit.file || 'Scope'}
              {limit.line ? ':' + limit.line : ''}
            </p>
          ))}
        </details>
      )}
      <Parents links={detail?.parents} />
      {!!detail?.related_calls?.length && (
        <details>
          <summary>Observed parent calls</summary>
          <p>
            These options were recorded at a parent call site. They do not establish the internal call
            path.
          </p>
          {detail.related_calls.map((point, i) => (
            <p key={i}>
              <b>{point.symbol}</b> ·{' '}
              <code>
                {point.file}:{point.line}
              </code>
              <Options values={point.options} />
            </p>
          ))}
        </details>
      )}
      {!!usage.settings?.length && (
        <details>
          <summary>Observed settings</summary>
          {usage.settings.map((point, i) => (
            <p key={i}>
              <b>{point.symbol}</b> ·{' '}
              <code>
                {point.file}:{point.line}
              </code>
              <Options values={point.options} />
            </p>
          ))}
        </details>
      )}
      {points.length > 0 && (
        <details>
          <summary>{usage.calls.length ? 'Package calls and imports' : 'Import locations'}</summary>
          {points.map((p, i) => (
            <p key={i}>
              {i < usage.calls.length ? 'Call' : 'Import'} · <b>{p.symbol}</b>
              <br />
              <code>
                {p.file}:{p.line}
              </code>
              <Options values={p.options} />
            </p>
          ))}
        </details>
      )}
      {knowledge?.condition && (
        <p>
          <b>What to check</b> · {knowledge.condition}
        </p>
      )}
      {mapping?.positive_only && (
        <p>
          Direct call rule · <code>{detail?.expected || mapping.symbols.join(' or ')}</code>
          {!detail?.expected && mapping.format && (
            <>
              {' '}
              · Explicit format <b>{mapping.format}</b>
            </>
          )}
        </p>
      )}
      {knowledge?.facts?.length ? (
        <details>
          <summary>
            Advisory data{knowledge.cwes?.length ? ' · ' + knowledge.cwes.join(', ') : ''}
          </summary>
          {knowledge.facts.map((v) => (
            <p key={v.source}>
              <b>{v.source}</b>
              {v.published && <> · Published {v.published}</>}
              {v.modified && <> · Updated {v.modified}</>}
            </p>
          ))}
        </details>
      ) : null}
    </div>
  )
}

const reasonLabels: Record<string, string> = {
  no_mapping: 'No reviewed API rule',
  partial_mapping: 'Direct rule did not match',
  missing_source: 'Missing application source',
  ambiguous_version: 'Conflicting versions',
  incomplete_source: 'Incomplete source analysis',
  worker_unavailable: 'Analysis unavailable',
  no_entry: 'No supported entry point',
  unsupported_calls: 'Unresolved calls',
  ambiguous_target: 'Uncertain call target',
  transitive_gap: 'Dependency internals unavailable',
}
const gapLabel = (code: string) => reasonLabels[code] ?? pretty(code)

export function ReasonOptions({ codes }: { codes: string[] }) {
  if (!codes.length) return null
  return (
    <optgroup label="Reason for uncertainty">
      {[...new Set(codes)].map((code) => (
        <option key={code} value={'gap:' + code}>
          {gapLabel(code)}
        </option>
      ))}
    </optgroup>
  )
}

function Options({ values }: { values?: Record<string, string | boolean> }) {
  if (!values) return null
  return (
    <span className="ux-options">
      {Object.entries(values).map(([k, v]) => (
        <code key={k}>
          {k}={String(v)}
        </code>
      ))}
    </span>
  )
}

export function Parents({ links }: { links?: ParentEvidence[] }) {
  if (!links?.length) return null
  return (
    <details className="ux-parents">
      <summary>Parent evidence · {links.map((p) => p.parent).join(', ')}</summary>
      {links.map((p, i) => (
        <p key={i}>
          <b>{p.kind === 'submitted' ? 'Submitted dependency' : 'Possible parent'}</b>
          {' · '}
          {p.parent} {p.parent_version || ''}
          <br />
          {p.kind === 'annotation'
            ? 'Requirement comment'
            : p.kind === 'release_metadata'
              ? 'Offline release metadata'
              : 'Project metadata'}
          {' · '}
          <code>
            {p.source}
            {p.line ? ':' + p.line : ''}
          </code>
        </p>
      ))}
      <small>Links describe dependencies. A call path requires separate evidence.</small>
    </details>
  )
}

export function CoverageReport({ scan }: { scan: Scan }) {
  const c = scan.analysis?.coverage
  if (!c) return null
  const links = c.dependency.parent_links
  const disabled = scan.analysis.worker !== 'completed' && c.scopes === 0
  return (
    <section className="ux-coverage">
      <h3>Python files</h3>
      {disabled && <p>Source worker · {pretty(scan.analysis.worker)}</p>}
      <p>
        <strong>
          {c.parsed} of {c.python_files} parsed
        </strong>{' '}
        · {c.excluded_tests_or_setup} test or setup files excluded
      </p>
      <p>
        {c.incomplete} incomplete · {c.not_processed} outside worker runs · {c.omitted} omitted before
        reading
      </p>
      {c.unassigned > 0 && (
        <p>{c.unassigned} of the files outside worker runs had no enclosing manifest.</p>
      )}
      <p>
        {c.scopes} scopes · {c.entries} entry points · {c.call_edges} graph edges
      </p>
      <small>Parsing a file does not establish that all its code is reachable.</small>
      <h3>Advisory rules</h3>
      <p>
        <strong>
          {c.mapped} of {c.findings} findings mapped
        </strong>{' '}
        · {c.rule_kinds.direct_only || 0} use a direct rule that can confirm a path only when it matches.
      </p>
      {!!c.packages.length && (
        <details>
          <summary>Coverage by package · {c.packages.length}</summary>
          <div className="ux-package-rows">
            {c.packages.map((row, i) => (
              <div key={i}>
                <b>
                  {row.name} {row.version}
                </b>{' '}
                · {row.scope}
                <p>
                  {row.mapped || 0} of {row.findings} mapped
                </p>
                <small>
                  {row.reachable || 0} reachable · {row.no_path_found || 0} no path found ·{' '}
                  {row.unknown || 0} unknown
                </small>
              </div>
            ))}
          </div>
        </details>
      )}
      {!!Object.keys(c.limitation_sites).length && (
        <details>
          <summary>Where analysis was limited</summary>
          <small>
            Distinct sites per limitation. The raw scope data below gives one example per type in each
            scope.
          </small>
          {Object.entries(c.limitation_sites).map(([name, n]) => (
            <p key={name}>
              {pretty(name)} · {n}
            </p>
          ))}
        </details>
      )}
      <h3>Dependency evidence</h3>
      <p>
        {links.submitted || 0} submitted links · {links.annotation || 0} annotated ·{' '}
        {links.release_metadata || 0} from offline release metadata
      </p>
      <p>
        {Object.entries(c.dependency.roles)
          .map(([role, n]) => n + ' ' + pretty(role))
          .join(' · ')}
      </p>
      <small>
        Possible parents are shown in the inventory. Only submitted edges feed the dependency graph and
        fix planning.
      </small>
      {!!c.dependency.ambiguous_names && (
        <p>{c.dependency.ambiguous_names} names have multiple versions in a scope.</p>
      )}
      {!!c.dependency.truncated_packages && (
        <p>Parent samples limited for {c.dependency.truncated_packages} packages.</p>
      )}
    </section>
  )
}
