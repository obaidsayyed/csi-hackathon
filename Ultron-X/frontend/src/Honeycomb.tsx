import { useLayoutEffect, useRef } from 'react'
import { Boxes } from 'lucide-react'

type Props = { toWorld: boolean; reduced: boolean; swap: () => Promise<void>; finish: () => void }
const clamp = (x: number) => Math.max(0, Math.min(x, 1))
const smooth = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x))
const steps = 48
const side = 96
const root3 = Math.sqrt(3)

// Each column of this sprite sheet is a phase of the same cell. The tiny
// squares lock together, then the six edges settle around a faceted centre.
function tiles(warm: boolean) {
  const atlas = document.createElement('canvas')
  atlas.width = side * steps
  atlas.height = side * 3
  const ctx = atlas.getContext('2d')!
  const edge = warm ? [255, 193, 108] : [114, 196, 255]
  for (let frame = 1; frame <= steps; frame++) {
    const u = frame / steps
    const merge = smooth((u - 0.23) / 0.48)
    const light = 1 - smooth((u - 0.55) / 0.45)
    const border = [133, 172, 212].map((v, i) => Math.round(v + (edge[i] - v) * light)).join(',')
    for (let shade = 0; shade < 3; shade++) {
      ctx.save()
      ctx.translate((frame - 0.5) * side, (shade + 0.5) * side)
      if (u < 0.71) {
        for (let i = -3; i <= 3; i++)
          for (let j = -3; j <= 3; j++) {
            if (Math.abs(i) + Math.abs(j) / root3 > 3.75) continue
            const seed = (Math.cos(45 * i + 71 * j + shade) + 1) / 2
            const p = smooth((u - 0.27 * seed) / 0.26)
            if (!p) continue
            const size = (10 + seed * 2) * p
            const pitch = 12.3 - merge * 3
            ctx.fillStyle = seed > 0.73 ? 'rgb(' + border + ')' : seed > 0.28 ? '#344967' : '#192838'
            ctx.globalAlpha = (1 - merge) * p
            ctx.fillRect(i * pitch - size / 2, j * pitch - size / 2, size, size)
          }
      }
      if (merge > 0) {
        ctx.globalAlpha = merge
        const r = 45.6 * merge
        const points = Array.from({ length: 6 }, (_, k) => [
          Math.cos((k * Math.PI) / 3) * r,
          Math.sin((k * Math.PI) / 3) * r,
        ])
        ctx.beginPath()
        for (const [x, y] of points) ctx.lineTo(x, y)
        ctx.closePath()
        ctx.fillStyle = ['#15243a', '#192a41', '#1d2e45'][shade]
        ctx.fill()
        ctx.save()
        ctx.clip()
        ctx.fillStyle = 'rgba(' + border + ',' + (0.045 + light * 0.43) + ')'
        ctx.fillRect(-r, -r, 2 * r, 2 * r)
        ctx.beginPath()
        ctx.moveTo(0, 0)
        for (const i of [0, 1, 2]) ctx.lineTo(points[i][0], points[i][1])
        ctx.fillStyle = 'rgba(0,4,19,.16)'
        ctx.fill()
        ctx.beginPath()
        ctx.moveTo(0, 0)
        for (const i of [2, 3, 4]) ctx.lineTo(points[i][0], points[i][1])
        ctx.fillStyle = 'rgba(255,255,255,.035)'
        ctx.fill()
        ctx.restore()
        ctx.beginPath()
        for (const [x, y] of points) ctx.lineTo(x * 0.935, y * 0.935)
        ctx.closePath()
        ctx.strokeStyle = 'rgba(' + border + ',' + (0.19 + light * 0.81) + ')'
        ctx.lineWidth = 1.45 + light * 2.2
        ctx.stroke()
      }
      ctx.restore()
    }
  }
  return atlas
}
function lattice(canvas: HTMLCanvasElement, toWorld: boolean) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const blue = tiles(false),
    gold = tiles(true)
  const cells: { x: number; y: number; start: number; shade: number }[] = []
  let width = 0,
    height = 0,
    size = 0
  return (progress: number, opening: boolean) => {
    if (width !== innerWidth || height !== innerHeight) {
      width = innerWidth
      height = innerHeight
      const dpr = Math.min(devicePixelRatio || 1, 1.5)
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const r = Math.max(10, Math.sqrt((width * height) / 2850))
      const pitch = r * root3
      size = (r * side) / 43
      cells.length = 0
      const originX = Math.min(width * 0.32, 148),
        originY = 40
      const max = Math.hypot(width - originX, height - originY)
      for (let col = 0; col * 1.5 * r < width + r; col++) {
        for (let row = -1; row * pitch < height + pitch; row++) {
          const x = col * 1.5 * r,
            y = (row + 0.5 * (col % 2)) * pitch
          const hash = Math.sin(197.1 * col + 42.73 * row) * 43758.5453
          const seed = hash - Math.floor(hash)
          const radial = Math.hypot(x - originX, y - originY) / max
          const delay = clamp(radial * 0.94 + 0.06 * seed)
          cells.push({
            x: x - size / 2,
            y: y - size / 2,
            start: toWorld ? delay : 1 - delay,
            shade: Math.min(2, Math.floor(seed * 3)),
          })
        }
      }
    }
    ctx.clearRect(0, 0, width, height)
    // An opaque backing at the midpoint hides even fractional device-pixel seams.
    const coverage = smooth(((opening ? 1 - progress : progress) - 0.88) / 0.115)
    if (coverage) {
      ctx.fillStyle = 'rgba(22,36,56,' + coverage + ')'
      ctx.fillRect(0, 0, width, height)
    }
    const image = opening === toWorld ? gold : blue
    for (const { x, y, start, shade } of cells) {
      const phase = clamp((progress - start * 0.56) / 0.44)
      const frame = Math.round((opening ? 1 - phase : phase) * steps)
      if (frame) ctx.drawImage(image, (frame - 1) * side, shade * side, side, side, x, y, size, size)
    }
  }
}
export function Honeycomb({ toWorld, reduced, swap, finish }: Props) {
  const ref = useRef<HTMLCanvasElement>(null),
    badge = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const canvas = ref.current!,
      mark = badge.current!
    const paint = reduced ? undefined : lattice(canvas, toWorld)
    const duration = paint ? 735 : 145
    let live = true,
      frame = 0,
      progress = 0,
      opening = false
    const draw = () => {
      const amount = opening ? 1 - progress : progress
      if (paint) paint(progress, opening)
      else {
        canvas.style.background = '#19283c'
        canvas.style.opacity = String(amount)
      }
      const opacity = paint ? smooth((amount - 0.72) / 0.25) : 0
      mark.style.opacity = String(opacity)
      mark.style.transform = 'scale(' + (0.88 + 0.12 * opacity) + ')'
    }
    function play() {
      let start: number | undefined
      const tick = (now: number) => {
        start ??= now
        progress = clamp((now - start) / duration)
        draw()
        if (progress < 1) frame = requestAnimationFrame(tick)
        else if (opening) finish()
        else
          frame = requestAnimationFrame(() => {
            void swap().finally(() => {
              if (!live) return
              opening = true
              progress = 0
              play()
            })
          })
      }
      frame = requestAnimationFrame(tick)
    }
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    addEventListener('resize', draw)
    play()
    return () => {
      live = false
      cancelAnimationFrame(frame)
      removeEventListener('resize', draw)
      document.body.style.overflow = overflow
    }
  }, [toWorld, reduced, swap, finish])
  return (
    <div
      role="status"
      aria-label={toWorld ? 'Opening World' : 'Opening Studio'}
      data-honeycomb={toWorld ? 'world' : 'studio'}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 2147483600,
        display: 'grid',
        placeItems: 'center',
        touchAction: 'none',
        overscrollBehavior: 'none',
      }}
    >
      <canvas
        ref={ref}
        aria-hidden="true"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
      />
      <div
        ref={badge}
        aria-hidden="true"
        style={{
          position: 'relative',
          opacity: 0,
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          color: '#f5f9ff',
          font: '650 34px Inter, sans-serif',
          letterSpacing: '-.05em',
        }}
      >
        <Boxes
          size={37}
          strokeWidth={1.6}
          style={{ width: 37, height: 37, color: toWorld ? '#ffcd85' : '#8ccfff' }}
        />
        Ultron X
      </div>
    </div>
  )
}
