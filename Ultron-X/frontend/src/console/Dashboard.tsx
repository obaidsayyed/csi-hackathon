import { useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { FolderOpen, ScanSearch, UserRound, FolderUp, Clock3, Database } from 'lucide-react'
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer } from 'recharts'
import { dateLabel, hearts, verdicts } from '../logic'
import { useData, type Finding } from './data'
import { useUI, patch, active, advance, answer } from '../store'
import { useNavigate } from 'react-router-dom'
import { drop, Pick, Progress } from '../ui/Guide'
import { History } from '../pages/Dashboard'
import { Detail, Findings } from './Findings'

import { Button, Card, Stat, SegmentedControl, icons } from './ui'
import { CountUp, Reveal, useInViewOnce, ease } from '../motion'
import { overlay, panel } from '../scene/model'
import { packageId } from '../scene/network'
import { EvidenceBreakdown } from '../ui/Evidence'
import { StrategyChoice } from '../ui/Intel'
const kinds = ['reachable', 'no_path_found', 'unknown'] as const
const hints = [
  'A call path reaches a mapped function.',
  'No matching call path was observed.',
  'The evidence is incomplete.',
]
const date = (value: string) =>
  new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
function Summary() {
  const { project, components, findings } = useData()
  const h = hearts(useUI((s) => s.scan?.summary)),
    score = h == null ? null : h * 10
  const { ref, seen } = useInViewOnce(),
    r = useReducedMotion()
  return (
    <div ref={ref} className="panel summary">
      <div className="identity">
        <h2>
          <FolderOpen />
          {project.name}
        </h2>
        <small>
          <Clock3 />
          Scanned {date(project.scanDate)}
        </small>
        <small>
          <Database />
          OSV {dateLabel(project.osvDbDate)}
        </small>
      </div>
      <div className="health">
        <div
          className="gauge"
          role="img"
          aria-label={score == null ? 'Unassessed' : 'Project health ' + score + ' out of 100'}
        >
          <svg viewBox="0 0 112 112">
            <circle cx={56} cy={56} r={49} stroke="var(--line)" />
            <motion.circle
              cx={56}
              cy={56}
              r={49}
              transform="rotate(-90 56 56)"
              stroke="currentColor"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: seen && score != null ? score / 100 : 0 }}
              transition={{ duration: r ? 0 : 1, ease }}
            />
          </svg>
          <b>
            {score == null ? '—' : <CountUp value={score} digits={Number.isInteger(score) ? 0 : 1} />}
          </b>
        </div>
        <div>
          <b>Project health</b>
          <small>{score == null ? 'Unassessed' : 'Out of 100'}</small>
        </div>
      </div>
      <div className="stats">
        <Stat value={components.length} label="Dependencies" />
        <Stat value={project.files} label="Files" />
        <Stat value={findings.length} label="Findings" />
      </div>
    </div>
  )
}
function Breakdown({ filter, change }: { filter: string; change: (k: string) => void }) {
  const c = useUI((s) => s.scan?.summary.reachability ?? empty),
    { ref, seen } = useInViewOnce(),
    r = useReducedMotion()
  return (
    <section id="reachability">
      <div className="between">
        <h2>Reachability</h2>
        <Button variant="link" onClick={() => patch({ drawer: 'coverage' })}>
          Source coverage
        </Button>
      </div>
      <div className="breakdown" ref={ref}>
        <motion.div
          style={{ originX: 0 }}
          animate={{ scaleX: seen || r ? 1 : 0 }}
          transition={{ duration: r ? 0 : 0.9, ease }}
        >
          <ResponsiveContainer width="100%" height={8}>
            <BarChart data={[c]} layout="vertical" margin={{ top: 0, left: 0, right: 0, bottom: 0 }}>
              <XAxis type="number" hide domain={[0, 'dataMax']} />
              <YAxis hide type="category" />
              {kinds.map((k, i) => (
                <Bar
                  key={k}
                  dataKey={k}
                  stackId="a"
                  barSize={8}
                  isAnimationActive={false}
                  fill={['var(--red)', 'var(--orange)', 'var(--gray)'][i]}
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </motion.div>
      </div>
      <div className="verdicts">
        {kinds.map((k, i) => {
          const Icon = icons[k]
          return (
            <button
              key={k}
              aria-pressed={k === filter}
              onClick={() => {
                change(filter === k ? '' : k)
                jump('findings')
              }}
            >
              <span className={k}>
                <Icon />
                {verdicts[k]}
              </span>
              <b>
                <CountUp value={c[k]} />
              </b>
              <small>{hints[i]}</small>
            </button>
          )
        })}
      </div>
    </section>
  )
}
const empty = { reachable: 0, no_path_found: 0, unknown: 0 }
export function Context() {
  const s = useUI(),
    q = s.questions[s.index],
    f = s.scan?.findings.find((x) => x.finding_id === q?.finding_id),
    nav = useNavigate()
  if (!q || !f)
    return (
      <section id="context">
        <h2>Deployment context</h2>
        <p>No deployment questions for this scan.</p>
      </section>
    )
  return (
    <section id="context">
      <h2>Deployment context</h2>
      <div className="split pair live">
        <Card>
          <h3>
            <UserRound /> Your assumptions
          </h3>
          <select
            aria-label="Context finding"
            disabled={active(s)}
            value={s.index}
            onChange={(e) => {
              const index = Number(e.target.value)
              patch({ index, focus: s.questions[index].finding_id, feedback: '' })
            }}
          >
            {s.questions.map((row, i) => (
              <option key={row.finding_id} value={i}>
                {row.package} · {row.advisory_id} · {row.scope}
              </option>
            ))}
          </select>
          {Object.entries(q.questions).map(([key, field]) => (
            <fieldset key={key} disabled={active(s)}>
              <legend>
                {field.prompt} {field.condition}
              </legend>
              <SegmentedControl
                items={field.choices}
                label={field.prompt}
                value={q.answers[key] || ''}
                change={(v) => void answer(q.finding_id, { [key]: v })}
              />
            </fieldset>
          ))}
        </Card>
        <Card className="inset">
          <h3>
            <ScanSearch /> Observed evidence
          </h3>
          <p>{f.assessment.reason}</p>
          <div className="priority">
            Priority <strong>{q.priority}</strong>
          </div>
          <small>{s.feedback || f.assessment.rationale.at(-1)?.text}</small>
          {s.consent && <StrategyChoice />}
          <div className="actions">
            <Button onClick={() => patch({ focus: q.finding_id, drawer: 'detail' })}>Evidence</Button>
            {s.index + 1 < s.questions.length && (
              <Button disabled={active(s)} onClick={() => advance()}>
                Next finding
              </Button>
            )}
            <Button
              variant="primary"
              disabled={active(s)}
              onClick={() => {
                if (s.stage === 'questions') advance(true)
                panel({ context: false, details: false })
                nav('/fixes')
              }}
            >
              {s.consent ? 'Continue to Docker' : 'Review fixes'}
            </Button>
          </div>
        </Card>
      </div>
    </section>
  )
}
function Scan() {
  const s = useUI(),
    [drag, over] = useState(false)
  return (
    <section id="scan">
      <h2>Scan a project</h2>
      <div className="split pair live">
        <div
          className={'dropzone ' + (drag ? 'drag' : '')}
          onDrop={(e) => {
            over(false)
            drop(e)
          }}
          onDragOver={(e) => {
            e.preventDefault()
            over(true)
          }}
          onDragLeave={() => over(false)}
        >
          <h3>
            <FolderUp /> Drop a folder or ZIP here
          </h3>
          <p>
            Choose a ZIP, Python dependency file or folder. Static scans stay on the local service and do
            not run your code.
          </p>
          <div className="actions">
            <Pick />
          </div>
          <Button variant="link" onClick={() => s.show('scan')}>
            More input options
          </Button>
          {s.stage === 'scanning' && <Progress />}
        </div>
        <Card>
          <h3>Scan history</h3>
          <div className="history" data-lenis-prevent>
            <History />
          </div>
        </Card>
      </div>
    </section>
  )
}
export default function Dashboard() {
  const s = useUI(),
    { findings } = useData()
  const filter = overlay((x) => x.filter),
    change = (value: string) => panel({ filter: value })
  const [detail, open] = useState('')
  const opened = findings.find((f) => f.id === detail)
  return (
    <>
      {s.scan && (
        <>
          <div id="overview">
            <Reveal>
              <Summary />
            </Reveal>
          </div>
          <div className="actions overview-links">
            <Button onClick={() => s.show('chat')}>Ask Ultron X</Button>
            <Button onClick={() => jump('context')}>Deployment context</Button>
            <Button onClick={() => s.show('coverage')}>
              Coverage · {s.scan.summary.unresolved} unresolved · {s.scan.summary.warning_count} warnings
            </Button>
            {s.consent && (
              <Button variant="primary" onClick={() => jump('context')}>
                Continue guided review
              </Button>
            )}
          </div>
          <Breakdown filter={filter} change={change} />
          <EvidenceBreakdown
            scan={s.scan}
            filter={filter}
            onSelect={(k) => {
              change(k)
              jump('findings')
            }}
          />
          <Findings
            key={s.sid}
            items={findings}
            filter={filter}
            change={change}
            open={(item: Finding) => {
              patch({ focus: item.id })
              open(item.id)
            }}
          />
          <Context />
          {s.scope.length > 0 && (
            <div className="live">
              <h3>Inspection scope · {s.scope.length}</h3>
              <p>Highlights findings for review. Docker evaluates all eligible plans.</p>
              {findings
                .filter((f) => s.scope.includes(f.id))
                .map((f) => (
                  <button className="button" key={f.id} onClick={() => open(f.id)}>
                    {f.package} · {f.advisoryId}
                  </button>
                ))}
              <button className="button" onClick={() => patch({ scope: [] })}>
                Clear scope
              </button>
            </div>
          )}
          {opened && (
            <Detail
              f={opened}
              close={() => open('')}
              trace={() => {
                panel({
                  details: false,
                  filter: '',
                  node: packageId({
                    scope: opened.scope,
                    name: opened.package,
                    version: opened.version,
                  }),
                })
              }}
            />
          )}
        </>
      )}
      <Scan />
    </>
  )
}
function jump(id: string) {
  document.getElementById(id)?.scrollIntoView({ block: 'start' })
}
