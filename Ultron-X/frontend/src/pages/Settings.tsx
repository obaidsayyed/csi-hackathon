import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api } from '../api'
import { problem, useUI } from '../store'
import { pretty } from '../logic'
import { Raw, useReadiness } from '../ui/shared'
export function Readiness() {
  const { health: h, sandbox: d, assistant: a } = useReadiness()
  return (
    <span className="readiness">
      {h.data
        ? 'Local · ' + h.data.catalog.records.toLocaleString('en-US') + ' records'
        : h.error
          ? 'Server unavailable'
          : 'Connecting…'}{' '}
      · Docker {d.data?.available ? 'ready' : d.isPending ? '…' : 'unavailable'} · Qwen{' '}
      {a.data?.model_listed ? 'listed' : a.isPending ? '…' : 'unavailable'}
    </span>
  )
}
import { Feeds } from '../ui/Intel'
export default function Settings({ panel }: { panel?: string } = {}) {
  const drawer = useUI((s) => panel || s.drawer)
  const { job, scan, source, notify } = useUI()
  const { health: h, sandbox: d, assistant: a } = useReadiness()
  const [loading, set] = useState(false)
  const query = useQueryClient()
  async function preload() {
    set(true)
    try {
      const t = performance.now()
      const r = await api<{ loaded: boolean; reason: string }>('/assistant/preload', {})
      query.setQueryData(
        ['preload'],
        (r.loaded ? 'Loaded' : pretty(r.reason)) +
          ' · ' +
          Math.round(performance.now() - t) +
          ' ms round trip',
      )
    } catch (e) {
      notify(problem(e))
    } finally {
      set(false)
    }
  }
  const info = h.data
  return (
    <div className="stack">
      {(!panel || panel === 'database') && (
        <>
          {' '}
          <Readiness />
          <button
            className="button"
            onClick={() => {
              void h.refetch()
              void d.refetch()
              void a.refetch()
            }}
          >
            Refresh diagnostics
          </button>
        </>
      )}
      {h.error && <p className="error">{problem(h.error)}</p>}
      {drawer === 'database' && info && (
        <section>
          <h2>{info.catalog.records.toLocaleString('en-US')} OSV records</h2>
          <p>Built {info.catalog.built_utc}</p>
          <p>Latest record {info.catalog.latest_record_modified}</p>
          <p>
            Local snapshot · imports use the offline backend tools. Old scans retain their original
            revision.
          </p>
          <Feeds catalog={info.catalog} />
          <Raw data={info.catalog} label="Catalog metadata" />
        </section>
      )}
      {drawer === 'sandbox' && (
        <section>
          <h2>Docker · {d.data?.image || 'Checking image'}</h2>
          {info?.sandbox_limits && (
            <p>
              Fixed limits · {info.sandbox_limits.cpu} CPU · {info.sandbox_limits.memory} MiB ·{' '}
              {info.sandbox_limits.timeout} s timeout
            </p>
          )}
          <p>
            {d.data?.available
              ? 'Linux image ready'
              : pretty(d.data?.reason || d.error?.message || 'Checking…')}
          </p>
          <p>
            Start Docker Desktop in Linux container mode with python:3.12-slim already loaded. Package
            availability and project tests depend on the selected revision.
          </p>
          <p>
            Only verify trusted projects. Docker runs disposable copies without network access. No tests
            run on the host.
          </p>
        </section>
      )}
      {drawer === 'engine' && info && (
        <section>
          <h2>Static analysis</h2>
          {info.knowledge && (
            <p>
              {info.knowledge.status === 'ready' ? (
                <>
                  Import names for {info.knowledge.packages} packages · {info.knowledge.conditions}{' '}
                  advisory review notes · {info.knowledge.direct_rules} additional direct call rules
                </>
              ) : (
                <>Extended evidence · {info.knowledge.status.replaceAll('_', ' ')}</>
              )}
            </p>
          )}
          <p>
            {info.catalogued_mappings} reviewed mappings · revision {info.mapping_revision}
          </p>
          <p>
            Python AST and NetworkX · {info.workers} workers · {info.max_upload_mb} MiB upload limit
          </p>
          {scan && (
            <>
              <p>{scan.analysis.coverage_note}</p>
              <Raw data={scan.analysis} />
            </>
          )}
        </section>
      )}
      {drawer === 'ai' && (
        <section>
          <h2>{a.data?.model || 'Local assistant'}</h2>
          <p>
            {a.data?.model_listed
              ? 'Model listed locally. Inference requires a separate request.'
              : pretty(a.data?.reason || a.error?.message || 'Checking…')}
          </p>
          <p>
            Explanations fall back to recorded facts when Ollama is unavailable. Models are never
            downloaded by Ultron X.
          </p>
          <button className="button" disabled={loading || !a.data?.model_listed} onClick={preload}>
            {loading ? 'Preloading…' : 'Preload Qwen'}
          </button>
          <p>{query.getQueryData<string>(['preload'])}</p>
        </section>
      )}
      {drawer === 'performance' && (
        <section>
          <h2>Worker measurements</h2>
          <p>
            Source ·{' '}
            {source?.duration_ms != null ? source.duration_ms + ' ms' : 'No completed measurement'}
          </p>
          {job?.id !== source?.id && (
            <p>Verification · {job?.duration_ms != null ? job.duration_ms + ' ms' : 'Pending'}</p>
          )}
          <p>
            These times exclude browser rendering and user input. See the testing guide for the full demo
            benchmark.
          </p>
          <button
            className="button"
            onClick={async () => {
              if (window.confirm('Clear analysis caches? Saved reviews remain available.'))
                try {
                  await api('/cache', undefined, 'DELETE')
                  notify('Analysis caches cleared')
                } catch (e) {
                  notify(problem(e))
                }
            }}
          >
            Clear analysis caches
          </button>
        </section>
      )}
      {(!panel || panel === 'database') && (
        <p>
          Ultron X {info?.version} · Local configuration is read-only here. Restart with the documented
          environment settings to change it.
        </p>
      )}
    </div>
  )
}
