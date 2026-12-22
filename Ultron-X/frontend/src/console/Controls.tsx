import { motion, useMotionValue, useSpring } from 'framer-motion'
import {
  ArrowRight,
  Check,
  Cpu,
  Database,
  LockKeyhole,
  Monitor,
  ShieldQuestion,
  Timer,
  Waypoints,
  WifiOff,
  X,
} from 'lucide-react'
import { useEffect } from 'react'
import { toast } from 'sonner'
import { hearts, verdicts, pretty } from '../logic'
import { physical } from '../motion'
import { Comparison, Outcome, Ring } from '../scene/Diagrams'
import { limits, panel, type Studio } from '../scene/model'
import { formats } from '../scene/network'
import { gpu, patch, prefer, verify, cancel } from '../store'
import { Context } from './Dashboard'
import { Pick } from '../ui/Guide'
import { StrategyChoice } from '../ui/Intel'
import { rule } from '../ui/shared'
import { SettingsPane, sections } from './Settings'
import { Badge, Button, Dialog, SegmentedControl, icons } from './ui'
const symbols = [Database, LockKeyhole, Waypoints, Cpu, Timer, Monitor]
function Dial({ m, i }: { m: Studio; i: number }) {
  const [key, title, min, max, , unit] = limits[i],
    value = m.s.settings[key]
  const a = useMotionValue((280 * (value - min)) / (max - min) - 140),
    angle = useSpring(a, physical)
  useEffect(() => {
    a.set((280 * (value - min)) / (max - min) - 140)
  }, [a, value, max, min])
  return (
    <button
      className="dial"
      title="Fixed sandbox policy · View details"
      onClick={() => panel({ config: 1 })}
    >
      <svg viewBox="0 0 64 64">
        {Array.from({ length: 21 }, (_, j) => (
          <path
            key={j}
            d="M32 1v4"
            stroke={j / 20 <= (value - min) / (max - min) ? 'var(--blue)' : 'var(--secondary)'}
            transform={'rotate(' + (j * 14 - 140) + ' 32 32)'}
          />
        ))}
      </svg>
      <motion.span style={{ rotate: m.prefs.reduced ? a : angle }}>
        <i />
      </motion.span>
      <b>{title}</b>
      <small>
        {value || '—'} {unit}
      </small>
    </button>
  )
}
import { Leader } from '../scene/Anchor'
export function Hud({ m }: { m: Studio }) {
  const { s, ui, prefs, step, o, combo, selected: n } = m,
    f = n?.f
  const c = ui.scan?.summary.reachability
  const score = hearts(ui.scan?.summary)
  const job = ui.job
  const working = m.locked && job && !['completed', 'failed', 'cancelled'].includes(job.status)
  const unavailable =
    !!ui.planError ||
    !ui.scan ||
    (ui.input instanceof File && !ui.input.name.toLowerCase().endsWith('.zip'))
  return (
    <>
      {(working || ui.busy || ui.error || ui.notice || ui.stage === 'legacy') && (
        <div role="status" className="glass jobStrip">
          <button
            disabled={!job && ui.busy}
            onClick={() => ui.show(ui.stage === 'legacy' ? 'legacy' : 'progress')}
          >
            {ui.error ||
              ui.notice ||
              (ui.stage === 'legacy'
                ? 'View historical result'
                : working && job
                  ? pretty(job.stage) + ' · ' + job.percent + '% ' + (job.summary?.candidate ?? '')
                  : 'Preparing…')}
          </button>
          {working && <button onClick={cancel}>Cancel job</button>}
        </div>
      )}
      {step === 0 && !ui.scan && (
        <section className="welcome glass live">
          <h2>{ui.stage === 'scanning' ? 'Reviewing project' : 'Review a Python project'}</h2>
          <p>
            {ui.stage === 'scanning'
              ? ui.preview.length + ' provisional matches'
              : 'Drop a ZIP or folder here. Static analysis runs locally.'}
          </p>
          <div className="actions">
            <Pick />
          </div>
        </section>
      )}
      {step === 0 && (
        <>
          <div className="counters glass" hidden={!c}>
            {c &&
              (['reachable', 'no_path_found', 'unknown'] as const).map((k, i) => {
                const Icon = icons[k]
                return (
                  <button
                    key={k}
                    aria-pressed={ui.filter === k}
                    aria-label={verdicts[k] + ' ' + c[k]}
                    onClick={() => panel({ filter: ui.filter === k ? '' : k, node: '' })}
                  >
                    <Icon className={k} />
                    <span>{i === 1 ? 'No path' : verdicts[k]}</span>
                    <b>{c[k]}</b>
                  </button>
                )
              })}
          </div>
          <div className="dimensions glass">
            <SegmentedControl
              items={['2D', '3D']}
              value={prefs.flat ? '2D' : '3D'}
              label="Scene dimensions"
              change={(v) => {
                if (v === '3D' && (!gpu || prefs.reduced)) toast('3D requires WebGL and motion enabled.')
                else prefer({ flat: v === '2D' })
              }}
            />
          </div>
          {ui.scan && (
            <button
              className="readout"
              title={rule}
              aria-label="Project health and scan totals"
              onClick={() => panel({ details: true })}
            >
              {score != null ? <Ring value={score * 10} title="Project health" /> : <span>—</span>}
              <div>
                <b>{score === null ? 'Unassessed' : 'Project health'}</b>
                <small className="summaryline">
                  {s.components.length} dependencies · {s.project.files} files · {s.findings.length}{' '}
                  findings
                </small>
                <small className="scanlabel">{s.project.name}</small>
                {ui.scan.summary.priorities.review > 0 && (
                  <small>{ui.scan.summary.priorities.review} manual reviews</small>
                )}
                {s.components.length > 38 && <small>Showing 38 packages · Open full list</small>}
              </div>
            </button>
          )}
          {ui.scan && !n && !o.context && (
            <div className="contextHint glass">
              {!s.findings.length && (
                <button onClick={() => ui.show('coverage')}>No matches · Check coverage</button>
              )}
              {ui.questions.length > 0 && (
                <button
                  onClick={() => {
                    const index = ui.questions.findIndex((q) => q.finding_id === ui.focus)
                    if (index >= 0) patch({ index })
                    panel({ context: true })
                  }}
                >
                  Deployment context · {ui.questions.length}
                </button>
              )}
              <button onClick={() => ui.show('chat')}>Ask Ultron X</button>
            </div>
          )}
          {n && ui.scan && !prefs.small && <Leader m={m} />}
          {n && ui.scan && (
            <motion.aside
              key={n.id}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className={'glass callout ' + (n.x > 730 ? 'left' : 'right')}
              style={{ top: '30%' }}
            >
              <div className="between">
                <code>
                  {f ? f.package + '@' + f.version : n.name + (n.version ? '@' + n.version : '')}
                </code>
                <button aria-label="Close finding" className="icon" onClick={() => panel({ node: '' })}>
                  <X />
                </button>
              </div>
              {f ? (
                <>
                  {n.matches.length > 1 && (
                    <select
                      aria-label="Advisory on this package"
                      value={f.id}
                      onChange={(e) => {
                        patch({ focus: e.target.value })
                        panel({ filter: '' })
                      }}
                    >
                      {n.matches.map((row) => (
                        <option key={row.id} value={row.id}>
                          {row.advisoryId} · {row.priority}
                        </option>
                      ))}
                    </select>
                  )}
                  <small>
                    {f.scope} · Priority {f.priority} · Severity {f.severity}
                  </small>
                  <div className="between">
                    <code>{f.advisoryId}</code>
                    <Badge status={f.reachability ?? 'library'} />
                  </div>
                  <div className="miniPath">
                    {[...(f.original.assessment.input_origin ? [f.inputSource] : []), ...f.callPath].map(
                      (name, i) => (
                        <code key={i}>
                          <i />
                          {name}
                        </code>
                      ),
                    )}
                  </div>
                  <p>Reachability alone cannot confirm exploitability.</p>
                  <button
                    className="btn"
                    onClick={() =>
                      patch({
                        scope: ui.scope.includes(f.id)
                          ? ui.scope.filter((id) => id !== f.id)
                          : [...ui.scope, f.id],
                      })
                    }
                  >
                    {ui.scope.includes(f.id) ? (
                      <>
                        <Check />
                        In scope
                      </>
                    ) : (
                      'Add to scope'
                    )}
                  </button>
                </>
              ) : (
                <p>
                  {n.kind === 'root' ? 'Project root' : (n.item?.relationship ?? 'Relationship unknown')}
                  {n.item ? ' · ' + n.item.scope : ''}
                </p>
              )}
              <button
                className="btn link"
                onClick={() => {
                  if (f) patch({ focus: f.id, drawer: 'detail' })
                  else ui.show('dependencies')
                }}
              >
                More
                <ArrowRight />
              </button>
            </motion.aside>
          )}
          {o.context && (
            <Dialog
              title="Deployment context"
              close={() => panel({ context: false })}
              className="questions"
            >
              <Context />
            </Dialog>
          )}
        </>
      )}
      {step === 1 && (
        <>
          <Comparison m={m} />
          <div className="seal">
            {ui.verification?.recommendation && !combo?.recommended && (
              <button
                className="glass"
                onClick={() => m.toggle(ui.verification!.recommendation!.candidate_id)}
              >
                View recommended {ui.verification.recommendation.candidate_id}
              </button>
            )}
            {combo ? (
              <>
                <button
                  className={'glass ' + (combo.status === 'verified' ? 'passed' : 'unknown')}
                  onClick={() => panel({ details: true })}
                >
                  {combo.status === 'verified' ? <Check /> : <ShieldQuestion />}
                  {combo.status?.toUpperCase() ?? 'PLANNED'} · {combo.id}{' '}
                  {combo.recommended ? ' · Recommended' : ''}
                </button>
                <code>
                  {combo.changes.map((x) => x.package + ' ' + x.from + ' → ' + x.to).join(' · ')}
                </code>
                {m.plans.length > 3 && (
                  <select
                    aria-label="Choose plan"
                    value={combo.id}
                    onChange={(e) => m.toggle(e.target.value)}
                  >
                    {m.plans.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.id}
                      </option>
                    ))}
                  </select>
                )}
              </>
            ) : (
              <b>
                {ui.planError ||
                  (!ui.scan
                    ? 'Scan a project first'
                    : ui.plan
                      ? 'No eligible plans'
                      : 'Preparing plans…')}
              </b>
            )}
            {!!ui.verification?.blockers.length && (
              <small>{ui.verification.blockers.map(pretty).join(' · ')}</small>
            )}
          </div>
          {o.confirm && (
            <Dialog title="Verify eligible plans" close={() => panel({ confirm: false })}>
              <div className="live stack">
                <p>
                  Only run tests for trusted projects. Docker tests the baseline and eligible plans in
                  isolated copies. Selecting a tile inspects a plan and does not limit the run.
                </p>
                <StrategyChoice />
                {unavailable && <p>{ui.planError || 'Select a ZIP or folder to verify.'}</p>}
                <Button
                  variant="primary"
                  disabled={unavailable || m.locked}
                  onClick={() => {
                    panel({ confirm: false })
                    void verify()
                  }}
                >
                  Verify in Docker
                </Button>
              </div>
            </Dialog>
          )}
        </>
      )}
      {step === 2 && (
        <>
          {ui.scan ? (
            <Outcome data={m.out} />
          ) : (
            <div className="glass jobStrip">Scan a project to prepare reports.</div>
          )}
          <div className="turns">
            {formats.map((k, i) => (
              <button
                key={k}
                aria-label={'Focus ' + k}
                aria-pressed={i === m.slide}
                onClick={() => m.turn(i)}
              >
                <i />
              </button>
            ))}
          </div>
        </>
      )}
      {step === 3 && (
        <>
          <div className="satellites">
            {sections.map((name, i) => {
              const Icon = symbols[i]
              return i === 1 ? null : (
                <button
                  key={i}
                  className={'glass sat s' + i}
                  aria-label={name}
                  onClick={() => panel({ config: i })}
                >
                  <Icon />
                  <span>{name}</span>
                </button>
              )
            })}
          </div>
          <div className="offlineControl">
            <div className="inline glass">
              <WifiOff /> Local service
            </div>
            <small>Fixed sandbox limits</small>
          </div>
          <div className="dials glass">
            {limits.map((a, i) => (
              <Dial m={m} key={a[0]} i={i} />
            ))}
          </div>
          {o.config >= 0 && (
            <Dialog title={sections[o.config]} close={() => panel({ config: -1 })}>
              <SettingsPane index={o.config} />
            </Dialog>
          )}
        </>
      )}
    </>
  )
}
