import { useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import * as Tabs from '@radix-ui/react-tabs'

import * as Area from '@radix-ui/react-scroll-area'
import { FileText, FileJson, Braces, Package, ShieldCheck, type LucideIcon } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useUI } from '../store'
import { dateLabel } from '../logic'
import { Card, Button, Download, EmptyState } from './ui'
import { Inventory, Vex } from '../pages/Reports'
import { PageList } from '../ui/shared'
import { Feeds } from '../ui/Intel'
import { Decision } from '../pages/Fixes'
import { ease } from '../motion'
import type { ReportKind } from '../types'
const exportsList: [ReportKind, LucideIcon, string, string][] = [
  ['pdf', FileText, 'Summary PDF', 'Findings, supporting evidence and recorded upgrade tests.'],
  ['sarif', Braces, 'SARIF', 'SARIF 2.1.0 results with file locations for code review.'],
  ['sbom', Package, 'SBOM', 'CycloneDX 1.5 component inventory and dependency edges.'],
  ['json', FileJson, 'JSON findings', 'Machine-readable priorities, context and observed evidence.'],
  ['vex', ShieldCheck, 'VEX report', 'Advisory status, justification and impact statements.'],
]
const tabs = ['VEX statements', 'SBOM components', 'Dependency tree']
export default function Reports() {
  const s = useUI(),
    nav = useNavigate(),
    [tab, set] = useState(tabs[0]),
    r = useReducedMotion()
  const scan = s.scan
  if (!scan || !s.review)
    return (
      <EmptyState text="Scan a project to generate reports." action="Dashboard" retry={() => nav('/')} />
    )
  const guide = [
    ['Version match', 'The installed package version matches an advisory in the local database.'],
    [
      'In triage',
      'A match needs review. Even a call path does not prove the runtime conditions for exploitation.',
    ],
    [
      'Tested alternatives',
      'The report describes the original files. Changes observed in a tested copy are recorded separately.',
    ],
  ] as [string, string][]
  return (
    <>
      <div className="actions">
        <small>OSV {dateLabel(scan.catalog.built_utc)}</small>
        <Download kind="bundle" />
        <Button onClick={() => s.show('preview')}>Preview files</Button>
      </div>
      <section id="exports" className="first">
        <div className="planGrid">
          {exportsList.map(([kind, Icon, label, copy]) => {
            return (
              <Card key={kind} className="report">
                <h3>
                  <Icon />
                  {label}
                </h3>
                <p>{copy}</p>
                <div className="between">
                  <small>{kind.toUpperCase()}</small>
                  <Download kind={kind} short />
                </div>
              </Card>
            )
          })}
        </div>
      </section>
      <section id="preview">
        <h2>Preview</h2>
        <div className="live">
          <Feeds catalog={scan.catalog} />
          {s.review.verification_id && <Decision />}
        </div>
        <Tabs.Root value={tab} onValueChange={set}>
          <Tabs.List aria-label="Report preview" className="segments previews">
            {tabs.map((t) => (
              <Tabs.Trigger key={t} value={t}>
                {tab === t && (
                  <motion.span
                    className="segment"
                    layoutId={r ? undefined : 'reports-tab'}
                    transition={{ duration: 0.25, ease }}
                  />
                )}
                <span>{t}</span>
              </Tabs.Trigger>
            ))}
          </Tabs.List>
          <Card className="preview">
            <Area.Root className="viewport" data-lenis-prevent>
              <Area.Viewport className="w-full h-full">
                <div className="live">
                  <Tabs.Content value={tabs[0]}>
                    <Vex />
                  </Tabs.Content>
                  <Tabs.Content value={tabs[1]}>
                    <Inventory />
                  </Tabs.Content>
                  <Tabs.Content value={tabs[2]}>
                    <h3>Recorded dependency links</h3>
                    {scan.edges.length ? (
                      <PageList
                        items={scan.edges}
                        render={(e, i) => (
                          <p key={i}>
                            {e.scope} · {e.parent} {e.parent_version} → {e.dependency}{' '}
                            {!e.in_inventory && ' (missing from inventory)'}
                          </p>
                        )}
                      />
                    ) : (
                      <p>
                        No dependency links were recorded. See SBOM components for the package inventory.
                      </p>
                    )}
                  </Tabs.Content>
                </div>
              </Area.Viewport>
              <Area.Scrollbar orientation="vertical" className="scrollbar">
                <Area.Thumb />
              </Area.Scrollbar>
              <Area.Scrollbar orientation="horizontal" className="scrollbar">
                <Area.Thumb />
              </Area.Scrollbar>
            </Area.Root>
          </Card>
        </Tabs.Root>
      </section>
      <section id="guide">
        {guide.map(([title, copy]) => (
          <p key={title}>
            <b>{title}.</b> {copy}
          </p>
        ))}
      </section>
    </>
  )
}
