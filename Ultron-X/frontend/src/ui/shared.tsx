import { useEffect, useRef, useState, type ReactNode } from 'react'
import { motion } from 'framer-motion'
import { useQuery } from '@tanstack/react-query'
import { checkConflict, problem, state, useUI } from '../store'
import { api, formats, report } from '../api'
import { hearts, verdicts } from '../logic'
import type { Assistant, Finding, Health, Island, ReportKind, Sandbox } from '../types'

export function useReadiness() {
  const get = <T,>(path: string) => ({
    queryKey: [path],
    queryFn: () => api<T>(path),
    refetchInterval: 45000,
  })
  const health = useQuery(get<Health>('/health')),
    sandbox = useQuery(get<Sandbox>('/sandbox')),
    assistant = useQuery(get<Assistant>('/assistant'))
  return { health, sandbox, assistant }
}
export const rule =
  '10 hearts minus 2 per critical, 1 per high, ½ per medium and ¼ per low. Minimum 0. Manual review is counted separately. Full hearts do not guarantee safety.'
export function Hearts() {
  const scan = useUI((s) => s.scan),
    n = hearts(scan?.summary),
    summary = scan?.summary
  const limited = !!(
    summary?.warning_count ||
    summary?.incomplete_advisory_data ||
    summary?.unresolved ||
    scan?.input.omitted_sources
  )
  return (
    <div className="health" title={rule}>
      <div>
        Project health ·{' '}
        <motion.b key={String(n)} initial={{ opacity: 0.3 }} animate={{ opacity: 1 }}>
          {n == null ? 'Unassessed' : n + ' / 10'}
        </motion.b>
      </div>
      <div className="hearts" role="img" aria-label={n == null ? 'Unassessed' : n + ' of 10 hearts'}>
        {Array.from({ length: 10 }, (_, i) => (
          <svg key={i} viewBox="0 0 13 12" shapeRendering="crispEdges" aria-hidden>
            <path
              fill="#2a1b17"
              d="M2 0h3v1h1v1h1V1h1V0h3v1h1v1h1v4h-1v1h-1v1h-1v1H9v1H8v1H7v1H6v-1H5v-1H4V9H3V8H2V7H1V6H0V2h1V1h1z"
            />
            <path
              fill="#554942"
              d="M2 1h3v1h1v1h1V2h1V1h3v1h1v4h-1v1h-1v1H9v1H8v1H7v1H6v-1H5V9H4V8H3V7H2V6H1V2h1z"
            />
            <motion.path
              initial={false}
              animate={{
                clipPath: 'inset(0 ' + (100 - 100 * Math.max(0, Math.min(1, (n || 0) - i))) + '% 0 0)',
              }}
              fill="#ef3936"
              d="M2 1h3v1h1v1h1V2h1V1h3v1h1v4h-1v1h-1v1H9v1H8v1H7v1H6v-1H5V9H4V8H3V7H2V6H1V2h1z"
            />
            <path fill={i < (n || 0) ? '#ffbbb0' : '#887d73'} d="M2 2h2v1H3v1H2z" />
          </svg>
        ))}
      </div>
      <span>
        {summary
          ? summary.packages + ' packages · ' + summary.version_matches + ' matches'
          : 'Waiting for a project'}
      </span>
      {summary && (
        <span>
          {summary.priorities.review} manual review{limited ? ' · Limited coverage' : ''}
        </span>
      )}
    </div>
  )
}
export function Badge({ f }: { f: Finding }) {
  const k = f.assessment.classification
  return <span className={'badge ' + k}>{verdicts[k]}</span>
}
export function Download({ kind }: { kind: ReportKind }) {
  const { sid, review, notify, busy } = useUI()
  const [loading, set] = useState(false)
  async function run() {
    if (!sid || !review) return
    set(true)
    try {
      const file = await report(sid, kind, review.verification_id || undefined)
      if (state().review !== review) return
      const a = document.createElement('a')
      a.href = URL.createObjectURL(file.blob)
      a.download = file.filename
      document.body.append(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(a.href), 45000)
      useUI.setState((s) => ({ exportTick: s.exportTick + 1 }))
      notify('Download started · ' + file.filename)
    } catch (e) {
      if (state().review === review) {
        checkConflict(e)
        notify(problem(e))
      }
    } finally {
      set(false)
    }
  }
  return (
    <button
      className={'button ' + (kind === 'bundle' ? 'primary' : '')}
      disabled={!review || loading || busy}
      onClick={run}
    >
      {loading ? 'Preparing…' : formats[kind]}
    </button>
  )
}
export const menus: Record<Island, Record<string, string>> = {
  dashboard: {
    findings: 'Findings',
    context: 'Deployment context',
    scan: 'Scan project',
    history: 'Scan history',
  },
  fixes: { candidates: 'Candidates', comparison: 'Compare fixes', log: 'Test log' },
  reports: { summary: 'Summary', tree: 'Dependency tree', sbom: 'SBOM', vex: 'VEX', preview: 'Preview' },
  settings: {
    database: 'Advisory DB',
    sandbox: 'Sandbox',
    engine: 'Reachability',
    ai: 'Local AI',
    performance: 'Performance',
  },
}
export function PageList<T>({
  items,
  render,
  limit = 30,
}: {
  items: T[]
  render: (item: T, index: number) => ReactNode
  limit?: number
}) {
  const [offset, set] = useState(0)
  const start = offset >= items.length ? 0 : offset
  if (!items.length) return <p>No entries for this selection.</p>
  return (
    <>
      {items.length > limit && (
        <div className="row">
          <button className="button" disabled={!start} onClick={() => set(start - limit)}>
            Previous
          </button>
          {start + 1}–{Math.min(items.length, start + limit)} of {items.length}
          <button
            className="button"
            disabled={start + limit >= items.length}
            onClick={() => set(start + limit)}
          >
            Next
          </button>
        </div>
      )}
      {items.slice(start, start + limit).map((item, i) => render(item, start + i))}
    </>
  )
}
export function Raw({ data, label = 'Recorded evidence' }: { data: unknown; label?: string }) {
  const [open, set] = useState(false)
  return (
    <details onToggle={(e) => set(e.currentTarget.open)}>
      <summary>{label}</summary>
      {open && <pre>{JSON.stringify(data, null, 2)}</pre>}
    </details>
  )
}
export function Drawer({ id, children, links }: { id: Island; children: ReactNode; links: ReactNode }) {
  const { drawer, show, toast } = useUI()
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!,
      prior = document.activeElement
    el.showModal()
    return () => {
      el.close()
      if (prior instanceof HTMLElement) prior.focus()
    }
  }, [])
  useEffect(() => {
    ref.current?.scrollTo(0, 0)
  }, [drawer])
  return (
    <motion.dialog
      ref={ref}
      className="drawer"
      aria-label={menus[id][drawer] ?? 'Details'}
      initial={{ x: '100%' }}
      animate={{ x: 0 }}
      exit={{ x: '100%' }}
      transition={{ duration: 0.23 }}
      onCancel={() => show('')}
      onClick={(e) => {
        if (e.target === ref.current) {
          const r = ref.current.getBoundingClientRect()
          if (e.clientX < r.left) show('')
        }
      }}
    >
      <header>
        <strong>
          {menus[id][drawer] ??
            {
              chat: 'Ask Ultron X',
              demo: 'Try demo',
              detail: 'Finding detail',
              reselect: 'Select original project',
              coverage: 'Analysis coverage',
              historical: 'Historical test record',
              progress: 'Job progress',
            }[drawer] ??
            'Review'}
        </strong>
        <button className="button" aria-label="Close drawer" onClick={() => show('')}>
          ✕
        </button>
      </header>
      {toast && (
        <div className="dialogToast" role="status">
          {toast}
        </div>
      )}
      <div className="p-4 sm:p-5">
        <nav className="flex flex-wrap gap-2 mb-5">
          {Object.entries(menus[id]).map(([k, v]) => (
            <button
              aria-label={v}
              key={k}
              className={'button ' + (drawer === k ? 'primary' : '')}
              onClick={() => show(k)}
            >
              {v}
            </button>
          ))}
        </nav>
        {children}
        <details className="mt-6">
          <summary>All island hotspots</summary>
          <div className="flex flex-wrap gap-2 mt-3">{links}</div>
        </details>
      </div>
    </motion.dialog>
  )
}
export function Loading() {
  return (
    <div className="loader">
      <div className="wood">
        Building islands
        <div className="loading" />
      </div>
    </div>
  )
}
