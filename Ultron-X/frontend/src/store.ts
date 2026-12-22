import { create } from 'zustand'
import { QueryClient } from '@tanstack/react-query'
import { api, ApiError, link, observe, report, sample, scanPath, submit } from './api'
import { terminal } from './logic'
import type {
  Answers,
  Context,
  Explanation,
  Input,
  Island,
  Job,
  Match,
  Plan,
  Review,
  Scan,
  Verification,
  Strategy,
} from './types'
export const query = new QueryClient({
  defaultOptions: {
    queries: { networkMode: 'always', retry: false, staleTime: 10000, refetchOnWindowFocus: false },
  },
})
type Stage = 'idle' | 'scanning' | 'questions' | 'choice' | 'verifying' | 'archive' | 'error' | 'legacy'
export interface Message {
  question: string
  reply: Explanation
  label: string
}
interface Session {
  selectedPlan: string
  scope: string[]

  stage: Stage
  sid?: string
  vid?: string
  source?: Job
  job?: Job
  scan?: Scan
  verification?: Verification
  review?: Review
  plan?: Plan
  planError?: string
  legacy?: unknown
  input?: Input
  sampleName?: string
  questions: Context[]
  index: number
  feedback: string
  preview: Match[]
  logs: string[]
  error: string
  notice: string
  focus?: string
  category: string
  messages: Message[]
  asking: boolean
  askedError: string
  busy: boolean
  consent: boolean
  bundle?: { blob: Blob; filename: string }
  preparing: boolean
  exportError: string
}
interface UI extends Session {
  strategy: Strategy
  exportTick: number
  drawer: string
  show: (key: string) => void
  toast: string
  notify: (s: string) => void
  map: boolean
  arrived: Island
  guided: boolean
}
const blank: Session = {
  selectedPlan: '',
  scope: [],

  stage: 'idle',
  sid: undefined,
  vid: undefined,
  source: undefined,
  job: undefined,
  scan: undefined,
  verification: undefined,
  review: undefined,
  plan: undefined,
  planError: undefined,
  legacy: undefined,
  input: undefined,
  sampleName: undefined,
  questions: [],
  index: 0,
  feedback: '',
  preview: [],
  logs: [],
  error: '',
  notice: '',
  focus: undefined,
  category: '',
  messages: [],
  asking: false,
  askedError: '',
  busy: false,
  consent: false,
  bundle: undefined,
  preparing: false,
  exportError: '',
}
let timer: number
export const useUI = create<UI>((set) => ({
  ...blank,
  strategy: 'balanced',
  exportTick: 0,
  drawer: '',
  map: false,
  arrived: 'dashboard',
  guided: true,
  toast: '',
  show: (drawer) => set({ drawer, map: false }),
  notify: (toast) => {
    set({ toast })
    clearTimeout(timer)
    timer = window.setTimeout(() => set({ toast: '' }), 4500)
  },
}))
export const patch = useUI.setState
export const state = useUI.getState
export const active = (s: Session) => s.busy || !!(s.job && !terminal(s.job) && !s.error)
export function goal(s: Session): Island {
  if (s.stage === 'archive') return 'reports'
  if (s.stage === 'verifying' || (s.stage === 'error' && s.vid)) return 'fixes'
  return 'dashboard'
}
const storage = 'r5.selection.1'
let generation = 0,
  stop: (() => void) | undefined
function reset() {
  stop?.()
  generation++
  query.removeQueries({
    predicate: (q) => ['review', 'preview', 'history'].includes(String(q.queryKey[0])),
  })
  patch({ ...blank, drawer: '', map: false, toast: '', guided: true })
  try {
    sessionStorage.removeItem(storage)
  } catch {
    /* storage is optional */
  }
  return generation
}
function save() {
  const { sid, vid, sampleName, stage, strategy, focus } = state()
  if (sid)
    try {
      sessionStorage.setItem(storage, JSON.stringify({ sid, vid, sampleName, stage, strategy, focus }))
    } catch {
      /* private windows */
    }
}
export function problem(e: unknown) {
  return e instanceof Error ? e.message : String(e)
}
function fail(g: number, e: unknown) {
  if (g !== generation) return
  patch({ stage: 'error', error: problem(e), busy: false, consent: false })
  save()
}
export function checkConflict(e: unknown) {
  if (e instanceof ApiError && e.status === 409 && state().vid && state().verification) {
    const { sid, input, sampleName } = state()
    if (!sid) return
    const g = ++generation
    patch({
      vid: undefined,
      verification: undefined,
      review: undefined,
      bundle: undefined,
      stage: 'choice',
      notice:
        'Context changed elsewhere. The previous comparison is historical. Verify again for current evidence.',
      busy: true,
      job: state().source,
      messages: [],
      asking: false,
      preparing: false,
      focus: undefined,
      input,
      sampleName,
    })
    save()
    void loadScan(g, sid)
      .then(() => {
        if (g === generation) patch({ busy: false })
      })
      .catch((err) => fail(g, err))
  }
}
export function openFinding(id: string) {
  patch({ focus: id, drawer: 'detail', map: false })
}
export function openList(category = '') {
  patch({ category, drawer: 'findings', map: false })
}
export async function start(input: () => Promise<Input>, consent = false, sampleName?: string) {
  if (active(state())) return
  const g = reset()
  patch({ busy: true, stage: 'scanning', consent, sampleName })
  try {
    const data = await input()
    if (g !== generation) return
    if (!('folder' in data) && !data.name.toLowerCase().endsWith('.zip')) patch({ consent: false })
    const source = await submit(data)
    if (g !== generation) return
    patch({ sid: source.id, input: data, source, busy: false, job: source })
    save()
    watch(g, source)
  } catch (e) {
    fail(g, e)
  }
}
export function demo(name: string, consent = false) {
  return start(() => sample(name), consent, name)
}
function watch(g: number, initial: Job) {
  stop?.()
  if (terminal(initial)) {
    void finish(g, initial)
    return
  }
  stop = observe(
    initial,
    (j) => {
      if (g !== generation) return
      const { logs, preview } = state()
      patch({
        job: j,
        preview: [...preview, ...(j.summary?.version_preview || [])].slice(0, 25),
        logs: [
          ...logs,
          j.percent + '% · ' + j.stage.replaceAll('_', ' ') + ' ' + (j.summary?.candidate || ''),
        ].slice(-100),
      })
      if (terminal(j)) void finish(g, j)
    },
    (e) => fail(g, e),
  )
}
async function finish(g: number, j: Job) {
  if (g !== generation) return
  patch({ job: j, busy: true })
  void query.invalidateQueries({ queryKey: ['history'] })
  if (j.status !== 'completed') {
    fail(g, j.error || 'Job ' + j.status)
    return
  }
  try {
    if (state().vid) await loadComparison(g, j.id)
    else {
      patch({ source: j })
      await loadScan(g, j.id)
      if (g !== generation || state().legacy) return
      patch({ busy: false, stage: state().questions.length ? 'questions' : 'choice' })
      save()
      if (!state().questions.length && state().consent) void verify()
    }
  } catch (e) {
    fail(g, e)
  }
}
async function loadScan(g: number, sid: string) {
  const path = scanPath(sid)
  const scan = await api<Scan>(path + '/result')
  if (g !== generation) return
  if (!scan.analysis) {
    patch({ stage: 'legacy', legacy: scan, busy: false })
    return
  }
  const [questions, review] = await Promise.all([
    api<Context[]>(path + '/questions'),
    api<Review>(path + '/review?limit=30'),
  ])
  if (g !== generation) return
  patch({
    scan,
    questions,
    review,
    focus: state().focus || questions[0]?.finding_id || review.findings[0]?.finding_id,
    plan: undefined,
    planError: undefined,
  })
  api<Plan>(path + '/plan')
    .then((plan) => {
      if (g === generation && state().review?.updated_utc === review.updated_utc) patch({ plan })
    })
    .catch((e) => {
      if (g === generation && state().review?.updated_utc === review.updated_utc)
        patch({ planError: problem(e) })
    })
}
async function loadComparison(g: number, vid: string, restored = false) {
  const sid = state().sid!
  const verification = await api<Verification>(scanPath(vid) + '/result')
  if (g !== generation) return
  if (verification.kind !== 'verification' || verification.source_scan_id !== sid)
    throw Error('Unrelated verification record.')
  try {
    const review = await api<Review>(scanPath(sid) + '/review' + link(vid))
    if (g !== generation) return
    patch({
      review,
      verification,
      strategy: verification.strategy || 'minimum',
      busy: false,
      stage: 'archive',
      consent: false,
    })
    save()
    if (!restored) void prepare()
  } catch (e) {
    if (g !== generation) return
    if (!(e instanceof ApiError && e.status === 409)) throw e
    patch({
      stage: 'choice',
      notice: 'Historical comparison only. ' + e.message,
      vid: undefined,
      job: state().source,
      consent: false,
    })
    await loadScan(g, sid)
    if (g !== generation) return
    patch({ busy: false })
    save()
  }
}
export async function prepare() {
  const { sid, review, preparing } = state()
  if (!sid || !review || preparing) return
  const g = generation
  patch({ preparing: true, exportError: '' })
  try {
    const bundle = await report(sid, 'bundle', review.verification_id || undefined)
    if (g === generation && review === state().review) patch({ bundle })
  } catch (e) {
    if (g === generation) {
      checkConflict(e)
      patch({ exportError: problem(e) })
    }
  } finally {
    if (g === generation) patch({ preparing: false })
  }
}
export function archive() {
  if (!state().scan || active(state())) return
  patch({
    stage: 'archive',
    vid: state().review?.verification_id || undefined,
    guided: true,
    consent: false,
    drawer: '',
    map: false,
    feedback: '',
    error: '',
  })
  save()
  void prepare()
}
export async function verify(input?: Input) {
  const { sid, sampleName, scan, review, strategy } = state()
  if (!sid || !scan || active(state())) return
  if (!input && !state().input && !sampleName) {
    state().show('reselect')
    return
  }
  const g = ++generation
  patch({
    guided: true,
    drawer: '',
    map: false,
    stage: 'verifying',
    review: review?.verification_id ? undefined : review,
    busy: true,
    consent: false,
    error: '',
    notice: '',
    feedback: '',
    vid: undefined,
    job: undefined,
    verification: undefined,
    bundle: undefined,
    preparing: false,
    exportError: '',
    logs: [],
    messages: [],
    asking: false,
    askedError: '',
  })
  save()
  try {
    if (review?.verification_id) {
      const unlinked = await api<Review>(scanPath(sid) + '/review')
      if (g !== generation) return
      if (unlinked.updated_utc !== review.updated_utc) {
        await loadScan(g, sid)
        if (g === generation)
          patch({
            stage: 'choice',
            busy: false,
            notice: 'Source context changed. Review it before verifying again.',
          })
        return
      }
      patch({ review: unlinked })
    }
    const data = input || state().input || (sampleName ? await sample(sampleName) : null)
    if (!data) {
      patch({ busy: false, stage: 'choice', drawer: 'reselect' })
      return
    }
    if (g !== generation) return
    const job = await submit(data, sid, strategy)
    if (g !== generation) return
    patch({ input: data, job, vid: job.id, busy: false, preview: [] })
    save()
    watch(g, job)
  } catch (e) {
    fail(g, e)
  }
}
export async function cancel() {
  const { job, notify } = state()
  if (!job || terminal(job)) return
  try {
    await api(scanPath(job.id) + '/cancel', {})
    notify('Cancellation requested')
  } catch (e) {
    notify(problem(e))
  }
}
export async function answer(id: string, answers: Answers) {
  const s = state()
  if (!s.sid || active(s)) return
  const g = ++generation
  patch({ busy: true, asking: false, askedError: '', feedback: '', error: '', preparing: false })
  try {
    const result = await api<{
      previous_priority: string
      priority: string
      assessment: { rationale: { text: string }[] }
    }>(scanPath(s.sid) + '/findings/' + encodeURIComponent(id) + '/context', { answers })
    if (g !== generation) return
    const feedback =
      result.previous_priority +
      ' → ' +
      result.priority +
      ' · ' +
      result.assessment.rationale.at(-1)?.text
    patch({
      vid: undefined,
      verification: undefined,
      review: undefined,
      bundle: undefined,
      exportError: '',
      job: s.source,
      plan: undefined,
      focus: id,
      feedback,
      messages: [],
      stage: s.stage === 'questions' ? 'questions' : 'choice',
      notice: s.vid
        ? 'Context changed. Previous tests are historical. Verify again for a current comparison.'
        : '',
    })
    save()
    await loadScan(g, s.sid)
    if (g === generation) patch({ busy: false })
  } catch (e) {
    if (g === generation) {
      if (!state().review) fail(g, e)
      else {
        patch({ busy: false })
        s.notify(problem(e))
      }
    }
  }
}
export function advance(all = false) {
  const s = state()
  if (active(s)) return
  const index = s.index + 1
  if (!all && index < s.questions.length) {
    patch({ index, focus: s.questions[index].finding_id, feedback: '' })
    return
  }
  patch({ stage: 'choice', drawer: '', feedback: '' })
  save()
  if (s.consent) void verify()
}
export async function restore(sid: string, vid?: string, sampleName?: string, stage?: Stage) {
  if (active(state())) return
  const g = reset()
  patch({ sid, vid, sampleName, busy: true, guided: false, stage: 'scanning' })
  try {
    const source = await api<Job>(scanPath(sid))
    if (g !== generation) return
    patch({ source, job: source })
    if (source.status !== 'completed') {
      save()
      watch(g, source)
      return
    }
    await loadScan(g, sid)
    if (g !== generation || state().legacy) return
    if (vid) {
      const job = await api<Job>(scanPath(vid))
      if (g !== generation) return
      patch({ job, stage: 'verifying', busy: false })
      if (job.status === 'completed') await loadComparison(g, vid, true)
      else watch(g, job)
    } else
      patch({
        stage:
          stage === 'archive'
            ? 'archive'
            : state().questions.length && stage !== 'choice'
              ? 'questions'
              : 'choice',
        busy: false,
      })
    if (g === generation) save()
  } catch (e) {
    if (g === generation && state().scan && vid) {
      patch({ vid: undefined, stage: 'choice', notice: problem(e), busy: false })
      save()
    } else fail(g, e)
  }
}
export function recover() {
  try {
    const { sid, vid, sampleName, stage, strategy, focus } = JSON.parse(
      sessionStorage.getItem(storage) || '{}',
    )
    if (/^[a-f0-9]{32}$/.test(sid)) {
      if (['balanced', 'minimum', 'coverage'].includes(strategy)) patch({ strategy })
      void restore(sid, vid, sampleName, stage).then(() => {
        const s = state()
        if (s.sid === sid && s.scan?.findings.some((f) => f.finding_id === focus)) {
          patch({
            focus,
            index: Math.max(
              0,
              s.questions.findIndex((q) => q.finding_id === focus),
            ),
          })
          save()
        }
      })
    }
  } catch {
    /* no persisted selection */
  }
}
export async function ask(question: string, focus = 'auto', deterministic = false) {
  const { sid, focus: id, asking, scan } = state()
  if (!sid || asking || !scan) return
  const g = generation,
    review = state().review
  const f = scan.findings.find((f) => f.finding_id === id)
  if (f && focus === 'auto') {
    const words = new Set(
      question
        .toLowerCase()
        .split(/[^a-z0-9_.-]+/)
        .map((w) => w.replace(/\.+$/, '')),
    )
    const ids = [...words].filter((w) => /^(cve|ghsa|pysec)-/.test(w))
    const mentions = scan.findings.filter((row) =>
      ids.length
        ? row.identifiers.some((i) => ids.includes(i.toLowerCase()))
        : words.has(row.package.toLowerCase()),
    )
    if ((ids.length || mentions.length) && !mentions.includes(f)) {
      patch({
        askedError:
          'That reference does not match the selected finding. Choose its package and scope above.',
      })
      return
    }
    if (
      !/epss|kev|priorit|why|risk|sever|input|test|plan|verif|reach|call|path|where|source|assum|control|extern|staff|fix|upgrade|recommend|baseline|candidate|change|remain|regress|impact|overview|explain|deploy|action|next|advisory|what is|tell me about|how|docker|vulnerab/i.test(
        question,
      )
    ) {
      patch({
        askedError:
          'I can explain the selected finding, call path, priority, inputs, verification or next action. Choose a topic above.',
      })
      return
    }
  }
  patch({ asking: true, askedError: '' })
  try {
    const reply = await api<Explanation>(scanPath(sid) + '/explain', {
      question,
      focus,
      finding_id: id,
      verification_id: review?.verification_id || undefined,
      mode: deterministic ? 'deterministic' : 'auto',
    })
    if (g !== generation || state().review !== review || state().focus !== id) return
    patch({
      messages: [
        ...state().messages,
        { question, reply, label: f ? f.package + ' · ' + f.advisory_id + ' · ' + f.scope : 'Coverage' },
      ],
    })
  } catch (e) {
    if (g === generation) {
      checkConflict(e)
      patch({ askedError: problem(e) })
    }
  } finally {
    if (g === generation) patch({ asking: false })
  }
}
export function clearSelection() {
  if (!active(state())) reset()
}

import { useSyncExternalStore } from 'react'
import { persist } from 'zustand/middleware'
export function useMedia(q: string) {
  const m = matchMedia(q)
  return useSyncExternalStore(
    (cb) => {
      m.addEventListener('change', cb)
      return () => m.removeEventListener('change', cb)
    },
    () => m.matches,
  )
}
function graphics() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    if (!gl) return 0
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    const name = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : ''
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return /swiftshader|llvmpipe|software|Mali-4|Adreno.*3\d\d/i.test(name) ||
      navigator.hardwareConcurrency <= 2
      ? 1
      : 2
  } catch {
    return 0
  }
}
export const gpu = graphics()
export const display = create<{ theme: string; flat: boolean; reduce: boolean }>()(
  persist(() => ({ theme: 'System', flat: gpu < 2, reduce: false as boolean }), {
    name: 'r5-spatial-display',
  }),
)
export const prefer = display.setState
export function usePrefs() {
  const d = display(),
    dark = useMedia('(prefers-color-scheme:dark)'),
    sys = useMedia('(prefers-reduced-motion:reduce)'),
    small = useMedia('(max-width:899px)')
  return {
    ...d,
    night: d.theme === 'Dark' || (d.theme === 'System' && dark),
    small,
    reduced: sys || d.reduce,
    flat: d.flat || !gpu || sys || d.reduce,
  }
}

useUI.subscribe((s, prev) => {
  if (s.sid && (s.focus !== prev.focus || s.strategy !== prev.strategy)) save()
})
