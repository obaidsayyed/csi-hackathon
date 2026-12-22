import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  animate,
  frame,
  cancelFrame,
  motion,
  useScroll,
  useInView,
  useTransform,
  useSpring,
  useReducedMotion,
  useMotionValueEvent,
} from 'framer-motion'
import Lenis from 'lenis'
import 'lenis/dist/lenis.css'
import { ChevronLeft, ChevronRight } from 'lucide-react'
export const ease = [0.22, 1, 0.36, 1] as const
type Block = { children: ReactNode; className?: string }
let scroll: Lenis | undefined
export function useSmooth() {
  const reduced = useReducedMotion()
  useLayoutEffect(() => {
    if (reduced) return
    const instance = (scroll = new Lenis({
      autoRaf: false,
      lerp: 0.118,
      prevent: (node) => node.closest('[data-lenis-prevent]') !== null,
    }))
    const update = ({ timestamp }: { timestamp: number }) => instance.raf(timestamp)
    frame.update(update, true)
    return () => {
      cancelFrame(update)
      instance.destroy()
      scroll = undefined
    }
  }, [reduced])
}
export function jump(to: number | string, immediate = false) {
  const el = typeof to === 'string' ? document.getElementById(to) : null
  const y = typeof to === 'number' ? to : el ? el.getBoundingClientRect().top + window.scrollY - 76 : 0
  if (scroll) {
    scroll.resize()
    scroll.scrollTo(y, { immediate, force: true })
  } else window.scrollTo(0, y)
}
export function useScrollProgress() {
  const ref = useRef<HTMLDivElement>(null)
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] })
  const progress = useSpring(scrollYProgress, { stiffness: 205, damping: 31 })
  return { ref, progress }
}
export function useInViewOnce<T extends Element = HTMLDivElement>() {
  const ref = useRef<T>(null)
  const seen = useInView(ref, { once: true, margin: '0px 0px -3% 0px' })
  return { ref, seen }
}
export function Reveal({ children, className }: Block) {
  const r = useReducedMotion()
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: r ? 0 : 14 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: r ? 0.15 : 0.55, ease }}
    >
      {children}
    </motion.div>
  )
}
export function Stagger({ children, className }: Block) {
  const r = useReducedMotion()
  return (
    <motion.div
      className={className}
      initial="out"
      animate="in"
      variants={{ in: { transition: { staggerChildren: r ? 0 : 0.04 } } }}
    >
      {children}
    </motion.div>
  )
}
export function Part({ children, className }: Block) {
  const r = useReducedMotion()
  return (
    <motion.div
      className={className}
      variants={{
        out: { opacity: 0, y: r ? 0 : 10 },
        in: { opacity: 1, y: 0, transition: { duration: r ? 0.15 : 0.45, ease } },
      }}
    >
      {children}
    </motion.div>
  )
}
export function ParallaxLayer({ children }: Block) {
  const { ref, progress } = useScrollProgress()
  const y = useTransform(progress, [0, 1], [0, 38])
  return (
    <motion.div className="art" ref={ref} style={{ y: useReducedMotion() ? 0 : y }}>
      {children}
    </motion.div>
  )
}
export function Hero({
  title,
  description,
  art,
  children,
  eyebrow,
}: {
  title: string
  description: string
  art?: ReactNode
  children?: ReactNode
  eyebrow?: ReactNode
}) {
  const { ref, progress } = useScrollProgress(),
    reduced = useReducedMotion()
  const scale = useTransform(progress, [0, 0.87], [1, 0.91]),
    opacity = useTransform(progress, [0, 0.23, 0.61], [1, 1, 0])
  return (
    <div ref={ref} className={'hero-wrap ' + (art ? 'feature' : '')}>
      <motion.div
        className="hero"
        style={reduced ? {} : { scale, opacity, transformOrigin: 'left center' }}
      >
        <Stagger className="intro">
          {eyebrow && <Part className="eyebrow">{eyebrow}</Part>}
          <Part>
            <h1>{title}</h1>
          </Part>
          <Part>
            <p>{description}</p>
          </Part>
          {children && <Part className="actions">{children}</Part>}
        </Stagger>
        {art && <ParallaxLayer>{art}</ParallaxLayer>}
      </motion.div>
    </div>
  )
}
export function CountUp({ value, digits = 0 }: { value: number; digits?: number }) {
  const { ref, seen } = useInViewOnce<HTMLSpanElement>(),
    r = useReducedMotion()
  const previous = useRef(0)
  useEffect(() => {
    if (!seen || r) return
    const c = animate(previous.current, value, {
      duration: 0.72,
      ease,
      onUpdate: (x) => {
        if (ref.current) ref.current.textContent = x.toFixed(digits)
        previous.current = x
      },
    })
    return () => c.stop()
  }, [seen, value, ref, r, digits])
  return (
    <span ref={ref} aria-label={String(value)}>
      {r ? value.toFixed(digits) : '0'}
    </span>
  )
}
export function ScrollProgress({ ids }: { ids: string[] }) {
  const { scrollYProgress } = useScroll()
  const [page, set] = useState('')
  useMotionValueEvent(scrollYProgress, 'change', () =>
    set(
      ids
        .filter(
          (id) =>
            (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) < innerHeight * 0.42,
        )
        .pop() || '',
    ),
  )
  return (
    <aside aria-label="Section shortcuts" className="progress">
      <motion.div style={{ scaleY: scrollYProgress }} />
      {ids.map((id) => (
        <button
          key={id}
          aria-current={page === id ? 'location' : undefined}
          title={id.replaceAll('-', ' ')}
          aria-label={'Go to ' + id.replaceAll('-', ' ')}
          onClick={() => jump(id)}
        />
      ))}
    </aside>
  )
}
export function PinnedSection({
  children,
  onStep,
}: {
  children: ReactNode
  onStep: (n: number) => void
}) {
  const ref = useRef<HTMLDivElement>(null),
    r = useReducedMotion()
  useEffect(() => {
    const root = ref.current
    if (!root || r) return
    let live = true,
      clear: undefined | (() => void)
    void Promise.all([import('gsap'), import('gsap/ScrollTrigger')]).then(
      ([{ gsap }, { ScrollTrigger }]) => {
        if (!live) return
        gsap.registerPlugin(ScrollTrigger)
        const context = gsap.context(() => {
          const steps = root.querySelectorAll<HTMLElement>('.chapter')
          const tween = gsap.to(root.querySelector('.story-bar'), {
            scaleX: 1,
            ease: 'none',
            scrollTrigger: {
              trigger: root,
              start: 'top 42%',
              end: 'bottom 62%',
              scrub: 0.25,
              onUpdate: (self) =>
                onStep(Math.min(steps.length - 1, Math.floor(self.progress * steps.length))),
            },
          })
          tween.scrollTrigger?.refresh()
        }, root)
        clear = () => context.revert()
      },
    )
    return () => {
      live = false
      clear?.()
    }
  }, [onStep, r])
  return (
    <div className="story" ref={ref}>
      {children}
    </div>
  )
}
export function StickyStory({
  title,
  steps,
  render,
}: {
  title: string
  steps: [string, string][]
  render: (n: number) => ReactNode
}) {
  const [index, set] = useState(0),
    r = useReducedMotion()
  return (
    <PinnedSection onStep={set}>
      <div className="pin-story">
        <h2>{title}</h2>
        {render(r ? steps.length - 1 : index)}
        <div className="story-bar" />
      </div>
      <div>
        {steps.map(([label, body], i) => (
          <motion.div key={label} className="chapter" animate={{ opacity: r || i === index ? 1 : 0.76 }}>
            <small>
              0{i + 1} / 0{steps.length}
            </small>
            <h3>{label}</h3>
            <p>{body}</p>
          </motion.div>
        ))}
      </div>
    </PinnedSection>
  )
}
export function Rail({ title, children }: { title: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null),
    r = useReducedMotion()
  const drag = useRef({ x: 0, left: 0, drag: false })
  const [bounds, set] = useState([true, false])
  useEffect(() => {
    const el = ref.current!
    const measure = () => set([el.scrollLeft <= 1, el.scrollWidth - el.clientWidth - el.scrollLeft <= 1])
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    el.addEventListener('scroll', measure)
    return () => {
      observer.disconnect()
      el.removeEventListener('scroll', measure)
    }
  }, [children])
  function shift(direction: number) {
    const el = ref.current!
    el.scrollBy({
      left: direction * ((el.firstElementChild?.clientWidth ?? 280) + 16),
      behavior: r ? 'instant' : 'smooth',
    })
  }
  return (
    <>
      <div className="between">
        <h2>{title}</h2>
        {!bounds.every(Boolean) && (
          <div className="flex gap-2">
            {[ChevronLeft, ChevronRight].map((Icon, i) => (
              <button
                className="icon tinted"
                aria-label={i ? 'Next card' : 'Previous card'}
                key={i}
                disabled={bounds[i]}
                onClick={() => shift(i ? 1 : -1)}
              >
                <Icon />
              </button>
            ))}
          </div>
        )}
      </div>
      <div
        ref={ref}
        className="rail"
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, left: e.currentTarget.scrollLeft, drag: false }
        }}
        onPointerMove={(e) => {
          if (e.buttons !== 1 || e.pointerType !== 'mouse') return
          const d = drag.current,
            el = e.currentTarget,
            dx = e.clientX - d.x
          if (Math.abs(dx) > 6) {
            d.drag = true
            el.setPointerCapture(e.pointerId)
            el.style.scrollSnapType = 'none'
            el.scrollLeft = d.left - dx
          }
        }}
        onLostPointerCapture={(e) => {
          e.currentTarget.style.scrollSnapType = ''
        }}
        onClickCapture={(e) => {
          if (drag.current.drag && e.detail) {
            e.preventDefault()
            e.stopPropagation()
            drag.current.drag = false
          }
        }}
      >
        {children}
      </div>
    </>
  )
}

export const physical = { type: 'spring', stiffness: 260, damping: 32, mass: 1 } as const
