import { StrategyChoice } from '../ui/Intel'
import { active, archive, useUI, verify } from '../store'
import { pretty, projected } from '../logic'
import { Raw } from '../ui/shared'
import { Progress } from '../ui/Guide'
import type { Changes, Delta, Run } from '../types'
export function ChangesList({ data }: { data: Changes }) {
  return (
    <>
      {Object.entries(data).map(([n, v]) => (
        <p key={n}>
          {n} · {v.from || 'absent'} → {v.to || 'removed'}
        </p>
      ))}
    </>
  )
}
function Difference({ data }: { data: Delta }) {
  return (
    <>
      {(['resolved', 'remaining', 'introduced'] as const).map((key) => (
        <p key={key}>
          {key} ({data[key].length}) · {data[key].join(', ') || 'none'}
        </p>
      ))}
    </>
  )
}
export function Evidence({ run: r }: { run: Run }) {
  const t = r.tests
  return (
    <>
      <p>{r.reasons?.map(pretty).join(' · ')}</p>
      {t ? (
        <>
          <p>
            {t.passed}/{t.total} passed · {t.failed} failed · {t.skipped} skipped · {r.duration_ms} ms
          </p>
          <details>
            <summary>Individual tests</summary>
            {Object.entries(t.outcomes).map(([id, status]) => (
              <p key={id} className={status}>
                {status} · {id}
              </p>
            ))}
          </details>
        </>
      ) : (
        <p>No test result recorded.</p>
      )}
      {r.installed && <Raw data={r.installed} label="Installed versions" />}
      {r.rescan && <Raw data={r.rescan} label="Rescan" />}
    </>
  )
}
export function Decision() {
  const { verification: v, scan, review } = useUI()
  if (!v || !scan) return <p>{review?.conclusion || 'No active comparison.'}</p>
  const n = projected(scan, v)
  return (
    <section className={v.recommendation ? 'best' : 'assumptions'}>
      <p>
        Ranking · {v.strategy || 'minimum'} · {v.ranking_policy}
      </p>
      <h3>
        {v.summary.decision} · {v.summary.tested} candidates tested
      </h3>
      {v.recommendation ? (
        <>
          <h2>{v.recommendation.candidate_id}</h2>
          <ChangesList data={v.recommendation.changes} />
          <p>{v.recommendation.reason}</p>
          {n != null && <p>Projected hearts · {n}/10 in the tested copy</p>}
        </>
      ) : (
        <p>{review?.conclusion}</p>
      )}
      <p>{v.blockers.map(pretty).join(' · ')}</p>
      <p>Original copy unchanged · {v.original_unchanged ? 'yes' : 'no'}. No edits applied.</p>
      <Raw
        data={{
          before: v.tree_before,
          after: v.tree_after,
          optimizer: v.optimizer,
          context: v.context_at_submission,
        }}
        label="Integrity and assumptions"
      />
    </section>
  )
}
export default function Fixes() {
  const s = useUI(),
    v = s.verification,
    p = v || s.plan
  if (s.drawer === 'log')
    return (
      <>
        <Progress />
        {v && <Raw data={v} label="Complete verification record" />}
      </>
    )
  return (
    <div className="stack">
      <Decision />
      <StrategyChoice />
      {s.notice && <p>{s.notice}</p>}
      {s.planError && <p className="error">{s.planError}</p>}
      <p>
        Verify only trusted projects. Ultron X runs the baseline and eligible plans in isolated Docker
        copies. Previews alone cannot establish compatibility.
      </p>
      <div className="row">
        <button
          className="button primary"
          disabled={
            active(s) ||
            !!s.planError ||
            (s.input instanceof File && !s.input.name.toLowerCase().endsWith('.zip'))
          }
          onClick={() => verify()}
        >
          {v ? 'Verify again' : 'Verify in Docker'}
        </button>
        <button className="button" disabled={active(s)} onClick={archive}>
          Go to reports
        </button>
      </div>
      {v && (
        <section>
          <h2>Original baseline · {v.baseline.status}</h2>
          <Evidence run={v.baseline} />
          {!!v.baseline.existing_failures?.length && (
            <p>Existing failures · {v.baseline.existing_failures.join(', ')}</p>
          )}
        </section>
      )}
      {p ? (
        <>
          <p>
            {p.search.policy} {p.search.omitted_combinations} combinations omitted.
          </p>
          {!!p.missing_baseline_wheels.length && (
            <p className="error">Missing baseline wheels · {p.missing_baseline_wheels.join(', ')}</p>
          )}
          {!!p.no_upgrade_available.length && (
            <p>No upgrade available · {p.no_upgrade_available.join(', ')}</p>
          )}
          {!p.candidates.length && <p>No proposed candidates.</p>}
          {p.candidates.map((c) => (
            <section
              key={c.id}
              className={
                c.selection === 'selected' ? 'best' : c.status === 'rejected' ? 'regression' : ''
              }
            >
              <h3>
                {c.id} · {c.type} · {c.status}
              </h3>
              {c.changes.map((ch) => (
                <p key={ch.package}>
                  {ch.package} {ch.from} → {ch.to}
                  {!ch.cached ? ' · missing wheel' : ''}
                </p>
              ))}
              <details open={!v}>
                <summary>Projection only</summary>
                <Difference data={c.projection} />
              </details>
              {v && (
                <>
                  <Evidence run={c} />
                  {c.comparison && (
                    <>
                      <h3>Observed difference</h3>
                      <Difference data={c.comparison} />
                      <ChangesList data={c.comparison.environment_changes} />
                      {(['new_failures', 'new_skips', 'missing_tests', 'extra_tests'] as const).map(
                        (k) =>
                          c.comparison![k].length > 0 && (
                            <p key={k}>
                              {pretty(k)} · {c.comparison![k].join(', ')}
                            </p>
                          ),
                      )}
                    </>
                  )}
                  {c.selection && <p>Selection · {pretty(c.selection)}</p>}
                </>
              )}
            </section>
          ))}
          <Raw data={p.manual_review} label="Manual guidance · unverified" />
          <Raw data={p.search} label="Search limits" />
        </>
      ) : (
        !s.planError && 'Loading plan…'
      )}
    </div>
  )
}
