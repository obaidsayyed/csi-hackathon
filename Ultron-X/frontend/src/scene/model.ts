import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { create } from 'zustand'
import { failed, save } from '../console/ui'
import { useData } from '../console/data'
import { active, patch, usePrefs, useUI } from '../store'
import { useReadiness } from '../ui/shared'
import { formats, matchesFilter, network, type Point, type SheetKind } from './network'
const clear = {
  details: false,
  config: -1,
  context: false,
  node: '',
  hover: '',
  confirm: false,
  filter: '',
  page: 0,
}
export const overlay = create(() => clear)
export const panel = overlay.setState
export const closePanels = () => panel(clear)
export const limits = [
  ['cpu', 'CPU', 0, 8, 1, 'core'],
  ['memory', 'Memory', 0, 8192, 512, 'MiB'],
  ['timeout', 'Timeout', 0, 300, 10, 's'],
] as const
export function useStudio(step: number) {
  const route = useLocation(),
    navigate = useNavigate()
  const data = useData(),
    live = useUI(),
    prefs = usePrefs(),
    o = overlay()
  const [slide, turn] = useState(2)
  const [states, set] = useState<Record<string, string>>({})
  const timers = useRef<Record<string, number>>({})
  const { health, sandbox, assistant } = useReadiness()
  const locked = active(live)
  const nodes = useMemo(
    () => network(data, live.scan?.edges ?? [], live.focus, o.filter),
    [data, live.scan, live.focus, o.filter],
  )
  const plans = live.verification?.candidates ?? live.plan?.candidates ?? []
  const recommended = live.verification?.recommendation?.candidate_id
  const combo =
    plans.find((c) => c.id === live.selectedPlan) ?? plans.find((c) => c.id === recommended) ?? plans[0]
  const index = combo ? plans.indexOf(combo) : 0
  const offset = Math.floor(index / 3) * 3
  const candidates = plans.slice(offset, offset + 3).map((c) => ({
    id: c.id,
    label: c.changes.map((x) => x.package).join(' + ') || c.id,
    record: c,
    status:
      c.status === 'verified'
        ? ('passed' as const)
        : c.status === 'rejected'
          ? ('failed' as const)
          : ('unverified' as const),
  }))
  const s = {
    ...data,
    candidates,
    settings: {
      offline: health.data?.offline,
      cpu: health.data?.sandbox_limits?.cpu ?? 0,
      memory: health.data?.sandbox_limits?.memory ?? 0,
      timeout: health.data?.sandbox_limits?.timeout ?? 0,
    },
  }
  const ui = {
    ...live,
    selected: combo ? [combo.id] : [],
    running: live.stage === 'verifying',
    filter: o.filter || 'All',
  }
  const slots = nodes.filter((n) => n.kind === 'package' && n.f).map((n) => n.id)
  const selected = nodes.find((n) => n.id === o.node)
  function pick(n: Point) {
    panel({ node: n.id, context: false })
    if (n.f) patch({ focus: n.f.id })
  }
  function toggle(id: string) {
    if (!locked) patch({ selectedPlan: id })
  }
  useEffect(() => {
    closePanels()
  }, [live.sid, step])
  useEffect(() => {
    if (step === 1 && route.state?.confirm) {
      panel({ confirm: true })
      navigate(route.pathname, { replace: true, state: null })
    }
  }, [step, route, navigate])
  useEffect(() => {
    set({})
    const handles = timers.current
    return () => Object.values(handles).forEach(clearTimeout)
  }, [live.review])
  async function download(k: SheetKind | 'zip') {
    const list = k === 'zip' ? formats : [k]
    if (list.some((key) => states[key] === 'loading')) return
    function mark(value: string) {
      set((p) => ({ ...p, ...Object.fromEntries(list.map((key) => [key, value])) }))
    }
    list.forEach((key) => clearTimeout(timers.current[key]))
    mark('loading')
    try {
      await save(k === 'zip' ? 'bundle' : k)
      mark('done')
      list.forEach((key) => {
        timers.current[key] = window.setTimeout(() => set((p) => ({ ...p, [key]: 'idle' })), 2300)
      })
    } catch (err) {
      mark('error')
      failed(err)
    }
  }
  return {
    step,
    ui,
    s,
    out: data,
    plans,
    combo: combo ? { ...combo, recommended: combo.id === recommended } : undefined,
    offset,
    o,
    prefs,
    health,
    sandbox,
    assistant,
    slots,
    locked,
    nodes,
    selected,
    pick,
    toggle,
    slide,
    turn,
    states,
    download,
  }
}
export type Studio = ReturnType<typeof useStudio>
export const dim = (p: Point, m: Studio) =>
  p.kind !== 'root' && !!m.o.filter && !p.matches.some((f) => matchesFilter(f, m.o.filter))
export function sheetOffset(i: number, m: Studio) {
  return ((i - m.slide + 7) % 5) - 2
}
export function tileX(i: number, m: Studio) {
  const n = m.s.candidates.length
  if (n === 1) return 0
  const active = m.s.candidates.findIndex((c) => c.id === m.combo?.id)
  if (i === active) return 0
  return (i < active ? (active === 2 && i === 1 ? 1 : -1) : active === 0 && i === 1 ? -1 : 1) * 303
}
