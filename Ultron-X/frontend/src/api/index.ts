import type { Input, Job, ReportKind } from '../types'
import { terminal } from '../logic'
const base = '/api/v1'
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}
const hints: Record<number, string> = {
  403: 'Open the UI from the local server.',
  404: 'Refresh history or choose another record.',
  409: 'Refresh the review and check its context.',
  411: 'Resubmit using the local app.',
  413: 'Choose a smaller project.',
  415: 'Select a ZIP or supported manifest.',
  422: 'Check your selection.',
  429: 'The queue is full. Retry shortly.',
}
export async function request(
  path: string,
  body?: unknown,
  method = body === undefined ? 'GET' : 'POST',
) {
  const form = body instanceof FormData
  const r = await fetch(base + path, {
    method,
    redirect: 'error',
    cache: 'no-store',
    headers: form || body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: form ? body : JSON.stringify(body),
  }).catch(() => {
    throw new Error('Cannot reach Ultron X. Check the local server and retry.')
  })
  if (!r.ok) {
    const detail = (await r.json().catch(() => ({}))).detail
    const msg = Array.isArray(detail) ? detail.map((d) => d.msg).join(' ') : detail
    throw new ApiError(
      r.status,
      [r.status, msg || r.statusText, hints[r.status]].filter(Boolean).join(' '),
    )
  }
  return r
}
export async function api<T>(path: string, body?: unknown, method?: string): Promise<T> {
  return (await request(path, body, method)).json()
}
export const scanPath = (id: string) => '/scans/' + encodeURIComponent(id)
export const link = (v?: string) => (v ? '?verification_id=' + encodeURIComponent(v) : '')
export function submit(input: Input, sid?: string, strategy = 'balanced') {
  const path = sid ? scanPath(sid) + '/verify' : '/scans'
  const query = sid ? '?strategy=' + encodeURIComponent(strategy) : ''
  if ('folder' in input) return api<Job>(path + '/folder' + query, input)
  const body = new FormData()
  body.append('file', input, input.name)
  return api<Job>(path + query, body)
}
export const samples = [
  '01-pinned',
  '02-transitive',
  '03-unresolved',
  '04-alternate',
  '05-context',
  '06-source-change',
  '07-remediation',
  '08-regression',
]
export async function sample(name: string) {
  if (!samples.includes(name)) throw Error('Unknown sample')
  return new File([await (await request('/samples/' + name)).blob()], name + '.zip', {
    type: 'application/zip',
  })
}
export const formats: Record<ReportKind, string> = {
  pdf: 'Summary PDF',
  json: 'Review JSON',
  sarif: 'SARIF',
  sbom: 'SBOM',
  vex: 'VEX',
  bundle: 'All five (ZIP)',
}
export async function report(sid: string, kind: ReportKind, vid?: string) {
  const r = await request(scanPath(sid) + '/reports/' + kind + link(vid))
  return {
    blob: await r.blob(),
    filename:
      r.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1] || 'Ultron-X-' + kind,
  }
}
// Job event payloads are partial updates. Only a terminal event authorises a result fetch.
export function observe(initial: Job, onChange: (j: Job) => void, onFailure: (e: Error) => void) {
  let last = 0,
    job = initial,
    closed = false,
    source: EventSource | undefined,
    timer: number,
    retries = 0
  const path = scanPath(job.id)
  function close() {
    closed = true
    source?.close()
    clearTimeout(timer)
  }
  function accept(next: Partial<Job>) {
    if (closed) return
    job = { ...job, ...next }
    if (terminal(job)) close()
    onChange(job)
  }
  async function poll() {
    try {
      const current = await api<Job>(path)
      if (closed) return
      accept(current)
      if (!closed) timer = window.setTimeout(poll, 550)
    } catch (e) {
      if (!closed) {
        close()
        onFailure(e as Error)
      }
    }
  }
  function open() {
    if (!window.EventSource) {
      void poll()
      return
    }
    const stream = (source = new EventSource(base + path + '/events?after=' + last))
    stream.addEventListener('scan', (ev) => {
      const msg = ev as MessageEvent
      const seq = Number(msg.lastEventId)
      if (seq <= last || source !== stream) return
      last = seq
      accept(JSON.parse(msg.data))
    })
    stream.onerror = () => {
      stream.close()
      if (closed || source !== stream) return
      timer = window.setTimeout(++retries > 1 ? poll : open, 300)
    }
  }
  open()
  return close
}
