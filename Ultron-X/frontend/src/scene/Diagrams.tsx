import { sankey, sankeyLinkHorizontal } from 'd3-sankey'
import { arc } from 'd3-shape'
import { motion } from 'framer-motion'

import { CountUp } from '../motion'
import { usePrefs } from '../store'
import type { Snapshot } from './network'
import type { Studio } from './model'
export function Outcome({ data }: { data: Snapshot }) {
  const count = data.findings.length
  const groups = ['Reachable', 'No path found', 'Unknown']
  const totals = ['reachable', 'no_path_found', 'unknown'].map(
    (k) => data.findings.filter((f) => f.reachability === k).length,
  )
  const values = groups.map((name, i) => ({ name, value: totals[i] })).filter((g) => g.value)
  if (!count) return <span>No recorded findings</span>
  const { links } = sankey<object, object>()
    .nodeWidth(3)
    .nodePadding(6)
    .extent([
      [0, 0],
      [114, 58],
    ])({
    nodes: [{}, ...values.map(() => ({}))],
    links: values.map((g, i) => ({ source: 0, target: i + 1, value: g.value })),
  })
  const path = sankeyLinkHorizontal()
  return (
    <div className="flow" aria-label={count + ' original findings'}>
      <b>{count} findings</b>
      <svg viewBox="0 0 114 58" width={114} height={58}>
        {links.map((l, i) => (
          <path
            key={i}
            d={path(l) ?? ''}
            fill="none"
            stroke={i === 0 ? 'var(--blue)' : 'var(--secondary)'}
            opacity={0.8 - i * 0.16}
            strokeWidth={l.width}
          />
        ))}
      </svg>
      <div>
        {values.map((v) => (
          <small key={v.name}>
            {v.name} <b>{v.value}</b>
          </small>
        ))}
      </div>
    </div>
  )
}
export function Ring({
  value,
  max = 100,
  title,
  second,
}: {
  value: number
  max?: number
  title: string
  second?: number
}) {
  const { reduced } = usePrefs()
  return (
    <div
      className="meter"
      title={title}
      aria-label={title + ' ' + value + (second !== undefined ? ', separate ' + second : '')}
    >
      <svg viewBox="0 0 80 80">
        <circle cx={40} cy={40} r={34} fill="none" stroke="var(--track)" strokeWidth={5} />
        {second !== undefined && (
          <path
            transform="translate(40 40)"
            d={
              arc()({
                startAngle: 0,
                endAngle: (Math.PI * 2 * second) / Math.max(1, max),
                innerRadius: 26,
                outerRadius: 29,
              }) ?? ''
            }
            fill="var(--secondary)"
          />
        )}
        <motion.circle
          cx={40}
          cy={40}
          r={34}
          fill="none"
          strokeWidth={5}
          strokeLinecap="round"
          stroke="var(--blue)"
          transform="rotate(-90 40 40)"
          initial={false}
          animate={{ pathLength: value / Math.max(1, max) }}
          transition={{ duration: reduced ? 0 : 0.46 }}
        />
      </svg>
      <b>
        <CountUp value={value} digits={Number.isInteger(value) ? 0 : 1} />
      </b>
    </div>
  )
}
export function Comparison({ m }: { m: Studio }) {
  const c = m.combo
  if (!c) return null
  const observed = c.comparison
  const remaining = (observed ?? c.projection).remaining.length
  return (
    <div className="comparison glass">
      <strong>
        {c.id} · {observed ? 'Observed' : 'Projected'}
      </strong>
      <div className="inline">
        <Ring
          value={remaining}
          max={Math.max(remaining, m.s.findings.length)}
          title="Remaining matches"
        />
        {c.tests && (
          <Ring value={c.tests.passed} max={c.tests.total} title={'Passed out of ' + c.tests.total} />
        )}
        <Ring
          value={c.changes.length}
          max={Math.max(c.changes.length, m.s.components.length)}
          title="Changes"
        />
      </div>
      <small>
        {remaining} remaining ·{' '}
        {c.tests ? c.tests.passed + '/' + c.tests.total + ' passed' : 'No test result'} ·{' '}
        {c.changes.length} {c.changes.length === 1 ? 'change' : 'changes'}
      </small>
    </div>
  )
}
