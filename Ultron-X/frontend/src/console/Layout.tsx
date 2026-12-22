import * as Pop from '@radix-ui/react-popover'
import * as Tip from '@radix-ui/react-tooltip'
import { Command } from 'cmdk'
import { AnimatePresence, motion, MotionConfig, useIsPresent } from 'framer-motion'
import {
  ArrowRight,
  Box,
  Braces,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  FileDown,
  FileJson,
  FileText,
  FolderPlus,
  History,
  Earth,
  Command as Key,
  LayoutDashboard,
  ListTree,
  Moon,
  Play,
  RotateCcw,
  Search,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Timer,
  Waypoints,
  WifiOff,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Navigate, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { Toaster } from 'sonner'
import { demo } from '../store'
import { formats } from '../api'
import { dateLabel } from '../logic'
import { ease, physical } from '../motion'
import Flat from '../scene/Flat'
import { closePanels, panel, useStudio, type Studio } from '../scene/model'
import { formats as kinds } from '../scene/network'
import { patch, prefer, usePrefs, useUI } from '../store'
import type { ReportKind } from '../types'
import { useData } from './data'
import { Raw } from '../ui/shared'
import { Inputs, Chat, Progress, drop } from '../ui/Guide'
import Source, { History as ScanHistory } from '../pages/Dashboard'
import FixDetails from '../pages/Fixes'
import ReportDetails, { Inventory } from '../pages/Reports'
import { Hud } from './Controls'
import { Dialog, failed, save, Sheet, Skeleton, Tooltip } from './ui'
import Dashboard from './Dashboard'
import Settings from './Settings'
const loaders = [
  async () => ({ default: Dashboard }),
  () => import('./Fixes'),
  () => import('./Reports'),
  async () => ({ default: Settings }),
]
const pages = loaders.map((load) => lazy(load))
const World = lazy(() => import('../scene/Studio'))
const steps = ['Dashboard', 'Fixes', 'Reports', 'Settings'],
  paths = steps.map((t) => '/' + t.toLowerCase())
const icons = [LayoutDashboard, Wrench, FileText, SlidersHorizontal]
export const date = (s: string) =>
  new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
let recent: string[] = []
function Palette({ close, toggle }: { close: () => void; toggle: () => void }) {
  const s = useData(),
    nav = useNavigate(),
    { flat } = usePrefs()
  const actions: [string, string, typeof ArrowRight, () => void][] = [
    ...steps.map((v, i): [string, string, typeof ArrowRight, () => void] => [
      'Pages',
      v,
      icons[i],
      () => nav(paths[i]),
    ]),
    [
      'Actions',
      'Run scan',
      FolderPlus,
      () => {
        patch({ drawer: 'scan' })
        nav(paths[0])
      },
    ],
    [
      'Actions',
      'Run sandbox test',
      Play,
      () => {
        nav(paths[1], { state: { confirm: true } })
      },
    ],
    ['Actions', 'Toggle theme', Sun, toggle],
    ['Actions', 'Toggle Reduce 3D', Box, () => prefer({ flat: !flat })],
    ...s.findings.map((f): [string, string, typeof ArrowRight, () => void] => [
      'Findings',
      f.advisoryId + ' · ' + f.package + ' ' + f.version + ' · ' + f.scope,
      Shield,
      () => {
        patch({ focus: f.id, drawer: 'detail' })
        nav(paths[0])
      },
    ]),
    ...(Object.keys(formats) as ReportKind[]).map(
      (k): [string, string, typeof ArrowRight, () => void] => [
        'Reports',
        formats[k],
        FileDown,
        () => void save(k).catch(failed),
      ],
    ),
  ]
  return (
    <Dialog title="Command palette" className="palette" close={close}>
      <Command loop>
        <div className="inline">
          <Search />
          <Command.Input autoFocus placeholder="Search commands or advisory IDs" />
        </div>
        <Command.List>
          <Command.Empty>No matching commands</Command.Empty>
          {['Recent', 'Pages', 'Actions', 'Findings', 'Reports'].map((group) => {
            const list =
              group === 'Recent'
                ? recent.map((label) => actions.find((a) => a[1] === label)).filter((a) => !!a)
                : actions.filter((a) => a[0] === group && !recent.includes(a[1]))
            return list.length ? (
              <Command.Group heading={group} key={group}>
                {list.map(([, label, Icon, run]) => (
                  <Command.Item
                    key={label}
                    value={label}
                    onSelect={() => {
                      recent = [label, ...recent.filter((t) => t !== label)].slice(0, 3)
                      close()
                      closePanels()
                      run()
                    }}
                  >
                    <Icon />
                    {label}
                  </Command.Item>
                ))}
              </Command.Group>
            ) : null
          })}
        </Command.List>
        <small>↑ ↓ Navigate · Enter Select · Esc Close</small>
      </Command>
    </Dialog>
  )
}

function Tool({
  icon: Icon,
  label,
  action,
  reason,
  show = false,
  primary = false,
}: {
  icon: LucideIcon
  label: string
  action: () => void
  reason?: string
  show?: boolean
  primary?: boolean
}) {
  const noMotion = usePrefs().reduced
  return (
    <Tooltip label={reason || label}>
      <motion.span
        tabIndex={reason ? 0 : undefined}
        whileHover={reason || noMotion ? undefined : { scale: 1.08, y: -2 }}
        transition={physical}
      >
        <button
          className={(primary ? 'primary btn ' : '') + (show ? 'textTool' : '')}
          aria-label={label}
          disabled={!!reason}
          onClick={action}
        >
          <Icon />
          {show && <span>{label}</span>}
        </button>
      </motion.span>
    </Tooltip>
  )
}
function LiveAction({ action }: { action: React.ReactNode }) {
  const present = useIsPresent()
  return (
    <div
      className="liveAction"
      ref={(element) => {
        if (element) element.inert = !present
      }}
      aria-hidden={!present}
    >
      {action}
    </div>
  )
}
function Dock({ m }: { m: Studio }) {
  const { ui, step: i, locked } = m,
    nav = useNavigate()
  const unavailable = !ui.review ? 'Select a completed scan' : ui.busy ? 'Refreshing evidence' : ''
  const back = () => {
    closePanels()
    nav(paths[i - 1])
  }
  const busy = locked ? 'Operation in progress' : ''
  const actions = [
    [
      <Tool icon={FolderPlus} label="Add project" reason={busy} action={() => ui.show('scan')} show />,
      <Tool
        icon={Waypoints}
        label="Context"
        reason={!ui.scan ? 'Select a project' : ''}
        action={() => {
          const index = ui.questions.findIndex((q) => q.finding_id === ui.focus)
          if (index >= 0) patch({ index })
          panel({ context: true, node: '' })
        }}
        show
      />,
      <Tool icon={History} label="Scan history" action={() => ui.show('history')} />,
      <Tool
        icon={Braces}
        label="Export SARIF"
        reason={unavailable}
        action={() => void m.download('sarif')}
      />,
      <Tool
        icon={FileJson}
        label="Export JSON"
        reason={unavailable}
        action={() => void m.download('json')}
      />,
      <Pop.Root>
        <Pop.Trigger aria-label="More actions">
          <Ellipsis />
        </Pop.Trigger>
        <Pop.Portal>
          <Pop.Content className="popover" sideOffset={14}>
            <Pop.Close onClick={() => ui.show('chat')} disabled={!ui.scan}>
              Ask Ultron X
            </Pop.Close>
            <Pop.Close onClick={() => ui.show('demo')} disabled={locked}>
              Choose demo
            </Pop.Close>
            <Pop.Close onClick={() => ui.show('coverage')} disabled={!ui.scan}>
              Source coverage
            </Pop.Close>
            <Pop.Close onClick={() => ui.show('dependencies')} disabled={!ui.scan}>
              Dependencies
            </Pop.Close>
            {ui.sampleName && (
              <Pop.Close disabled={locked} onClick={() => demo(ui.sampleName!)}>
                <RotateCcw />
                Reset demo
              </Pop.Close>
            )}
          </Pop.Content>
        </Pop.Portal>
      </Pop.Root>,
    ],
    [
      <Tool
        icon={Play}
        label={ui.running ? 'Testing' : 'Run sandbox test'}
        show
        reason={busy || unavailable}
        action={() => panel({ confirm: true })}
      />,
      <Tool
        icon={FileDown}
        label="Download summary PDF"
        reason={unavailable}
        action={() => void m.download('pdf')}
      />,
      <Tool
        icon={CheckCircle2}
        label="Review plans"
        reason={unavailable}
        show
        primary
        action={() => panel({ details: true })}
      />,
    ],
    [
      <Tool
        icon={FileDown}
        label="Download all (ZIP)"
        primary
        show
        reason={unavailable || (Object.values(m.states).includes('loading') ? 'Preparing files' : '')}
        action={() => void m.download('zip')}
      />,
      <Tool
        icon={FileText}
        label="Preview files"
        reason={unavailable}
        show
        action={() => ui.show('preview')}
      />,
    ],
    [
      <Tool icon={Timer} label="Measurements" show action={() => panel({ config: 4 })} />,
      <Tool icon={SlidersHorizontal} label="Sandbox limits" show action={() => panel({ config: 1 })} />,
    ],
  ][i]
  if (i > 0) actions.unshift(<Tool icon={ChevronLeft} label="Back" action={back} />)
  actions.push(
    <Tool
      icon={ListTree}
      label="Details"
      show
      action={() => {
        panel({ details: true, context: false })
      }}
    />,
  )
  return (
    <footer className="dock glass">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={i}
          className="dockGroup"
          initial="from"
          animate="in"
          exit="out"
          variants={{
            from: { opacity: 0 },
            in: { opacity: 1, transition: { staggerChildren: m.prefs.reduced ? 0 : 0.04 } },
            out: { opacity: 0, scale: m.prefs.reduced ? 1 : 0.9, transition: { duration: 0.16 } },
          }}
        >
          {actions.map((item, k) => (
            <motion.div
              key={k}
              variants={{
                from: { y: m.prefs.reduced ? 0 : 9, opacity: 0 },
                in: { y: 0, opacity: 1, transition: { duration: 0.19, ease } },
              }}
            >
              <LiveAction action={item} />
            </motion.div>
          ))}
        </motion.div>
      </AnimatePresence>
      <button
        className={'next ' + (i === 0 ? 'primary btn' : '')}
        aria-label={i === 3 ? 'Return to Dashboard' : 'Continue to ' + steps[i + 1]}
        onClick={() => {
          closePanels()

          nav(paths[(i + 1) % 4], { state: { wrap: i === 3 } })
        }}
      >
        <span>{i === 3 ? 'Return to Dashboard' : 'Continue'}</span>
        <ChevronRight />
      </button>
    </footer>
  )
}
export default function Layout({ enter, ready }: { enter: () => void; ready: () => void }) {
  const ui = useUI(),
    loc = useLocation(),
    { night, flat, reduced } = usePrefs()
  const [palette, show] = useState(false),
    i = Math.max(0, paths.indexOf(loc.pathname))
  const m = useStudio(i),
    Page = pages[i],
    wheel = useRef(0),
    drag = useRef([0, 0])
  useEffect(() => {
    const back = () => closePanels()
    addEventListener('popstate', back)
    return () => removeEventListener('popstate', back)
  }, [])
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = night ? 'dark' : 'light'
    document.documentElement.dataset.reduce = String(reduced)
  }, [night, reduced])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (document.querySelector('[data-honeycomb]')) return
      if (e.key === 'Escape' && !document.querySelector('.modal')) closePanels()
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === 'k' &&
        !document.querySelector('.modal:not(.palette)')
      ) {
        e.preventDefault()
        show((v) => !v)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  useEffect(() => {
    document.title = 'Ultron X · ' + steps[i]

    document.getElementById('workspace')?.focus({ preventScroll: true })
    const load = () => void loaders[(i + 1) % 4]().catch(() => {})
    if ('requestIdleCallback' in globalThis) {
      const id = requestIdleCallback(load)
      return () => cancelIdleCallback(id)
    }
    const t = setTimeout(load, 250)
    return () => clearTimeout(t)
  }, [i])
  useEffect(() => {
    if (flat) ready()
  }, [flat, ready])
  const toggle = () => prefer({ theme: night ? 'Light' : 'Dark' }),
    Mode = night ? Sun : Moon,
    Net = WifiOff,
    s = m.s

  if (!paths.includes(loc.pathname)) return <Navigate to="/dashboard" replace />
  return (
    <MotionConfig reducedMotion={reduced ? 'always' : 'never'}>
      <Tip.Provider delayDuration={240}>
        <a
          className="skip"
          href="#workspace"
          onClick={(e) => {
            e.preventDefault()
            document.getElementById('workspace')?.focus()
          }}
        >
          Skip to content
        </a>
        <header className="studioTop">
          <div className="studioIdentity">
            <div className="wordmark" title={s.project.name || 'Local Python review'}>
              <ShieldCheck />
              Ultron X
            </div>
            <button
              className="glass world-link"
              aria-label="World"
              title="Open the island world"
              onClick={enter}
            >
              <Earth />
              <span>World</span>
            </button>
          </div>
          <nav className="glass steps" aria-label="Workflow">
            {steps.map((name, k) => {
              const Icon =
                ((k === 0 && ui.scan) || (k === 1 && ui.verification) || (k === 2 && ui.bundle)) &&
                i !== k
                  ? Check
                  : icons[k]
              return (
                <NavLink aria-label={name} key={k} to={paths[k]} onClick={closePanels}>
                  {k === i && (
                    <motion.span
                      className="segment"
                      layoutId={reduced ? undefined : 'jump'}
                      transition={{ duration: 0.32, ease }}
                    />
                  )}
                  <Icon />
                  <span>{name}</span>
                  {k < 3 && <i className={i > k ? 'filled' : ''} />}
                </NavLink>
              )
            })}
          </nav>
          <div className="tools">
            <button
              className="glass keys"
              aria-label="Command palette"
              aria-keyshortcuts="Control+k Meta+k"
              onClick={() => show(true)}
            >
              <Search />
              <kbd>
                <Key />K
              </kbd>
            </button>
            <span
              className="offline glass"
              title={
                'OSV ' + dateLabel(ui.scan?.catalog.built_utc || m.health.data?.catalog.built_utc || '…')
              }
            >
              <Net />
              {m.health.error ? 'Unavailable' : s.settings.offline ? 'Offline' : 'Connecting'}
              <span>
                {' '}
                · OSV {dateLabel(ui.scan?.catalog.built_utc || m.health.data?.catalog.built_utc || '…')}
              </span>
            </span>
            <button aria-label="Toggle theme" className="icon glass" onClick={toggle}>
              <Mode />
            </button>
          </div>
        </header>
        <main
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            if (!i && !ui.drawer && !m.locked) drop(e)
          }}
          id="workspace"
          tabIndex={-1}
        >
          <div
            className="studio"
            onPointerDown={(e) => (drag.current = [e.clientX, performance.now()])}
            onPointerUp={(e) => {
              const dx = drag.current[0] - e.clientX
              const speed = Math.abs(dx) / Math.max(1, performance.now() - drag.current[1])
              if (i === 2 && Math.abs(dx) > 30) {
                const steps = speed > 0.85 && !reduced ? 2 : 1
                m.turn((m.slide + Math.sign(dx) * steps + kinds.length) % kinds.length)
              }
            }}
            onWheel={(e) => {
              if (i === 2 && performance.now() - wheel.current > 285) {
                m.turn((m.slide + ((e.deltaY || e.deltaX) > 0 ? 1 : 4)) % 5)
                wheel.current = performance.now()
              }
            }}
          >
            {flat ? (
              <AnimatePresence mode="popLayout">
                <motion.div
                  className="sceneLayer"
                  key={i}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.15 }}
                >
                  <Flat m={m} />
                </motion.div>
              </AnimatePresence>
            ) : (
              <Suspense fallback={<Flat m={m} />}>
                <World m={m} ready={ready} />
              </Suspense>
            )}
          </div>
          <div className="accessible" hidden={flat}>
            {i === 0
              ? m.nodes.map((n) => (
                  <button key={n.id} onClick={() => m.pick(n)}>
                    {n.name} {n.version}
                  </button>
                ))
              : i === 1
                ? s.candidates.map((c) => (
                    <button
                      key={c.id}
                      aria-pressed={m.ui.selected.includes(c.id)}
                      onClick={() => m.toggle(c.id)}
                    >
                      {c.label} {c.status}
                    </button>
                  ))
                : i === 2
                  ? kinds.map((k) => (
                      <button key={k} onClick={() => void m.download(k)}>
                        {formats[k]}
                      </button>
                    ))
                  : null}
          </div>
          <AnimatePresence mode="popLayout">
            <motion.h1
              className="screenTitle"
              key={i}
              initial={{ opacity: 0, y: reduced ? 0 : 6, filter: reduced ? 'none' : 'blur(6px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: reduced ? 0 : -6 }}
              transition={{ duration: 0.15 }}
            >
              {steps[i]}
            </motion.h1>
          </AnimatePresence>
          <Hud m={m} />
        </main>
        <Dock m={m} />
        {m.o.details && (
          <Sheet
            title={steps[i] + ' details'}
            close={() => {
              panel({ details: false })
            }}
          >
            <Suspense fallback={<Skeleton />}>
              <Page />
            </Suspense>
          </Sheet>
        )}
        {ui.drawer && <Tools />}
        {ui.toast && (
          <div className="notice" role="status">
            {ui.toast}
          </div>
        )}
        {palette && <Palette close={() => show(false)} toggle={toggle} />}
        <Toaster theme={night ? 'dark' : 'light'} position="bottom-center" offset={110} />
      </Tip.Provider>
    </MotionConfig>
  )
}

function Tools() {
  const s = useUI(),
    d = s.drawer
  const titles: Record<string, string> = {
    dependencies: 'Dependencies',
    chat: 'Ask Ultron X',
    progress: 'Job details',
    history: 'Scan history',
    detail: 'Finding evidence',
    coverage: 'Source coverage',
    comparison: 'Test evidence',
    preview: 'Report preview',
    reselect: 'Verify original project',
    demo: 'Try demo',
    scan: 'Start scan',
    legacy: 'Historical result',
  }
  return (
    <Sheet key={d} title={titles[d] || 'Review'} close={() => patch({ drawer: '' })}>
      <div className="live">
        {d === 'chat' ? (
          <Chat />
        ) : d === 'progress' ? (
          <Progress />
        ) : d === 'history' ? (
          <ScanHistory />
        ) : d === 'legacy' ? (
          <Raw data={s.legacy} />
        ) : ['scan', 'demo', 'reselect'].includes(d) ? (
          <Inputs />
        ) : !s.scan ? (
          'Select a project first.'
        ) : d === 'comparison' ? (
          <FixDetails />
        ) : d === 'dependencies' ? (
          <Inventory />
        ) : d === 'preview' ? (
          <ReportDetails />
        ) : (
          <Source />
        )}
      </div>
    </Sheet>
  )
}
