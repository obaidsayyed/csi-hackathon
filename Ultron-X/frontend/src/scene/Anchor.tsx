import { useEffect, useRef } from 'react'
import type { Studio } from './model'
// The renderer supplies projected positions. SVG already exposes screen coordinates.
export const projection = { x: 0, y: 0 }
export function Leader({ m }: { m: Studio }) {
  const ref = useRef<SVGPathElement>(null)
  useEffect(() => {
    const card = document.querySelector<HTMLElement>('.callout')
    const node = document.querySelector<SVGGElement>('.flatScene [data-picked=true]')
    if (!card || !m.selected) return
    let frame = 0,
      last = ''
    function follow() {
      if (!card || !ref.current) return
      const rect = node?.getBoundingClientRect(),
        x = rect ? rect.left + rect.width / 2 : projection.x,
        y = rect ? rect.top + rect.height / 2 : projection.y
      const id = [x, y, innerWidth, innerHeight, card.offsetHeight].join()
      if (last !== id && x && y) {
        last = id
        const left = x > innerWidth / 2,
          dir = left ? -1 : 1
        const edge = left ? Math.max(355, x - 148) : Math.min(innerWidth - 355, x + 148)
        const top = Math.max(
          156,
          Math.min(innerHeight - 112 - card.offsetHeight, y - card.offsetHeight * 0.45),
        )
        card.style.left = (left ? edge - card.offsetWidth : edge) + 'px'
        card.style.top = top + 'px'
        const ey = top + card.offsetHeight * 0.46
        const gap = Math.min(
          Math.abs(edge - x) * 0.6,
          ((m.selected?.r ?? 24) + 8) * Math.min(innerWidth / 1230, innerHeight / 840),
        )
        ref.current.setAttribute(
          'd',
          'M' + (x + dir * gap) + ' ' + y + ' L' + (edge - dir * 28) + ' ' + ey + ' H' + edge,
        )
      }
      frame = requestAnimationFrame(follow)
    }
    follow()
    return () => cancelAnimationFrame(frame)
  }, [m.selected, m.prefs.flat])
  return (
    <svg className="leader" aria-hidden>
      <path ref={ref} stroke="var(--link)" strokeWidth={1.2} fill="none" opacity={0.65} />
    </svg>
  )
}
