import { motion } from 'framer-motion'
import { Play, Terminal, ArrowRight, Lock } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { active, useUI, patch, verify, cancel } from '../store'
import { pretty } from '../logic'
import { Decision, Evidence } from '../pages/Fixes'
import { StrategyChoice } from '../ui/Intel'
import { Raw } from '../ui/shared'
import { Button, Badge, Card, EmptyState, Table } from './ui'
const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ block: 'start' })

export default function Fixes() {
  const s = useUI(),
    v = s.verification,
    p = v || s.plan,
    nav = useNavigate(),
    focus = s.selectedPlan,
    set = (selectedPlan: string) => patch({ selectedPlan })
  const c =
    p?.candidates.find((x) => x.id === focus) ||
    p?.candidates.find((x) => x.selection === 'selected') ||
    p?.candidates[0]
  const running = s.stage === 'verifying',
    standalone = s.input instanceof File && !s.input.name.toLowerCase().endsWith('.zip')
  if (!s.scan)
    return (
      <EmptyState
        text="Scan a Python project to compare dependency upgrades."
        action="Go to dashboard"
        retry={() => nav('/dashboard')}
      />
    )
  const t = s.job?.stage || '',
    checked = !!v
  const steps = ['Checking project', 'Planning', 'Baseline', 'Testing upgrades', 'Decision']
  const stage = checked
    ? 4
    : !running
      ? -1
      : t === 'baseline'
        ? 2
        : t === 'testing_candidate'
          ? 3
          : ['selecting', 'checking_original'].includes(t)
            ? 4
            : ['planning', 'checking_sandbox'].includes(t)
              ? 1
              : 0
  return (
    <>
      <div className="actions">
        <Button onClick={() => jump('sandbox')}>Sandbox options</Button>
        <Button onClick={() => jump('comparison')}>Compare upgrades</Button>
      </div>
      <section id="candidates" className="first">
        {p?.candidates.length ? (
          <div className="planGrid">
            {p.candidates.map((x) => (
              <motion.div layout key={x.id} className="panel candidate">
                <button
                  className="candidate-main"
                  aria-pressed={x.id === c?.id}
                  onClick={() => {
                    set(x.id)
                    jump('comparison')
                  }}
                >
                  <Badge
                    status={
                      x.status === 'verified'
                        ? 'passed'
                        : x.status === 'rejected'
                          ? 'failed'
                          : 'unverified'
                    }
                  >
                    {x.status}
                  </Badge>
                  <h3>
                    {x.id} · {x.type}
                  </h3>
                  {x.changes.map((y) => (
                    <div key={y.package}>
                      <code>
                        {y.package} {y.from}
                        <ArrowRight />
                        {y.to}
                      </code>
                      {!y.cached && <small>Wheel unavailable</small>}
                    </div>
                  ))}
                  <p>
                    {x.comparison
                      ? x.comparison.resolved.length +
                        ' resolved · ' +
                        x.comparison.remaining.length +
                        ' remaining'
                      : 'Projected only · ' + x.projection.resolved.length + ' possible fixes'}
                  </p>
                  <small>{x.selection ? pretty(x.selection) : x.reasons?.map(pretty).join(' · ')}</small>
                </button>
              </motion.div>
            ))}
          </div>
        ) : (
          <Card>
            {s.planError || (p ? 'No upgrade candidates for this scan.' : 'Loading upgrade plans…')}
          </Card>
        )}
        {p && (
          <div className="live">
            <p>
              {p.search.policy} {p.search.omitted_combinations} combinations omitted.
            </p>
            {!!p.missing_baseline_wheels.length && (
              <p>Missing baseline wheels · {p.missing_baseline_wheels.join(', ')}</p>
            )}
            {!!p.no_upgrade_available.length && (
              <p>No upgrade available · {p.no_upgrade_available.join(', ')}</p>
            )}
            <Raw
              label="Manual guidance and search limits"
              data={{ guidance: p.manual_review, limits: p.search }}
            />
          </div>
        )}
      </section>
      <section id="comparison" className="live">
        <h2>Combined vs separate</h2>
        <div className="recommend">
          <Decision />
          {v?.recommendation && (
            <Button
              onClick={() => {
                set(v.recommendation!.candidate_id)
                jump('diff')
              }}
            >
              View verified changes
            </Button>
          )}
        </div>
        {p && !!p.candidates.length && (
          <Table aria-label="Test comparison">
            <thead>
              <tr>
                {['Plan', 'Status', 'Tests passed', 'Resolved', 'Remaining', 'Introduced'].map((x) => (
                  <th key={x}>{x}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {v && (
                <tr>
                  <td>Original</td>
                  <td>{v.baseline.status}</td>
                  <td>
                    {v.baseline.tests ? v.baseline.tests.passed + '/' + v.baseline.tests.total : '—'}
                  </td>
                  <td>—</td>
                  <td>{v.baseline.rescan ? Object.keys(v.baseline.rescan.findings).length : '—'}</td>
                  <td>—</td>
                </tr>
              )}
              {p.candidates.map((x) => (
                <tr key={x.id} className={x.status === 'rejected' ? 'regression' : ''}>
                  <td>
                    <button className="link" onClick={() => set(x.id)}>
                      {x.id}
                    </button>
                  </td>
                  <td>{x.status}</td>
                  <td>{x.tests ? x.tests.passed + '/' + x.tests.total : '—'}</td>
                  <td>{x.comparison?.resolved.length ?? '—'}</td>
                  <td>{x.comparison?.remaining.length ?? '—'}</td>
                  <td>{x.comparison?.introduced.length ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        {c && (
          <div className="split runComparison">
            <Card>
              <h3>Original baseline</h3>
              {v ? <Evidence run={v.baseline} /> : <p>No test run recorded.</p>}
            </Card>
            <Card>
              <select aria-label="Inspect plan" value={c.id} onChange={(e) => set(e.target.value)}>
                {p?.candidates.map((x) => (
                  <option key={x.id}>{x.id}</option>
                ))}
              </select>
              <h3>
                {c.status} · {c.selection ? pretty(c.selection) : c.type}
              </h3>
              <Evidence run={c} />
              {c.comparison?.new_failures.map((n) => (
                <p className="error" key={n}>
                  New failure · {n}
                </p>
              ))}
              {c.comparison && <Raw label="Observed difference" data={c.comparison} />}
              <Raw label="Projection only" data={c.projection} />
            </Card>
          </div>
        )}
      </section>
      <section id="diff">
        <h2>Version changes</h2>
        {c && (
          <Card>
            <h3>
              {c.id} · {c.status}
            </h3>
            {c.changes.map((x) => (
              <div className="diff" key={x.package}>
                <pre>
                  − {x.package}=={x.from}
                </pre>
                <pre>
                  + {x.package}=={x.to}
                </pre>
              </div>
            ))}
            <p>Environment comparison only. Your project has not been edited.</p>
          </Card>
        )}
      </section>
      <section id="sandbox" className="live">
        <h2>Sandbox</h2>
        <StrategyChoice />
        <small>
          <Lock /> Verify trusted projects only. Tests run in disposable Docker copies with networking
          disabled.
        </small>
        <div className="actions">
          {running ? (
            <Button onClick={cancel}>Cancel job</Button>
          ) : (
            <Button
              variant="primary"
              disabled={active(s) || standalone || !!s.planError}
              onClick={() => verify()}
            >
              <Play />
              {v ? 'Verify again' : 'Run sandbox test'}
            </Button>
          )}
          <Button onClick={() => nav('/reports')}>Go to reports</Button>
          {v && <Button onClick={() => s.show('comparison')}>View test evidence</Button>}
        </div>
        {standalone && <p>Verification requires the project ZIP or folder including tests.</p>}
        <div className="timeline">
          {steps.map((name, i) => (
            <div key={name} aria-current={stage === i ? 'step' : undefined}>
              <span>{i + 1}</span>
              {name}
            </div>
          ))}
        </div>
        <div className="terminal">
          <h4>
            <Terminal /> Verification log
          </h4>
          <pre role="log" data-lenis-prevent>
            {(s.vid || running) && s.logs.length
              ? s.logs.join('\n')
              : v
                ? 'See recorded test evidence above.'
                : 'No verification log yet.'}
          </pre>
        </div>
        {v && <Raw data={v} label="Complete verification record" />}
      </section>
    </>
  )
}
