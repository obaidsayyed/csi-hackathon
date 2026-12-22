import { motion, useReducedMotion } from 'framer-motion'
import { Shield } from 'lucide-react'
import { useData, priorityOrder } from './data'
import { ease, jump } from '../motion'
// A circuit trace per package, ending at a pin on one of the four sides.
export function Processor() {
  const { components, findings } = useData(),
    r = useReducedMotion()
  return (
    <button
      className="processor"
      onClick={() => jump(components.length ? 'findings' : 'scan')}
      aria-label={'View ' + findings.length + ' findings across ' + components.length + ' dependencies'}
    >
      <div className="board">
        <svg viewBox="-320 -320 640 640" aria-hidden="true" className="circuits">
          {components.slice(0, 144).map((c, i) => {
            const side = i % 4,
              idx = Math.floor(i / 4),
              n = Math.ceil((Math.min(144, components.length) - side) / 4)
            const x = ((idx - (n - 1) / 2) * 172) / n,
              end = x * 2.4
            const bend = 140 + (idx % 3) * 12,
              len = 242 + ((i * 23) % 65)
            const path =
              'M ' +
              x +
              ' -92 V -' +
              bend +
              ' L ' +
              end +
              ' -' +
              (bend + Math.abs(x - end) * 0.63) +
              ' V -' +
              len
            const f = findings
              .filter((f) => f.package === c.name && f.version === c.version && f.scope === c.scope)
              .sort((a, b) => priorityOrder.indexOf(b.priority) - priorityOrder.indexOf(a.priority))[0]
            const color = f
              ? 'var(--' +
                (f.reachability === 'reachable'
                  ? 'red'
                  : f.reachability === 'no_path_found'
                    ? 'orange'
                    : 'gray') +
                ')'
              : 'currentColor'
            return (
              <g key={i} transform={'rotate(' + side * 90 + ')'} fill="none" stroke={color}>
                <title>{c.name + ' ' + c.version + (f ? ' · ' + f.advisoryId : '')}</title>
                <motion.path
                  d={path}
                  strokeWidth={f ? 2.3 : 1.15}
                  initial={r ? false : { pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 1.2, delay: i * 0.009, ease }}
                />
                {f && !r && (
                  <motion.path
                    d={path}
                    strokeWidth="4"
                    strokeLinecap="round"
                    initial={{ pathLength: 0.07, pathOffset: 0 }}
                    animate={{ pathOffset: 1, opacity: [0, 1, 0] }}
                    transition={{ duration: 2.8, repeat: Infinity, delay: i * 0.25 }}
                  />
                )}
                <circle
                  cx={end}
                  cy={-len}
                  r={f ? 6 : 3.5}
                  strokeWidth="1.7"
                  fill={f ? color : 'var(--bg)'}
                />
              </g>
            )
          })}
        </svg>
      </div>
      {[0, 1, 2].map((n) => (
        <motion.div
          className={'silicon layer' + n}
          key={n}
          initial={r ? false : { opacity: 0, y: -24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.85, delay: n * 0.11, ease }}
        >
          <div className="wafer">
            {n === 2 && (
              <div className="die">
                <Shield absoluteStrokeWidth={false} strokeWidth={1.1} />
              </div>
            )}
          </div>
        </motion.div>
      ))}
    </button>
  )
}
