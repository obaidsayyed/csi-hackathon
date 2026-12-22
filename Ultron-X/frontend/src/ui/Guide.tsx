import { useRef, useState, type DragEvent } from 'react'
import { StrategyChoice } from './Intel'
import { samples } from '../api'
import { collectDrop, pack } from '../api/folder'
import {
  active,
  advance,
  answer,
  archive,
  ask,
  cancel,
  demo,
  openFinding,
  patch,
  problem,
  restore,
  start,
  useUI,
  verify,
} from '../store'
import { pretty, stepNames, terminal } from '../logic'
import { Raw } from './shared'
import { Readiness } from '../pages/Settings'
import type { Context, Input } from '../types'

export function Pick({ reselect = false, consent = false }: { reselect?: boolean; consent?: boolean }) {
  const s = useUI(),
    file = useRef<HTMLInputElement | null>(null),
    folder = useRef<HTMLInputElement | null>(null)
  const disabled = active(s)
  async function submit(get: () => Promise<Input>) {
    if (disabled) return
    if (!reselect) return start(get, consent)
    try {
      const data = await get()
      await verify(data)
    } catch (e) {
      s.notify(problem(e))
    }
  }
  return (
    <>
      <input
        hidden
        type="file"
        aria-label="ZIP input"
        accept={reselect ? '.zip' : '.zip,.txt,.in,.toml,.lock,.json'}
        ref={file}
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) {
            if (consent && !f.name.toLowerCase().endsWith('.zip')) {
              s.notify('A standalone manifest supports static review only.')
              return
            }
            void submit(async () => f)
          }
        }}
      />
      <input
        hidden
        type="file"
        aria-label="Folder input"
        multiple
        ref={(el) => {
          el?.setAttribute('webkitdirectory', '')
          folder.current = el
        }}
        onChange={(e) => {
          const files = Array.from(e.target.files || [])
          e.target.value = ''
          if (files.length) void submit(() => pack(files))
        }}
      />
      <button className="button primary" disabled={disabled} onClick={() => file.current?.click()}>
        {reselect ? 'Verify same ZIP' : 'Upload ZIP'}
      </button>
      <button className="button" disabled={disabled} onClick={() => folder.current?.click()}>
        {reselect ? 'Verify same folder' : 'Choose folder'}
      </button>
      {!reselect && (
        <button className="button" disabled={disabled} onClick={() => s.show('demo')}>
          Try demo
        </button>
      )}
    </>
  )
}
export function drop(e: DragEvent, consent = false) {
  e.preventDefault()
  e.stopPropagation()
  const entry = e.dataTransfer.items[0]?.webkitGetAsEntry?.(),
    file = e.dataTransfer.files[0]
  if (e.dataTransfer.items.length !== 1)
    return useUI.getState().notify('Drop one ZIP or folder at a time.')
  if (entry?.isDirectory) void start(async () => pack(await collectDrop(entry)), consent)
  else if (file) void start(async () => file, consent)
}
export function Inputs() {
  const s = useUI(),
    [consent, set] = useState(false),
    [folder, path] = useState('')
  const reselect = s.drawer === 'reselect'
  if (s.drawer === 'demo')
    return (
      <div className="stack">
        <h2>Review a bundled project</h2>
        <StrategyChoice />
        <p>Each run submits the original sample to the local scanner. Existing scans stay in history.</p>
        <button
          className="button primary"
          disabled={active(s)}
          onClick={() => demo('07-remediation', true)}
        >
          Full demo · 07 with Docker
        </button>
        <p>
          The full demo runs the bundled tests on disposable copies after your context choices. All
          options below start with a static scan.
        </p>
        {samples.map((n) => (
          <button key={n} className="button" disabled={active(s)} onClick={() => demo(n)}>
            {n}
          </button>
        ))}
      </div>
    )
  return (
    <div className="stack">
      <h2>{reselect ? 'Select the original revision for Docker testing' : 'Start a local review'}</h2>
      <p>
        {reselect
          ? 'Select the same ZIP or folder again. This explicitly requests verification on a trusted project.'
          : 'Choose a ZIP, supported Python manifest or folder. Static scans do not execute project code.'}
      </p>
      {!reselect && (
        <>
          <StrategyChoice />
          <label className="choice">
            <input type="checkbox" checked={consent} onChange={(e) => set(e.target.checked)} /> Also run
            tests in Docker after context review. I trust this project.
          </label>
        </>
      )}
      <div
        className="drop"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          if (!reselect) drop(e, consent)
          else {
            e.preventDefault()
            e.stopPropagation()
          }
        }}
      >
        {!reselect && <p>Drop one ZIP or folder here</p>}
        <div className="row">
          <Pick reselect={reselect} consent={consent} />
        </div>
      </div>
      <p>
        Remove private data first. Browser folders become local ZIPs of up to 32 MiB. Common
        environments, caches and credential files are excluded. ZIPs are submitted as supplied.
      </p>
      <details>
        <summary>Use a configured backend folder</summary>
        <label>
          Relative to the configured project root
          <input value={folder} placeholder="my-project" onChange={(e) => path(e.target.value)} />
        </label>
        <button
          className="button"
          disabled={active(s) || !folder.trim()}
          onClick={() => (reselect ? verify({ folder }) : start(async () => ({ folder }), consent))}
        >
          {reselect ? 'Verify trusted folder' : 'Scan relative folder'}
        </button>
      </details>
    </div>
  )
}
export function Choices({ q, mini = false }: { q: Context; mini?: boolean }) {
  const s = useUI()
  return (
    <div className={mini ? 'compactChoices' : 'stack'}>
      {Object.entries(q.questions).map(([key, field]) => (
        <label key={key}>
          {field.prompt} {field.condition}
          <select
            aria-label={field.prompt}
            disabled={active(s)}
            value={q.answers[key] || ''}
            onChange={(e) => answer(q.finding_id, { [key]: e.target.value })}
          >
            <option value="" disabled>
              Choose…
            </option>
            {field.choices.map((c) => (
              <option value={c} key={c}>
                {pretty(c)}
              </option>
            ))}
          </select>
        </label>
      ))}
    </div>
  )
}
export function Progress() {
  const s = useUI(),
    j = s.job
  return (
    <div className="stack">
      <h2>{j?.name || 'Preparing project'}</h2>
      {j && (
        <>
          <p>
            {stepNames[j.stage] || pretty(j.stage)} · {j.percent}%
          </p>
          <progress max={100} value={j.percent} />
          {!terminal(j) && (
            <button className="button" onClick={cancel}>
              Cancel job
            </button>
          )}
        </>
      )}
      {s.error && <p className="error">{s.error}</p>}
      {s.logs.length > 0 && <pre>{s.logs.join('\n')}</pre>}
      {s.preview.length > 0 && (
        <>
          <h3>Provisional version matches</h3>
          {s.preview.map((m, i) => (
            <p key={i}>
              {m.package} {m.version} · {m.advisory_id} · {m.scope}
            </p>
          ))}
        </>
      )}
    </div>
  )
}
export function Guide() {
  const s = useUI(),
    { job: j, scan, stage, show, verification: v } = s
  const q = s.questions[s.index],
    running = j && !terminal(j)
  const standalone = s.input instanceof File && !s.input.name.toLowerCase().endsWith('.zip')
  const activeQuestion = stage === 'questions' && q && s.guided
  return (
    <div className={'speech ' + (activeQuestion ? 'question' : '')}>
      <div className="say">
        <button className="speaker" title="Ask the reviewer" onClick={() => show('chat')}>
          Ultron X
        </button>
        <div className="line" role="status">
          {stage === 'idle' && (
            <>
              Choose a Python project to review. <Readiness />
            </>
          )}
          {(stage === 'scanning' || stage === 'verifying') && (
            <>
              {j
                ? (stepNames[j.stage] || pretty(j.stage)) +
                  ' ' +
                  (j.summary?.candidate || '') +
                  ' · ' +
                  j.percent +
                  '%'
                : 'Preparing local files…'}{' '}
              {j?.summary?.matches != null && ' · ' + j.summary.matches + ' provisional'}
              {j && <progress max="100" value={j.percent} />}
            </>
          )}
          {stage === 'error' && <span className="error">{s.error}</span>}
          {stage === 'legacy' && 'Legacy inventory. Rescan for source evidence.'}
          {stage === 'questions' && q && (
            <>
              {scan?.summary.version_matches} {scan?.summary.version_matches === 1 ? 'match' : 'matches'}{' '}
              · {q.package} · {q.advisory_id} · <b>{q.priority}</b> · {s.index + 1}/{s.questions.length}
            </>
          )}
          {stage === 'choice' && scan && (
            <>
              {scan.summary.version_matches} {scan.summary.version_matches === 1 ? 'match' : 'matches'} ·{' '}
              {scan.summary.unresolved} unresolved.{' '}
              {s.notice ||
                (standalone
                  ? 'Manifest only. Scan a project ZIP for verification.'
                  : s.planError
                    ? 'Plan unavailable. Check the workshop for details.'
                    : 'Run tests on a trusted copy or go straight to reports.')}
            </>
          )}
          {stage === 'archive' && scan && (
            <>
              {scan.summary.version_matches} original matches ·{' '}
              {v
                ? v.recommendation
                  ? 'Selected ' +
                    v.recommendation.candidate_id +
                    ' · ' +
                    v.recommendation.remaining.length +
                    ' remaining in the tested copy'
                  : 'Unverified · ' + pretty(v.blockers[0] || 'no qualifying plan')
                : 'Source review only'}{' '}
              ·{' '}
              {s.preparing
                ? 'Preparing reports'
                : s.exportError
                  ? 'Report error'
                  : s.bundle
                    ? 'Reports ready'
                    : 'Archive'}
            </>
          )}
        </div>
      </div>
      {activeQuestion && (
        <>
          <Choices q={q} mini />
          {s.feedback && <p className="feedback">{s.feedback}</p>}
        </>
      )}
      <div className="row">
        {running && (
          <>
            <button className="link" onClick={() => show('progress')}>
              Job details
            </button>
            <button className="link" onClick={cancel}>
              Cancel job
            </button>
          </>
        )}
        {stage === 'error' && s.sid && (
          <button className="link" onClick={() => restore(s.sid!, s.vid, s.sampleName)}>
            Reload record
          </button>
        )}
        {stage === 'error' && scan && (
          <button className="link" onClick={() => restore(s.sid!, undefined, s.sampleName, 'choice')}>
            Return to source
          </button>
        )}
        {stage === 'legacy' && (
          <button className="link" onClick={() => show('legacy')}>
            View original record
          </button>
        )}
        {activeQuestion && (
          <>
            <button className="link" onClick={() => openFinding(q.finding_id)}>
              Evidence
            </button>
            <button className="link" onClick={() => patch({ guided: false })}>
              Explore
            </button>
            <button className="link" disabled={active(s)} onClick={() => advance(true)}>
              {s.consent ? 'Skip to Docker' : s.questions.length === 1 ? 'Skip' : 'Skip remaining'}
            </button>
            <button className="button primary" disabled={active(s)} onClick={() => advance()}>
              {s.index + 1 < s.questions.length
                ? 'Next finding'
                : s.consent
                  ? 'Continue to Docker'
                  : 'Continue'}
            </button>
          </>
        )}
        {stage === 'choice' && s.guided && (
          <>
            <button className="button" onClick={archive}>
              Skip verification
            </button>
            <button className="link" onClick={() => show('candidates')}>
              Ranking
            </button>
            <button
              className="button primary"
              disabled={active(s) || standalone || !!s.planError}
              onClick={() => verify()}
            >
              Verify in Docker
            </button>
          </>
        )}
        {stage === 'archive' && s.guided && (
          <button className="link" onClick={() => show('summary')}>
            Review outcome
          </button>
        )}
        {!s.guided && stage !== 'idle' && (
          <button className="button primary" onClick={() => patch({ guided: true, map: false })}>
            Resume guided review
          </button>
        )}
      </div>
    </div>
  )
}
export function Chat() {
  const s = useUI(),
    [text, set] = useState(''),
    [fast, toggle] = useState(false)
  if (!s.scan)
    return (
      <>
        <h2>Ask Ultron X</h2>
        <p>Scan a project to ask about its evidence.</p>
        <Readiness />
      </>
    )
  const fs = s.scan.findings
  return (
    <div className="stack">
      <h2>Ask about this review</h2>
      <p>
        Answers use recorded evidence. Each question uses the selected finding and current comparison.
        Change assumptions in Deployment context.
      </p>
      {fs.length > 0 && (
        <label>
          Finding
          <select
            value={s.focus || ''}
            disabled={s.asking}
            onChange={(e) => patch({ focus: e.target.value })}
          >
            {fs.map((f) => (
              <option key={f.finding_id} value={f.finding_id}>
                {f.package} {f.version} · {f.advisory_id} · {f.scope}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="row">
        {Object.entries({
          priority: 'Why this priority?',
          path: 'Where is it called?',
          verification: 'What was tested?',
          action: 'What remains?',
        }).map(([focus, q]) => (
          <button className="button" disabled={s.asking} key={focus} onClick={() => ask(q, focus, fast)}>
            {q}
          </button>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (text.trim() && !s.asking) {
            void ask(text.trim(), 'auto', fast)
            set('')
          }
        }}
      >
        <label>
          Ask about priority, path, inputs, tests or next steps
          <input
            maxLength={400}
            value={text}
            onChange={(e) => set(e.target.value)}
            placeholder="Why was this plan selected?"
          />
        </label>
        <div className="row">
          <label>
            <input type="checkbox" checked={fast} onChange={(e) => toggle(e.target.checked)} />{' '}
            Deterministic only
          </label>
          <button className="button primary" disabled={s.asking || !text.trim()}>
            Ask
          </button>
        </div>
      </form>
      {s.asking && <p role="status">Reading local evidence…</p>}
      {s.askedError && <p className="error">{s.askedError}</p>}
      {[...s.messages].reverse().map(({ question, reply: r, label }, i) => (
        <section className="evidence" key={s.messages.length - i}>
          <h3>{question}</h3>
          <p>
            {label} · {r.engine} {r.model || pretty(r.reason || '')}
          </p>
          <p>{r.text}</p>
          {r.next_question && <p>Open question · {r.next_question.prompt}</p>}
          {r.evidence != null && <Raw data={r.evidence} />}
        </section>
      ))}
    </div>
  )
}
