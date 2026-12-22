import { motion } from 'framer-motion'
import {
  ArrowRightToLine,
  Box,
  Check,
  CheckCircle2,
  FileText,
  HelpCircle,
  LockKeyhole,
  PackageX,
  ShieldCheck,
  TriangleAlert,
  XCircle,
} from 'lucide-react'
import { useRef } from 'react'
import { links, bars } from './network'
import { dim, limits, panel, sheetOffset, tileX, type Studio } from './model'
import { formats, hues, inventory } from './network'
function Materials() {
  return (
    <defs>
      {Object.entries({
        glass: ['#f6faff', '#cad2de', '#606e80', '#dae4ee'],
        core: ['#ecf7ff', '#389aff', '#004ab0', '#88c9ff'],
        reachable: ['#fff4ec', '#ff594c', '#b31810', '#ff8176'],
        no_path_found: ['#fff5dc', '#ffae18', '#b95a02', '#ffd780'],
        library: ['#f9fbff', '#a5adb8', '#4d5a69', '#bac7d4'],
        dark: ['#f5faff', '#828e9d', '#202630', '#8492a2'],
      }).map(([id, c]) => (
        <radialGradient key={id} id={id} cx=".41" cy=".34" fx=".28" fy=".18" r=".72">
          <stop stopColor={c[0]} />
          <stop offset=".36" stopColor={c[1]} />
          <stop offset=".77" stopColor={c[2]} />
          <stop offset="1" stopColor={c[3]} />
        </radialGradient>
      ))}
      <filter id="soft" x="-50%" width="200%" y="-200%" height="500%">
        <feGaussianBlur stdDeviation="16" />
      </filter>
    </defs>
  )
}
function Graph({ m }: { m: Studio }) {
  const {
      nodes,
      prefs: { night, reduced },
      selected,
    } = m,
    path = nodes.filter((n) => n.kind === 'input' || n.kind === 'module'),
    hit = path.length ? nodes.find((n) => n.kind === 'package' && n.f?.id === path[0].f?.id) : undefined
  const d = hit ? [...path, hit].map((p, i) => (i ? 'L' : 'M') + p.x + ',' + p.y).join(' ') : ''
  return (
    <motion.g
      animate={{
        scale: selected && !reduced ? 1.08 : 1,
        x: selected && !reduced ? (600 - selected.x) * 0.11 : 0,
        y: selected && !reduced ? (320 - selected.y) * 0.12 : 0,
      }}
      style={{ originX: '600px', originY: '320px' }}
      transition={{ duration: 0.46 }}
    >
      {links(nodes).map(({ child: p, parent: a }, i) => {
        return (
          <line
            key={i}
            x1={a.x}
            y1={a.y}
            x2={p.x}
            y2={p.y}
            stroke={night ? '#8191a6' : '#8794a3'}
            strokeWidth={p.direct ? 1.55 : 1.15}
            opacity={dim(p, m) ? 0.14 : 0.69}
          />
        )
      })}
      {hit && (
        <g opacity={dim(hit, m) ? 0.14 : 1}>
          <path d={d} stroke="#ff453a" fill="none" strokeWidth={3.5} strokeLinejoin="round" />
          {!reduced &&
            selected?.f?.id === hit.f?.id &&
            [0, 1, 2].map((i) => (
              <motion.circle
                key={selected?.name + '-' + i}
                r={4}
                fill="#ffdbcd"
                initial={{ cx: path[0].x, cy: path[0].y, opacity: 0 }}
                animate={{
                  cx: [...path, hit].map((n) => n.x),
                  cy: [...path, hit].map((n) => n.y),
                  opacity: [0, 1, 1, 1, 0],
                }}
                transition={{ duration: 1.3, ease: 'linear', delay: i * 0.12 }}
              />
            ))}
        </g>
      )}
      {nodes.map((p) => {
        const k = p.f?.reachability ?? 'library',
          root = p.kind === 'root',
          block = p.kind === 'input' || p.kind === 'module',
          high = p === selected || p.id === m.o.hover
        const r = p.r,
          Icon = block
            ? ArrowRightToLine
            : root
              ? Box
              : {
                  reachable: TriangleAlert,
                  unknown: HelpCircle,
                  no_path_found: ShieldCheck,
                  library: PackageX,
                }[k]
        return (
          <motion.g
            key={p.id}
            data-picked={p === selected}
            role="button"
            tabIndex={0}
            aria-label={p.name}
            style={{ cursor: 'pointer' }}
            initial={reduced ? false : { x: p.x, y: p.y, opacity: 0, scale: 0.7 }}
            animate={{ x: p.x, y: p.y, opacity: dim(p, m) ? 0.15 : 1, scale: high ? 1.12 : 1 }}
            transition={{ duration: reduced ? 0.15 : 0.36 }}
            onClick={() => m.pick(p)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                m.pick(p)
              }
            }}
            onPointerEnter={() => panel({ hover: p.id })}
            onPointerLeave={() => panel({ hover: '' })}
          >
            <title>
              {p.name} {p.version}
            </title>
            {(p === selected || (!block && p.f && k !== 'library')) && (
              <motion.circle
                initial={false}
                animate={{ r: r + 8 }}
                strokeWidth={k === 'unknown' ? 3 : 1.7}
                fill="none"
                strokeDasharray={k === 'unknown' ? '6 5' : undefined}
                stroke={p === selected ? 'var(--blue)' : hues[k]}
              />
            )}
            {block ? (
              <rect
                x={-r}
                y={-r}
                width={2 * r}
                height={2 * r}
                rx={8}
                fill="var(--surface)"
                stroke={hues.reachable}
                strokeWidth={2.2}
                transform={p.kind === 'input' ? '' : 'rotate(12)'}
              />
            ) : (
              <>
                <motion.circle
                  animate={{ r }}
                  initial={false}
                  fill={
                    p.f && k === 'unknown'
                      ? 'var(--bg)'
                      : 'url(#' + (root ? 'core' : p.f ? k : night ? 'dark' : 'glass') + ')'
                  }
                  stroke={night ? '#ffffff4a' : '#5365764a'}
                  strokeWidth={1.2}
                />
                {p.direct && !p.f && !root && (
                  <>
                    <circle r={r * 0.87} fill="none" stroke="#ffffff66" strokeWidth=".9" />
                    <path
                      d={
                        'M ' +
                        -0.69 * r +
                        ' ' +
                        -0.36 * r +
                        ' q ' +
                        0.18 * r +
                        ' ' +
                        -0.38 * r +
                        ' ' +
                        0.58 * r +
                        ' ' +
                        -0.4 * r
                      }
                      stroke="white"
                      opacity=".7"
                      fill="none"
                      strokeLinecap="round"
                      strokeWidth={r * 0.095}
                    />
                  </>
                )}
              </>
            )}
            {(root || p.kind === 'input' || (p.f && !block)) && (
              <Icon
                x={-r * 0.47}
                y={-r * 0.47}
                width={r * 0.94}
                height={r * 0.94}
                color={
                  block
                    ? 'var(--bad)'
                    : k === 'unknown' && p.f
                      ? 'var(--ink)'
                      : k === 'no_path_found'
                        ? '#512800'
                        : 'white'
                }
              />
            )}
            {(high || root || p.kind === 'input' || (p.kind === 'package' && p.f)) && (
              <text
                className="nodeText"
                textAnchor={p.kind === 'input' ? 'start' : 'middle'}
                x={p.kind === 'input' ? -38 : 0}
                y={p.y < 300 ? -r - 20 : r + 27}
              >
                {p.name.slice(0, 20)}
                {p.matches.length > 1 && p.kind === 'package' ? ' · ' + p.matches.length : ''}
              </text>
            )}
          </motion.g>
        )
      })}
    </motion.g>
  )
}
function Tiles({ m }: { m: Studio }) {
  const x = useRef(0)
  return (
    <>
      <ellipse cx="600" cy="454" rx="417" ry="89" fill="url(#glass)" stroke="#8695a8" strokeWidth="2" />
      <ellipse
        cx="600"
        cy="438"
        rx="417"
        ry="91"
        fill="var(--sub)"
        stroke="var(--shine)"
        strokeWidth={3}
      />
      {m.combo?.recommended && (
        <ellipse cx="600" cy="438" rx="333" ry="63" fill="none" stroke="var(--blue)" strokeWidth={2} />
      )}
      {m.ui.running && (
        <path d="M180 440a420 410 0 0 1 840 0" fill="#78a5f118" stroke="var(--blue)" strokeWidth={2} />
      )}
      {m.s.candidates.map((c, i) => {
        const on = m.ui.selected.includes(c.id),
          status = c.status,
          bad = status === 'failed',
          Icon = bad ? XCircle : status === 'passed' ? CheckCircle2 : HelpCircle
        return (
          <motion.g
            key={c.id}
            tabIndex={0}
            role="button"
            aria-label={c.id + ' ' + c.label + ' ' + c.record.status}
            aria-pressed={on}
            onKeyDown={(e) => {
              if (e.key === 'Enter') m.toggle(c.id)
            }}
            onPointerDown={(e) => {
              x.current = e.clientX
              e.currentTarget.setPointerCapture(e.pointerId)
            }}
            onPointerUp={(e) => {
              if (Math.abs(e.clientX - x.current) > 18) m.toggle(c.id)
            }}
            onClick={(e) => {
              if (Math.abs(e.clientX - x.current) <= 18) m.toggle(c.id)
            }}
            style={{ cursor: 'grab' }}
            initial={false}
            animate={{ x: 600 + tileX(i, m), y: on ? 309 : 263, rotate: bad ? 9 : on ? 0 : -5 }}
            transition={{ duration: m.prefs.reduced ? 0.15 : 0.5 }}
          >
            <rect x={-91} y={-106} width={196} height={246} rx={30} fill="url(#glass)" />
            <rect
              x={-98}
              y={-119}
              width={196}
              height={246}
              rx={30}
              fill="var(--surface)"
              stroke={on ? 'var(--blue)' : 'var(--line)'}
              strokeWidth={2.5}
            />
            <rect x={-61} y={106} width={122} height={6} rx={3} fill={hues[status]} />
            <Icon x={-27} y={-82} width={54} height={54} color={hues[status]} />
            <text y={22} textAnchor="middle" fontSize={25} fontWeight={600}>
              {c.label.length > 15 ? c.id : c.label}
            </text>
            <text y={61} fontSize={18} textAnchor="middle">
              {c.record.status ?? 'Planned'}
            </text>
          </motion.g>
        )
      })}
    </>
  )
}
function Papers({ m }: { m: Studio }) {
  const start = useRef(0)
  return (
    <g onPointerDown={(e) => (start.current = e.clientX)}>
      <rect x="111" y="462" width="978" height="21" rx="10" fill="url(#glass)" />
      {formats
        .map((k, i) => ({ i, k, d: sheetOffset(i, m) }))
        .sort((a, b) => Math.abs(b.d) - Math.abs(a.d))
        .map(({ k, d }) => {
          const done = m.states[k] === 'done',
            active = m.states[k] === 'loading',
            err = m.states[k] === 'error'
          return (
            <motion.g
              key={k}
              role="button"
              aria-label={'Download ' + k.toUpperCase()}
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void m.download(k)
              }}
              style={{ cursor: 'pointer' }}
              onClick={(e) => {
                if (Math.abs(e.clientX - start.current) < 24) void m.download(k)
              }}
              initial={false}
              animate={{
                x: 600 + d * 195,
                y: done ? 512 : 316 + Math.abs(d) * 12,
                scale: done ? 0.27 : 1.12 - 0.11 * Math.abs(d),
                rotate: d * 4,
              }}
              transition={{ duration: m.prefs.reduced ? 0.15 : 0.38 }}
              whileHover={m.prefs.reduced ? undefined : { y: done ? 512 : 280 }}
            >
              <rect x={-112} y={-136} width={224} height={282} rx={20} fill="url(#glass)" />
              <rect
                x={-112}
                y={-141}
                width={224}
                height={282}
                rx={20}
                fill="var(--surface)"
                stroke={active || !d ? 'var(--blue)' : 'var(--line)'}
                strokeWidth={2}
              />
              {active && (
                <motion.rect
                  x={-96}
                  y={129}
                  height={4}
                  initial={{ width: 0 }}
                  animate={{ width: 192 }}
                  transition={{ duration: m.prefs.reduced ? 0 : 0.38 }}
                  fill="var(--blue)"
                />
              )}
              {done ? (
                <Check x={-58} y={-58} style={{ height: 116, width: 116 }} color="var(--good)" />
              ) : (
                <>
                  <FileText x={-83} y={-109} width={26} height={26} color="var(--link)" />
                  <text x={-46} y={-88} fontSize={20} fontWeight={600}>
                    {err ? 'Retry' : k.toUpperCase()}
                  </text>
                  <g transform="translate(-84 -47) scale(.76)">
                    {k === 'sbom'
                      ? inventory(m.out).map((n, j) => (
                          <rect
                            key={j}
                            x={n.x0}
                            y={n.y0}
                            width={n.x1 - n.x0}
                            height={n.y1 - n.y0}
                            fill={n.data.value > 1 ? 'var(--amber)' : 'var(--blue)'}
                            opacity={0.4 + (j % 3) * 0.22}
                            rx={2}
                          />
                        ))
                      : k === 'pdf'
                        ? bars(m.out).map((bar, j) => (
                            <rect
                              key={j}
                              x={j * 66 + 12}
                              y={110 - bar.height}
                              width={48}
                              height={bar.height}
                              fill={bar.color}
                              rx={4}
                            />
                          ))
                        : k === 'vex'
                          ? m.out.findings.slice(0, 6).map((f, i) => (
                              <text key={f.id} x={0} y={12 + i * 18} fontSize={12}>
                                {f.advisoryId.slice(0, 26)}
                              </text>
                            ))
                          : Array.from({ length: 9 }, (_, j) => (
                              <rect
                                key={j}
                                x={(j % 3) * 12}
                                y={j * 13}
                                width={190 - ((j * 15) % 91)}
                                height={7}
                                rx={2}
                                fill="var(--secondary)"
                                opacity=".6"
                              />
                            ))}
                  </g>
                  {[0, 1, 2].map((j) => (
                    <rect
                      key={j}
                      x="-82"
                      y={67 + j * 14}
                      width={160 - j * 22}
                      height={5}
                      rx="2"
                      fill="var(--track)"
                    />
                  ))}
                </>
              )}
            </motion.g>
          )
        })}
    </g>
  )
}
function Device({ m }: { m: Studio }) {
  const s = m.s.settings
  return (
    <g transform="translate(600 313)">
      <ellipse cy="148" rx="328" ry="77" fill="url(#dark)" />
      <ellipse cy="130" rx="328" ry="77" stroke="var(--shine)" strokeWidth="3" fill="url(#glass)" />
      <ellipse
        cy="132"
        rx="298"
        ry="62"
        fill="none"
        stroke={s.offline ? 'var(--blue)' : 'var(--warn)'}
        strokeWidth={6}
        strokeDasharray={s.offline ? undefined : '240 92'}
      />
      <path
        d="M-174 -148L-92 -213H219L156 -148V141L-174 141Z M156 -148L219 -213V70L156 141"
        fill="url(#glass)"
        stroke="var(--secondary)"
        strokeWidth="2"
      />
      <rect
        x="-175"
        y="-149"
        width="332"
        height="295"
        rx="28"
        fill="var(--surface)"
        stroke="var(--shine)"
        strokeWidth="4"
      />
      <LockKeyhole x={-42} y={-132} width={57} height={57} color="var(--secondary)" />
      {limits.map(([k, , , max], i) => (
        <g key={k} transform={'translate(' + (i * 91 - 104) + ' 0)'}>
          <rect x="-24" y="-60" width="48" height="176" rx="22" fill="var(--track)" />
          <motion.rect
            initial={false}
            x="-20"
            width="40"
            rx="17"
            animate={{ height: (168 * s[k]) / max, y: 112 - (168 * s[k]) / max }}
            fill="var(--blue)"
          />
        </g>
      ))}
    </g>
  )
}
export default function Flat({ m }: { m: Studio }) {
  const View = [Graph, Tiles, Papers, Device][m.step]
  return (
    <svg
      className="flatScene"
      viewBox={m.prefs.small && m.step === 3 ? '180 80 840 530' : '0 0 1200 640'}
      aria-label={
        ['Dependency constellation', 'Change stack', 'Evidence archive', 'Sandbox device'][m.step]
      }
    >
      <Materials />
      <ellipse
        cx={600}
        cy={m.step === 0 ? 586 : 510}
        rx={375}
        ry={24}
        fill="#09121f"
        opacity={m.prefs.night ? 0.44 : 0.13}
        filter="url(#soft)"
      />
      <View m={m} />
    </svg>
  )
}
