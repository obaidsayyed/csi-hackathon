import { type ReactNode, type ComponentProps, useState, useId, useRef, useEffect } from 'react'
import * as D from '@radix-ui/react-dialog'
import * as Tip from '@radix-ui/react-tooltip'

import { motion, useReducedMotion } from 'framer-motion'
import {
  type LucideIcon,
  ShieldCheck,
  TriangleAlert,
  CircleHelp,
  PackageX,
  CheckCircle2,
  XCircle,
  X,
  ChevronRight,
  LoaderCircle,
  Check,
  Download as Down,
} from 'lucide-react'
import { clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { toast } from 'sonner'
import { CountUp, ease } from '../motion'
import { verdicts } from '../logic'
import type { ReportKind } from '../types'
import { report, formats } from '../api'
import { state as current, checkConflict, patch } from '../store'
type Content = { children: ReactNode; className?: string }
export function Tooltip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Tip.Root>
      <Tip.Trigger asChild>{children}</Tip.Trigger>
      <Tip.Portal>
        <Tip.Content className="tip" sideOffset={7}>
          {label}
        </Tip.Content>
      </Tip.Portal>
    </Tip.Root>
  )
}
export function Button({
  variant = 'secondary',
  children,
  className,
  reason,
  ...props
}: ComponentProps<'button'> & { variant?: 'primary' | 'secondary' | 'link'; reason?: string }) {
  const btn = (
    <button
      type="button"
      className={twMerge(clsx('btn', variant, className))}
      disabled={!!reason}
      {...props}
    >
      {children}
      {variant === 'link' && <ChevronRight />}
    </button>
  )
  return reason ? (
    <Tooltip label={reason}>
      <span tabIndex={0} aria-label={reason}>
        {btn}
      </span>
    </Tooltip>
  ) : (
    btn
  )
}
export function Card({ children, className }: Content) {
  return <div className={twMerge('panel', className)}>{children}</div>
}
export function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div className="stat">
      <strong>
        <CountUp value={value} />
      </strong>
      <span>{label}</span>
    </div>
  )
}
export const icons = {
  reachable: TriangleAlert,
  no_path_found: ShieldCheck,
  unknown: CircleHelp,
  library: PackageX,
  passed: CheckCircle2,
  failed: XCircle,
  unverified: CircleHelp,
}
const labels = {
  ...verdicts,
  library: 'Unclassified',
  passed: 'Passed',
  failed: 'Failed',
  unverified: 'Unverified',
}
export function Badge({ status, children }: { status: keyof typeof icons; children?: ReactNode }) {
  const Icon: LucideIcon = icons[status]
  return (
    <span className={'badge ' + status}>
      <Icon />
      {children ?? labels[status]}
    </span>
  )
}
export function SegmentedControl<T extends string>({
  value,
  items,
  label,
  change,
}: {
  value: T
  items: readonly T[]
  label: string
  change: (v: T) => void
}) {
  const id = useId(),
    r = useReducedMotion()
  return (
    <div aria-label={label} role="group" className="segments">
      {items.map((item) => (
        <button type="button" key={item} aria-pressed={item === value} onClick={() => change(item)}>
          {value === item && (
            <motion.span
              className="segment"
              layoutId={r ? undefined : id}
              transition={{ duration: 0.24, ease }}
            />
          )}
          <span>{item}</span>
        </button>
      ))}
    </div>
  )
}
export function Dialog({
  title,
  close,
  children,
  className,
  shared,
}: { title: string; close: () => void; shared?: string } & Content) {
  const r = useReducedMotion(),
    previous = useRef(document.activeElement)
  return (
    <D.Root open onOpenChange={(v) => !v && close()}>
      <D.Portal>
        <D.Overlay className="scrim" data-lenis-prevent>
          <D.Content
            asChild
            aria-describedby={undefined}
            onCloseAutoFocus={(e) => {
              if (previous.current instanceof HTMLElement && previous.current.isConnected) {
                e.preventDefault()
                previous.current.focus({ preventScroll: true })
              }
            }}
          >
            <motion.div
              layoutRoot
              className={clsx('modal', className)}
              layoutId={!r ? shared : undefined}
              initial={{ opacity: 0, scale: r || shared ? 1 : 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: r ? 0.15 : 0.32, ease }}
            >
              <div className="between modal-header">
                <D.Title>{title}</D.Title>
                <D.Close className="icon tinted" aria-label="Close">
                  <X />
                </D.Close>
              </div>
              {children}
            </motion.div>
          </D.Content>
        </D.Overlay>
      </D.Portal>
    </D.Root>
  )
}
export function Drawer(props: ComponentProps<typeof Dialog>) {
  return <Dialog {...props} className="sheet" />
}
export const Sheet = Drawer
export function Table({ children, ...props }: ComponentProps<'table'>) {
  return (
    <div className="table-wrap">
      <table {...props}>{children}</table>
    </div>
  )
}
export function EmptyState({
  text,
  action,
  retry,
}: {
  text: string
  action: string
  retry: () => void
}) {
  return (
    <div className="empty">
      <p>{text}</p>
      <Button onClick={retry}>{action}</Button>
    </div>
  )
}
export function Skeleton() {
  return (
    <div aria-label="Loading" role="status" className="skeleton wrap">
      <div />
      <div />
      <div />
    </div>
  )
}
export function KeyboardHint({ children }: Content) {
  return <kbd>{children}</kbd>
}
type Kind = ReportKind
export async function save(kind: Kind) {
  const s = current()
  if (!s.review || !s.sid || s.busy) throw Error('Open a completed review first.')
  const { blob, filename } = await report(s.sid, kind, s.review.verification_id || undefined).catch(
    (e) => {
      if (current().review === s.review) checkConflict(e)
      throw e
    },
  )
  if (current().review !== s.review) throw Error('Review changed. Download again.')
  if (!blob.size) throw Error('Empty report')
  const url = URL.createObjectURL(blob),
    a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
  patch((s) => ({ exportTick: s.exportTick + 1 }))
  toast.success('Saved ' + a.download)
}
export function Download({ kind, short = false }: { kind: Kind; short?: boolean }) {
  const [state, set] = useState('idle')
  useEffect(() => {
    if (state !== 'done') return
    const timer = setTimeout(() => set('idle'), 2200)
    return () => clearTimeout(timer)
  }, [state])
  const label = kind === 'bundle' ? 'Download all (ZIP)' : formats[kind]
  const Icon = state === 'loading' ? LoaderCircle : state === 'done' ? Check : Down
  return (
    <Button
      aria-label={state === 'error' ? 'Retry ' + label : label}
      disabled={state === 'loading'}
      variant={kind === 'bundle' ? 'primary' : short ? 'secondary' : 'link'}
      onClick={async () => {
        set('loading')
        try {
          await save(kind)
          set('done')
        } catch {
          set('error')
          toast.error('Download failed. Try again.')
        }
      }}
    >
      <Icon className={state === 'loading' ? 'spin' : ''} />
      {state === 'error'
        ? 'Retry'
        : state === 'loading'
          ? 'Preparing…'
          : state === 'done'
            ? 'Saved'
            : short
              ? 'Download'
              : label}
    </Button>
  )
}
export function failed(error: unknown) {
  toast.error(error instanceof Error ? error.message : 'Operation failed. Try again.')
}
