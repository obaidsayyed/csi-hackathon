import { useState, useMemo, memo } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type SortingState,
} from '@tanstack/react-table'
import {
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Search,
  ExternalLink,
  Copy,
  ScanSearch,
  UserRound,
  ChevronRight,
} from 'lucide-react'
import { toast } from 'sonner'
import { verdicts, matchesUsage, evidenceTerms, usageLabels } from '../logic'
import { EvidenceDetails, UsageLabel, ReasonOptions } from '../ui/Evidence'
import { priorityOrder, type Finding } from './data'
import { Intel, percent } from '../ui/Intel'
import { useUI, patch } from '../store'
import { Choices } from '../ui/Guide'
import { ease } from '../motion'
import { Badge, Table, EmptyState, Sheet, Button, Download } from './ui'
const col = createColumnHelper<Finding>()
const severityRank = (f: Finding) =>
  Math.max(
    -1,
    ...f.original.severity_labels.map((s) =>
      ['low', 'medium', 'high', 'critical'].indexOf(s.toLowerCase().replace('moderate', 'medium')),
    ),
  )
const columns = [
  col.accessor('advisoryId', { header: 'Advisory ID', cell: (c) => <code>{c.getValue()}</code> }),
  col.accessor('package', { header: 'Package', cell: (c) => <b>{c.getValue()}</b> }),
  col.accessor('version', { header: 'Version' }),
  col.accessor('severity', {
    header: 'Severity',
    sortingFn: (a, b) => severityRank(a.original) - severityRank(b.original),
  }),
  col.accessor('reachability', {
    header: 'Reachability',
    cell: (c) => (
      <>
        <Badge status={c.getValue() ?? 'library'} />
        <UsageLabel f={c.row.original.original} />
      </>
    ),
  }),
  col.accessor('priority', {
    header: 'Priority',
    sortingFn: (a, b) =>
      priorityOrder.indexOf(a.original.priority) - priorityOrder.indexOf(b.original.priority),
    cell: (c) => <b>{c.getValue()}</b>,
  }),
  col.accessor((f) => f.original.threat?.kev.replace('_', ' ') || 'unknown', {
    id: 'kev',
    header: 'KEV',
  }),
  col.accessor((f) => f.original.threat?.epss ?? undefined, {
    id: 'epss',
    header: 'EPSS',
    sortUndefined: 'last',
    cell: (c) => percent(c.getValue()),
  }),
  col.accessor('rationale', {
    header: 'Rationale',
    cell: (c) => (
      <div className="truncate reason" title={c.getValue()}>
        {c.getValue()}
      </div>
    ),
  }),
]
export const Findings = memo(function Findings({
  items,
  filter,
  change,
  open,
}: {
  items: Finding[]
  filter: string
  change: (s: string) => void
  open: (f: Finding) => void
}) {
  const [q, search] = useState(''),
    [feed, setFeed] = useState(''),
    [limit, more] = useState(40),
    [sorting, sort] = useState<SortingState>([{ id: 'priority', desc: true }]),
    r = useReducedMotion()
  const data = useMemo(
    () =>
      items.filter(
        (f) =>
          (!filter || f.reachability === filter || matchesUsage(f.original, filter)) &&
          (!feed ||
            (feed === 'kev' ? f.original.threat?.kev === 'listed' : f.original.threat?.epss != null)) &&
          [
            ...f.original.identifiers,
            evidenceTerms(f.original),
            f.scope,
            f.advisoryId,
            f.package,
            f.version,
            f.severity,
            f.rationale,
          ]
            .join(' ')
            .toLowerCase()
            .includes(q.trim().toLowerCase()),
      ),
    [q, filter, items, feed],
  )
  const table = useReactTable({
    data,
    columns,
    getRowId: (f) => String(f.id),
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    state: { sorting },
    onSortingChange: sort,
  })
  return (
    <section id="findings">
      <div className="between">
        <h2>
          Findings <span className="muted">{data.length}</span>
        </h2>
        <div className="actions">
          <Download kind="sarif" />
          <Download kind="json" />
        </div>
      </div>
      <div className="panel flush">
        <div className="filter-row">
          <label className="searchbox">
            <Search />
            <input
              type="search"
              value={q}
              onChange={(e) => search(e.target.value)}
              placeholder="Search findings"
              aria-label="Search findings"
            />
          </label>
          <select
            aria-label="Filter by reachability"
            value={filter}
            onChange={(e) => change(e.target.value)}
          >
            <option value="">All findings</option>
            <ReasonOptions
              codes={items
                .filter((f) => f.original.assessment.classification === 'unknown')
                .map(
                  (f) => f.original.assessment.review_detail?.code ?? f.original.assessment.reason_code,
                )}
            />
            {items.some((f) => f.original.assessment.usage) && (
              <optgroup label="Unknown findings">
                {Object.entries(usageLabels).map(([k, v]) => (
                  <option key={k} value={'usage:' + k}>
                    {v}
                  </option>
                ))}
              </optgroup>
            )}
            {Object.entries(verdicts).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <select
            aria-label="Intelligence filter"
            value={feed}
            onChange={(e) => setFeed(e.target.value)}
          >
            <option value="">All intelligence</option>
            <option value="kev">KEV listed</option>
            <option value="epss">EPSS available</option>
          </select>
        </div>
        {data.length ? (
          <Table aria-label="Findings">
            <thead>
              {table.getHeaderGroups().map((group) => (
                <tr key={group.id}>
                  {group.headers.map((h) => {
                    const direction = h.column.getIsSorted(),
                      Icon =
                        direction === 'desc' ? ArrowDown : direction === 'asc' ? ArrowUp : ArrowUpDown
                    return (
                      <th
                        key={h.id}
                        aria-sort={
                          direction === 'desc'
                            ? 'descending'
                            : direction === 'asc'
                              ? 'ascending'
                              : 'none'
                        }
                      >
                        <button onClick={h.column.getToggleSortingHandler()}>
                          {flexRender(h.column.columnDef.header, h.getContext())}
                          <Icon />
                        </button>
                      </th>
                    )
                  })}
                  <th aria-label="Details" />
                </tr>
              ))}
            </thead>
            <tbody>
              {table
                .getRowModel()
                .rows.slice(0, limit)
                .map((row) => (
                  <motion.tr
                    key={row.id}
                    layout={r ? false : 'position'}
                    layoutId={r ? undefined : 'finding' + row.id}
                    transition={{ duration: 0.4, ease }}
                    tabIndex={0}
                    onClick={() => open(row.original)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        open(row.original)
                      }
                      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                        e.preventDefault()
                        const next =
                          e.key === 'ArrowDown'
                            ? e.currentTarget.nextElementSibling
                            : e.currentTarget.previousElementSibling
                        ;(next as HTMLElement | null)?.focus()
                      }
                    }}
                  >
                    {row.getVisibleCells().map((cell) => (
                      <td key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>
                    ))}
                    <td>
                      <ChevronRight />
                    </td>
                  </motion.tr>
                ))}
            </tbody>
          </Table>
        ) : (
          <EmptyState
            text={items.length ? 'No findings match these filters.' : 'No outstanding findings.'}
            action={items.length ? 'Clear filters' : 'Review scan history'}
            retry={() => {
              search('')
              setFeed('')
              change('')
              if (!items.length) document.getElementById('scan')?.scrollIntoView()
            }}
          />
        )}
      </div>
      {data.length > limit && <Button onClick={() => more(limit + 40)}>Show more findings</Button>}
    </section>
  )
})
export function Graph({ f, stage = 2 }: { f: Finding; stage?: number }) {
  const nodes = f.original.assessment.input_origin ? [f.inputSource, ...f.callPath] : f.callPath,
    r = useReducedMotion()
  const end = stage === 0 ? 0 : stage === 1 ? nodes.length - 2 : nodes.length - 1
  return (
    <svg
      role="img"
      aria-label={nodes.join(' to ')}
      viewBox={'0 0 370 ' + nodes.length * 66}
      className="graph"
    >
      {nodes.map((node, i) => {
        const x = (i * 130) / Math.max(1, nodes.length - 1),
          y = i * 66 + 4,
          prev = 130 / Math.max(1, nodes.length - 1),
          hit = f.reachability === 'reachable' && i === nodes.length - 1
        return (
          <g key={i} transform={'translate(' + x + ' ' + y + ')'}>
            {i > 0 && (
              <motion.path
                d={
                  'M' +
                  (118 - prev) +
                  ' -22 Q ' +
                  (118 - prev) +
                  ' -10 ' +
                  (118 - prev / 2) +
                  ' -10 T 118 0'
                }
                stroke="currentColor"
                strokeWidth={1.5}
                fill="none"
                animate={{ pathLength: i <= end ? 1 : 0 }}
                transition={{ duration: r ? 0 : 0.45 }}
              />
            )}
            <motion.g animate={{ opacity: i <= end ? 1 : 0.4 }}>
              <rect
                x={3}
                y={1}
                width={232}
                height={42}
                rx={11}
                stroke={hit ? 'var(--red)' : 'var(--border)'}
                fill="var(--surface)"
              />
              <circle cx={22} cy={22} r={4} fill={hit ? 'var(--red)' : 'currentColor'} />
              <text x={38} y={27} fontSize={13} fill="currentColor">
                {node.length > 23 ? node.slice(0, 22) + '…' : node}
              </text>
            </motion.g>
          </g>
        )
      })}
    </svg>
  )
}
export function Detail({ f, close, trace }: { f: Finding; close: () => void; trace: () => void }) {
  const question = useUI((s) => s.questions.find((q) => q.finding_id === f.id))
  return (
    <Sheet shared={'finding' + f.id} title={f.package + ' ' + f.version} close={close}>
      <div className="evidenceFlow">
        <div className="between">
          {f.original.sources.includes('https://osv.dev/vulnerability/' + f.advisoryId) ? (
            <a
              href={'https://osv.dev/vulnerability/' + encodeURIComponent(f.advisoryId)}
              target="_blank"
              title="Open the external OSV reference online"
              rel="noreferrer"
            >
              {f.advisoryId} <ExternalLink />
            </a>
          ) : (
            <code>{f.advisoryId}</code>
          )}
          <Badge status={f.reachability ?? 'library'} />
        </div>
        <div>
          <h3>
            {f.severity} · Priority {f.priority}
          </h3>
          <p>{f.rationale}</p>
          <p>
            Scope · {f.scope} · {f.original.relationship}
          </p>
          <p>Published fixes · {f.original.published_fixes.join(', ') || 'None recorded'}</p>
          <EvidenceDetails f={f.original} />
          <Intel f={f.original} />
          <Button
            onClick={() => {
              close()
              patch({ focus: f.id, drawer: 'chat' })
            }}
          >
            Ask Ultron X
          </Button>
          <Button
            onClick={() => {
              close()
              patch({ focus: f.id, drawer: 'detail' })
            }}
          >
            Full evidence
          </Button>
        </div>
        <div>
          <h3>
            <ScanSearch />
            Observed evidence
          </h3>
          {f.evidence.map((e) => (
            <p key={e}>{e}</p>
          ))}
          <p>
            Input source · <code>{f.inputSource}</code>
          </p>
          {f.files.map((file, idx) => {
            const path = file.path + ':' + file.line
            return (
              <button
                className="copy"
                key={path + idx}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(path)
                    toast.success('Reference copied')
                  } catch {
                    toast.error('Select the reference to copy it manually.')
                  }
                }}
              >
                <code>{path}</code>
                <Copy />
              </button>
            )
          })}
        </div>
        <div>
          <h3>Call path</h3>
          {f.callPath.length ? (
            <>
              <ol className="list-decimal pl-5">
                {f.callPath.map((step, i) => (
                  <li key={i}>
                    <code>{step}</code>
                  </li>
                ))}
              </ol>
              <Graph f={f} />
              <Button variant="link" onClick={trace}>
                Trace in dashboard
              </Button>
            </>
          ) : (
            <p>No confirmed path was recorded.</p>
          )}
        </div>
        <div className="inset live">
          {question && <Choices q={question} />}
          <h3>
            <UserRound />
            Your assumptions
          </h3>
          {f.assumptions.length ? (
            f.assumptions.map((v) => <p key={v}>{v}</p>)
          ) : (
            <p>No assumptions used.</p>
          )}
        </div>
        <b>Reachability alone cannot confirm exploitability.</b>
      </div>
    </Sheet>
  )
}
