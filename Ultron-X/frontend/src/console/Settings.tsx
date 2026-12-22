import { useState } from 'react'
import { Card, SegmentedControl } from './ui'
import Diagnostics from '../pages/Settings'
import { gpu, prefer, usePrefs } from '../store'
export const sections = [
  'Offline database',
  'Sandbox',
  'Reachability engine',
  'Local AI',
  'Performance',
  'Display',
]
export function SettingsPane({ index }: { index: number }) {
  const p = usePrefs()
  if (index !== 5)
    return (
      <div className="live">
        <Diagnostics panel={['database', 'sandbox', 'engine', 'ai', 'performance'][index]} />
      </div>
    )
  return (
    <div className="live stack">
      <h3>Appearance</h3>
      <SegmentedControl
        items={['System', 'Light', 'Dark']}
        value={p.theme}
        label="Appearance"
        change={(theme) => prefer({ theme })}
      />
      <label>
        <input
          type="checkbox"
          checked={p.flat}
          disabled={!gpu || p.reduced}
          onChange={(e) => prefer({ flat: e.target.checked })}
        />{' '}
        Reduce 3D
      </label>
      <label>
        <input
          type="checkbox"
          checked={p.reduce}
          onChange={(e) => prefer({ reduce: e.target.checked })}
        />{' '}
        Reduce motion
      </label>
      <p>
        {!gpu
          ? 'WebGL is unavailable.'
          : p.reduced
            ? 'Reduced motion uses static diagrams.'
            : 'Studio can use interactive 2D diagrams or the 3D canvas.'}
      </p>
    </div>
  )
}
export default function Settings() {
  const [tab, select] = useState(0)
  return (
    <>
      <div className="actions">
        {sections.map((label, i) => (
          <button className="btn" aria-pressed={i === tab} key={label} onClick={() => select(i)}>
            {label}
          </button>
        ))}
      </div>
      <Card>
        <SettingsPane index={tab} />
      </Card>
    </>
  )
}
