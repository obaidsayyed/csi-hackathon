import { QueryClientProvider } from '@tanstack/react-query'
import {
  Component,
  lazy,
  Suspense,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, HashRouter, useLocation, useNavigate, Routes, Route } from 'react-router-dom'
import './base.css'
import tokens from './console/tokens.css?inline'
import chrome from './console/console.css?inline'
import Layout from './console/Layout'
import studio from './console/studio.css?inline'
import islands from './style.css?inline'
import { Honeycomb } from './Honeycomb'
import { closePanels } from './scene/model'
import { EmptyState, Skeleton } from './console/ui'
import { query, patch, usePrefs, recover, state, goal } from './store'
const WorldApp = lazy(() => import('./WorldApp'))
import themeTokens from './console/spatial-tokens.css?inline'
import spatial from './console/spatial.css?inline'
import integration from './console/integration.css?inline'
const studioCSS = tokens + chrome + themeTokens + spatial + studio + integration
const Router = import.meta.env.MODE === 'portable' ? HashRouter : BrowserRouter
class Recovery extends Component<{ children: ReactNode }> {
  state = { error: false }
  static getDerivedStateFromError() {
    return { error: true }
  }
  render() {
    return this.state.error ? (
      <EmptyState
        text="Ultron X could not load this project."
        action="Retry"
        retry={() => location.reload()}
      />
    ) : (
      this.props.children
    )
  }
}
function App() {
  const location = useLocation(),
    navigate = useNavigate()
  const world = /^\/world(?:\/|$)/.test(location.pathname)
  const { reduced } = usePrefs()
  const [shown, setShown] = useState(world)
  const [target, setTarget] = useState<boolean | null>(null)
  const previous = useRef(location)
  const pending = useRef<(() => void) | null>(null)
  useLayoutEffect(() => {
    if (shown) document.title = 'Ultron X · World'
  }, [shown])
  const ready = useCallback(() => {
    const resolve = pending.current
    if (!resolve) return
    pending.current = null
    requestAnimationFrame(() => requestAnimationFrame(resolve))
  }, [])
  // Freeze the old route until every cell is opaque, including on browser Back.
  useLayoutEffect(() => {
    if (shown === world) previous.current = location
    if (target !== null && world !== target) {
      pending.current?.()
      pending.current = null
      setTarget(null)
    } else if (world !== shown && target === null) {
      if (world) void Promise.all([import('./WorldApp'), import('./world/World')]).catch(() => {})
      setTarget(world)
    }
  }, [location, world, shown, target])
  const swap = useCallback(
    () =>
      new Promise<void>((resolve) => {
        const timeout = window.setTimeout(() => {
          pending.current = null
          resolve()
        }, 5000)
        pending.current = () => {
          clearTimeout(timeout)
          resolve()
        }
        closePanels()
        patch({
          drawer: '',
          map: false,
          toast: '',
          guided: world && location.pathname === '/world/' + goal(state()),
        })
        window.scrollTo(0, 0)
        setShown(world)
      }),
    [world, location.pathname],
  )
  const finish = useCallback(() => {
    setTarget(null)
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLElement>('.console-return, .world-link')
        ?.focus({ preventScroll: true }),
    )
  }, [])
  const step = location.pathname.split('/').pop() || 'dashboard'
  return (
    <>
      <style>{shown ? islands : studioCSS}</style>
      <div
        style={{ display: 'contents' }}
        ref={(node) => {
          if (node) node.inert = target !== null
        }}
      >
        <Routes location={world === shown ? location : previous.current}>
          <Route
            path="*"
            element={
              <Recovery key={String(shown)}>
                <Suspense fallback={<Skeleton />}>
                  {shown ? (
                    <WorldApp
                      switching={target !== null}
                      leave={() => navigate('/' + step)}
                      ready={ready}
                    />
                  ) : (
                    <Layout enter={() => navigate('/world/' + step)} ready={ready} />
                  )}
                </Suspense>
              </Recovery>
            }
          />
        </Routes>
      </div>
      {target !== null && <Honeycomb toWorld={target} reduced={reduced} swap={swap} finish={finish} />}
    </>
  )
}
recover()
history.scrollRestoration = 'manual'
createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={query}>
    <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <App />
    </Router>
  </QueryClientProvider>,
)
