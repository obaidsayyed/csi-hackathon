import { active, patch, useUI } from '../store'
import type { Catalog, Finding, Strategy } from '../types'
export const percent = (n?: number | null) => (n == null ? 'Unavailable' : (100 * n).toFixed(3) + '%')
export function Intel({ f }: { f: Finding }) {
  const t = f.threat
  if (!t) return <p>No threat data for this historical scan.</p>
  return (
    <div className="intel">
      <h3>Threat intelligence</h3>
      <p>
        <b>CISA KEV · {t.kev.replace('_', ' ')}</b> · {t.kev_date || 'undated'}
      </p>
      {t.listed.map((id) => {
        const k = f.context?.[id]?.kev
        return (
          <p key={id}>
            {id} · Added {k?.date_added || 'unknown'} · Ransomware use {k?.ransomware || 'unknown'}
            <br />
            {k?.action}
          </p>
        )
      })}
      <p>
        <b>FIRST EPSS · {percent(t.epss)}</b> · {t.epss_date || 'undated'}
      </p>
      {t.epss != null && (
        <p>
          {t.epss_cve} · Percentile{' '}
          {t.percentile != null ? (100 * t.percentile).toFixed(2) : 'unavailable'}
          {t.cve_count > 1 ? ' · Highest of ' + t.scored_aliases + ' scored aliases' : ''}. Global 30-day
          estimate from the score date, not a prediction for this project.{' '}
          {!t.current_at_scan && 'Outside the scoring window at scan time.'}
        </p>
      )}
      {!t.cve_count && <p>No CVE alias available for matching.</p>}
      {t.cve_count > 1 && (
        <details>
          <summary>All recorded aliases</summary>
          <pre>{JSON.stringify(f.context, null, 2)}</pre>
        </details>
      )}
    </div>
  )
}
export function Feeds({ catalog }: { catalog: Catalog }) {
  return (
    <div className="intel">
      {['kev', 'epss'].map((k) => {
        const f = catalog.feeds?.find((x) => x.type === k)
        const days = f?.published ? Math.floor((Date.now() - Date.parse(f.published)) / 86400000) : null
        return (
          <p key={k}>
            <b>{k === 'kev' ? 'CISA KEV' : 'FIRST EPSS'}</b> ·{' '}
            {f
              ? (f.records?.toLocaleString('en-US') || 'Unknown count') +
                ' records · ' +
                (f.published?.slice(0, 10) || 'undated')
              : 'Unavailable'}
            {days != null &&
              ' · ' + (days < 0 ? 'Check system date' : days + (days === 1 ? ' day old' : ' days old'))}
            {days != null && days >= 30 && ' · Refresh recommended'}
          </p>
        )
      })}
      <small>
        Snapshots are local. Missing scores are unknown. See backend/docs/DATA.md to refresh.
      </small>
    </div>
  )
}
export function StrategyChoice() {
  const s = useUI()
  const policy = {
    balanced: 'Urgent fixes first, then twice the number resolved minus the number of packages changed.',
    minimum:
      'Urgent fixes first, then fewer package changes. Without urgent fixes, maximise total coverage first.',
    coverage: 'Resolve the most findings, then prefer more urgent fixes and fewer changes.',
  }
  return (
    <div className="intel">
      <label>
        Ranking for next verification{' '}
        <select
          aria-label="Fix ranking"
          disabled={active(s)}
          value={s.strategy}
          onChange={(e) => patch({ strategy: e.target.value as Strategy })}
        >
          <option value="balanced">Balanced</option>
          <option value="minimum">Minimum change</option>
          <option value="coverage">Maximum coverage</option>
        </select>
      </label>
      <p>{policy[s.strategy]}</p>
      {s.verification && s.strategy !== (s.verification.strategy || 'minimum') && (
        <p>Verify again to use this strategy. The displayed result retains its recorded strategy.</p>
      )}
    </div>
  )
}
