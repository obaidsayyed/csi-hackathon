import { useUI, patch, openList } from '../store'
import { verdicts, dateLabel } from '../logic'
import type { Island } from '../types'
import { order, names, number, islands, mapPose, adjacency } from '../world/islands'
import { Hearts, useReadiness } from './shared'
export interface Sign {
  title: string
  sub?: string
  at: [number, number]
  end?: [number, number]
  action: string
  style?: string
  disabled?: string
}

export function useSigns(id: Island): Sign[] {
  const { scan, verification: v, plan, job, stage } = useUI()
  const { health, sandbox, assistant } = useReadiness()
  const h = health.data,
    stats = scan?.summary,
    p = stats?.priorities
  const count = (n?: number) =>
    n == null ? 'Awaiting review' : n + ' ' + (n === 1 ? 'finding' : 'findings')
  const ready = scan ? undefined : 'Scan a project first'
  const running = stage === 'verifying'
  switch (id) {
    case 'dashboard':
      return [
        {
          title: scan ? 'All findings' : 'Project house',
          sub: scan ? count(stats?.version_matches) : 'Start a scan',
          at: [-11.9, -5.62],
          end: [-1.43, -3.76],
          action: scan ? 'findings' : 'scan',
        },
        {
          title: 'External inputs',
          sub: scan ? 'Deployment context' : 'Access & authorship',
          at: [-12.62, -1.65],
          end: [-3.53, -0.12],
          action: 'context',
          disabled: ready,
        },
        {
          title: 'Dependencies',
          sub: stats
            ? stats.packages + ' packages · ' + stats.unresolved + ' unresolved'
            : 'Libraries & versions',
          at: [-12.8, 2.2],
          end: [-1.54, 1.86],
          action: 'tree',
          disabled: ready,
        },
        {
          title: 'Urgent priorities',
          sub: count(p ? p.high + p.critical : undefined),
          at: [-15.3, 5.45],
          end: [-0.92, 3.05],
          action: 'urgent',
          disabled: ready,
        },
        {
          title: 'Reachable',
          sub: count(stats?.reachability.reachable),
          at: [12.15, 1.85],
          end: [3.08, 1.52],
          action: 'reachable',
          style: stats?.reachability.reachable ? 'danger' : '',
          disabled: ready,
        },
        {
          title: 'No path found',
          sub: count(stats?.reachability.no_path_found),
          at: [15.1, 5.4],
          end: [5.38, 1.72],
          action: 'no_path_found',
          disabled: ready,
        },
        {
          title: 'Unknown path',
          sub: count(stats?.reachability.unknown),
          at: [10.34, -2.65],
          end: [3.07, -7.14],
          action: 'unknown',
          disabled: ready,
        },
        {
          title: 'Project health',
          at: [11.13, -7.2],
          action: 'coverage',
          style: 'hud',
          disabled: ready,
        },
      ]
    case 'fixes':
      return [
        {
          title: 'Original baseline',
          sub: v?.baseline.status || 'Before changes',
          at: [-10, -5.7],
          end: [-0.75, -0.72],
          action: 'comparison',
          disabled: ready,
        },
        {
          title: 'Upgrade plans',
          sub: v || plan ? (v || plan)!.candidates.length + ' candidates' : 'Projections',
          at: [0, -6.7],
          end: [1.7, -1.25],
          action: 'candidates',
          disabled: ready,
        },
        {
          title: 'Test log',
          sub: running
            ? job?.summary?.candidate || 'Checking…'
            : v
              ? v.summary.tested + ' candidates tested'
              : 'Job details',
          at: [10, -5.7],
          end: [4.15, -1.78],
          action: 'log',
          disabled: ready,
        },
        {
          title: 'Fix comparison',
          sub: v?.recommendation?.candidate_id || v?.summary.decision || 'No active result',
          at: [-10.7, 0.9],
          end: [1.66, 1.31],
          action: 'comparison',
          disabled: ready,
        },
        {
          title: running ? 'Checking…' : 'Sandbox review',
          at: [-11.1, 4.6],
          end: [-2, 3.2],
          action: running ? 'log' : 'candidates',
          disabled: ready,
        },
        {
          title: v?.recommendation ? 'View verified changes' : 'Plan evidence',
          at: [11.6, 4.6],
          end: [5.69, 1.6],
          action: 'comparison',
          style: 'gold',
          disabled: ready,
        },
      ]
    case 'reports':
      return [
        ...Object.entries(verdicts).map(([k, label], i): Sign => ({
          title: label,
          sub: count(stats?.reachability[k as keyof typeof verdicts]),
          at: [10.3, -6 + i * 2.8],
          action: k,
          disabled: ready,
        })),
        {
          title: 'Original VEX',
          sub: 'Review status',
          at: [-9.42, -5.52],
          end: [-3, -2.56],
          action: 'vex',
          disabled: ready,
        },
        {
          title: 'Dependency tree',
          at: [-9.8, 4.3],
          end: [0.83, 1.53],
          action: 'tree',
          disabled: ready,
        },
        {
          title: 'Complete report',
          sub: 'Preview & ZIP',
          at: [9.8, 4.3],
          end: [5, 0.12],
          action: 'preview',
          disabled: ready,
        },
      ]
    case 'settings':
      return [
        {
          title: 'Offline OSV DB',
          sub: h ? dateLabel(h.catalog.built_utc) : 'Check connection',
          at: [-9.93, -4.13],
          end: [-3, 1.5],
          action: 'database',
        },
        {
          title: 'Docker sandbox',
          sub: sandbox.data?.available ? 'Ready' : sandbox.isPending ? 'Checking…' : 'Unavailable',
          at: [8.28, -6.21],
          end: [3.06, -1.33],
          action: 'sandbox',
        },
        {
          title: 'AST reachability',
          sub: h ? h.catalogued_mappings + ' mappings' : 'Engine',
          at: [10.35, -2.01],
          end: [2.17, 2.35],
          action: 'engine',
        },
        {
          title: 'Local AI',
          sub: assistant.data?.model_listed ? 'Qwen listed' : 'Check model',
          at: [8.79, 4.53],
          end: [4.32, 0.17],
          action: 'ai',
        },
        {
          title: 'Performance',
          sub: 'Worker timings',
          at: [-9, 5],
          end: [2.99, -1.1],
          action: 'performance',
        },
      ]
  }
}
export function Signs({
  id,
  go,
  map,
  list = false,
}: {
  id: Island
  go: (id: Island) => void
  map: boolean
  list?: boolean
}) {
  const signs = useSigns(id)
  function act(k: string) {
    if (k in verdicts || k === 'urgent' || k === 'findings') openList(k === 'findings' ? '' : k)
    else useUI.getState().show(k)
  }
  if (list)
    return (
      <>
        {signs.map((a) => (
          <button
            aria-label={a.title + (a.sub ? ' · ' + a.sub : '')}
            className="button"
            key={a.title}
            title={a.disabled}
            disabled={!!a.disabled}
            onClick={() => act(a.action)}
          >
            {a.title}
            {a.sub ? ' · ' + a.sub : ''}
          </button>
        ))}
      </>
    )
  const pose = map ? mapPose : islands[id]
  const coords = (x: number, y: number) => ({
    left: 50 + (x * 100) / 72 + '%',
    top: 50 + (y * 100) / 48 + '%',
  })
  const visible = map ? [] : signs
  return (
    <div
      className="plane"
      style={{
        width: 72 + 'em',
        height: 48 + 'em',
        fontSize:
          'min(' + 100 / pose.height + 'vh, ' + 100 / (pose.height * (map ? 1.62 : 1.46)) + 'vw)',
      }}
    >
      <svg viewBox="-36 -24 72 48" className="absolute inset-0 w-full h-full" aria-hidden>
        {visible.map(
          (a) =>
            a.end && (
              <g key={a.title}>
                <line
                  x1={a.at[0]}
                  y1={a.at[1]}
                  x2={a.end[0]}
                  y2={a.end[1]}
                  stroke="#4f321c"
                  strokeWidth=".22"
                />
                <line
                  x1={a.at[0]}
                  y1={a.at[1]}
                  x2={a.end[0]}
                  y2={a.end[1]}
                  stroke="#ffeab9"
                  strokeWidth=".112"
                />
                <circle
                  cx={a.end[0]}
                  cy={a.end[1]}
                  r=".16"
                  stroke="#51351b"
                  strokeWidth=".056"
                  fill="#fff1cc"
                />
              </g>
            ),
        )}
      </svg>
      {visible.map((a) => (
        <div key={a.title} className="pin" style={coords(...a.at)} title={a.disabled}>
          <button
            disabled={!!a.disabled}
            aria-label={a.title}
            className={'sign ' + (a.style ?? '')}
            onClick={() => act(a.action)}
          >
            {a.style === 'hud' ? (
              <Hearts />
            ) : (
              <>
                {a.title}
                {a.sub && <small>{a.sub}</small>}
              </>
            )}
          </button>
        </div>
      ))}
      {order.map((other) => {
        const p = islands[other].position
        const x = p.x - pose.target.x,
          y = (p.z - pose.target.z) * 0.49 + pose.target.y * 0.872
        if (!map && !adjacency[id].includes(other)) return null
        const guides: Partial<Record<Island, [number, number]>> =
          id === 'dashboard'
            ? { reports: [-16.65, 7.76], settings: [17.8, -3.51], fixes: [16.66, 7.76] }
            : id === 'reports'
              ? { dashboard: [15.15, -0.51], fixes: [14.62, 2.25] }
              : id === 'fixes'
                ? { dashboard: [-15, -2.26], reports: [-15, 4.42] }
                : { dashboard: [-15, 3.61] }
        const marker = guides[other] ?? [x, y]
        return (
          <div key={other} className="pin" style={coords(map ? x : marker[0], map ? y + 3 : marker[1])}>
            <button
              aria-label={'Travel to ' + names[order.indexOf(other)]}
              className={'destination ' + (map ? 'wood' : '')}
              onClick={() => {
                patch({ map: false })
                go(other)
              }}
            >
              {!map && <span>{x < 0 ? '↶' : '↷'} </span>}
              {number(other)} ·{' '}
              {map
                ? names[order.indexOf(other)]
                : other === 'dashboard'
                  ? 'Dashboard'
                  : other === 'reports'
                    ? 'SBOM & VEX'
                    : other === 'fixes'
                      ? 'Tested fixes'
                      : 'Settings'}
            </button>
          </div>
        )
      })}
    </div>
  )
}
