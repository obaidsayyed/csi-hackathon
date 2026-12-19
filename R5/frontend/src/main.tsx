import { createRoot } from 'react-dom/client'
import { lazy, Suspense, useState, useEffect, Component, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { AnimatePresence, motion, MotionConfig } from 'framer-motion'
import '@fontsource/vt323/latin-400.css'
import '@fontsource/press-start-2p/latin-400.css'
import './style.css'
import { query, patch, useUI, recover, active, openList, demo, cancel } from './store'
import { useBridgeNavigation } from './world/useBridgeNavigation'
import { order, tabs, names, number } from './world/islands'
import { Drawer, Download, Loading, menus, Hearts, Raw, useReadiness } from './ui/shared'
import { Signs } from './ui/signs'
import { Guide, Inputs, Pick, Chat, Progress, drop } from './ui/Guide'
import Dashboard, { History } from './pages/Dashboard'
import Fixes from './pages/Fixes'
import Reports, { Inventory } from './pages/Reports'
import Settings, { Readiness } from './pages/Settings'
const World = lazy(() => import('./world/World'))
const narrow = window.matchMedia('(max-width: 920px), (max-height: 565px)')
function supportsGL() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    return !!gl
  } catch {
    return false
  }
}
class SceneGuard extends Component<{ onFail: () => void; children: ReactNode }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch() {
    this.props.onFail()
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}
function Content() {
  const s = useUI(),
    d = s.drawer
  if (d === 'chat') return <Chat />
  if (['demo', 'scan', 'reselect'].includes(d)) return <Inputs />
  if (d === 'history') return <History />
  if (d === 'progress') return <Progress />
  if (d === 'legacy') return <Raw data={s.legacy} label="Legacy result" />
  if (d in menus.settings) return <Settings />
  if (!s.scan)
    return (
      <div className="stack">
        <p>Complete a source scan to inspect this evidence.</p>
        <Pick />
      </div>
    )
  if (d === 'tree' || d === 'sbom') return <Inventory />
  if (d in menus.fixes) return <Fixes />
  if (d in menus.reports) return <Reports />
  return <Dashboard />
}
function App() {
  const s = useUI(),
    { show, drawer, map, toast, scan } = s
  const [small, resize] = useState(narrow.matches),
    [gl, setGL] = useState(supportsGL)
  const compact = small || !gl
  const { health } = useReadiness()
  useEffect(() => {
    if (compact && map) patch({ map: false })
  }, [compact, map])
  useEffect(() => {
    const update = () => resize(narrow.matches)
    narrow.addEventListener('change', update)
    return () => narrow.removeEventListener('change', update)
  }, [])
  const { flight, go, skip, destination: id, reduced } = useBridgeNavigation(compact)
  const index = order.indexOf(id)
  const links = <Signs id={id} go={go} map={false} list />
  const home = id === 'dashboard'
  const actions = (
    <>
      {home && !scan ? (
        <Pick />
      ) : id === 'reports' && scan ? (
        <>
          <button className="button" onClick={() => show('summary')}>
            Summary
          </button>
          <button className="button" onClick={() => show('preview')}>
            Preview
          </button>
          <Download kind="pdf" />
          <Download kind="bundle" />
        </>
      ) : (
        Object.entries(menus[id])
          .slice(0, home ? 3 : 5)
          .map(([k, v]) => (
            <button
              className={'button ' + (k === Object.keys(menus[id])[0] ? 'primary' : '')}
              key={k}
              onClick={() => (k === 'findings' ? openList() : show(k))}
            >
              {v}
              {k === 'findings' && scan ? ' (' + scan.summary.version_matches + ')' : ''}
            </button>
          ))
      )}
      {home && (
        <button className="button" onClick={() => show('history')}>
          Scan history
        </button>
      )}
      <button className="button" onClick={() => show('chat')}>
        Ask R5
      </button>
    </>
  )
  return (
    <main
      className={compact ? 'compact' : ''}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        if (!drawer) drop(e)
      }}
    >
      <Routes>
        <Route path="/" element={<Navigate replace to="/dashboard" />} />
        {order.map((p) => (
          <Route key={p} path={'/' + p} element={null} />
        ))}
        <Route path="*" element={<Navigate replace to="/dashboard" />} />
      </Routes>
      {!compact && (
        <div className="scene">
          <SceneGuard onFail={() => setGL(false)}>
            <Suspense fallback={<Loading />}>
              <World id={id} map={map} flight={flight} reduced={reduced} />
            </Suspense>
          </SceneGuard>
        </div>
      )}
      <header className="mast">
        <h1 className="wood">
          <span>Ultron </span> &amp; X
        </h1>
        <nav aria-label="Travel between islands">
          {tabs.map((t, i) => (
            <button
              aria-label={t}
              className="wood"
              aria-current={id === order[i] ? 'page' : undefined}
              key={t}
              onClick={() => go(order[i])}
            >
              {t}
            </button>
          ))}
        </nav>
      </header>
      <AnimatePresence mode="wait">
        {!flight && (
          <motion.div
            className="overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.13 }}
            key={id + String(map)}
          >
            {!compact ? (
              <>
                <Signs id={id} go={go} map={map} />
                <button className="button map" onClick={() => patch({ map: !map, guided: false })}>
                  {map ? 'Return' : 'World map'}
                </button>
              </>
            ) : (
              <section className="mobile">
                <h2>
                  {number(id)} · {names[index]}
                </h2>
                {home && <Hearts />}
                {!gl && !small && <p>WebGL unavailable · compact view</p>}
              </section>
            )}
            {(!map || compact) && (
              <>
                <div className="dock">
                  <Guide />
                  <div className="bar wood">{actions}</div>
                </div>
                {compact && (
                  <section className="mobile">
                    <h3>Island hotspots</h3>
                    <div className="flex flex-col gap-3 mt-4">{links}</div>
                  </section>
                )}
                {home && s.sampleName && (
                  <button
                    aria-label="Reset demo"
                    className="reset"
                    disabled={active(s)}
                    onClick={() => demo(s.sampleName!)}
                  >
                    ↺ Reset demo
                  </button>
                )}
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
      {flight && (
        <div className="travel wood" role="status">
          Travelling to {names[index]}{' '}
          <button className="button" onClick={skip}>
            Skip animation
          </button>{' '}
          {s.scan && (
            <button
              className="button"
              onClick={() => {
                skip()
                show(s.verification ? 'summary' : 'findings')
              }}
            >
              Results
            </button>
          )}{' '}
          <button className="button" onClick={() => show('progress')}>
            Job details
          </button>{' '}
          {s.job && ['queued', 'running'].includes(s.job.status) && (
            <button className="button" onClick={cancel}>
              Cancel job
            </button>
          )}
        </div>
      )}
      <footer>
        <button onClick={() => go('settings')}>
          <b>{health.data?.offline ? '● Offline' : 'R5'}</b>{' '}
          {s.stage === 'idle' ? 'Local review' : <Readiness />} · OSV{' '}
          {(scan?.catalog || health.data?.catalog)?.built_utc.slice(0, 10) || '…'}
        </button>
      </footer>
      <AnimatePresence>
        {drawer && (
          <Drawer id={id} links={links}>
            <Content key={drawer} />
          </Drawer>
        )}
      </AnimatePresence>
      {toast && !drawer && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </main>
  )
}
recover()
createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={query}>
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <MotionConfig reducedMotion="user">
        <App />
      </MotionConfig>
    </BrowserRouter>
  </QueryClientProvider>,
)
