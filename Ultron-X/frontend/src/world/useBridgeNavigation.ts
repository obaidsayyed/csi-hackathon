import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useReducedMotion } from 'framer-motion'
import gsap from 'gsap'
import { order, route } from './islands'
import { goal, patch, state, useUI } from '../store'
import type { Island } from '../types'
export interface Flight {
  legs: ReturnType<typeof route>
  progress: number
}
export function useBridgeNavigation(compact: boolean, switching = false) {
  const path = useLocation().pathname.split('/').pop() as Island
  const destination = order.includes(path) ? path : 'dashboard'
  const navigate = useNavigate(),
    reduced = useReducedMotion()
  const current = useRef(destination),
    queued = useRef<Island | null>(null)
  const [flight, setFlight] = useState<Flight | null>(null)
  const tween = useRef<gsap.core.Tween | null>(null)
  const skip = useCallback(() => {
    tween.current?.progress(1)
  }, [])
  const go = useCallback(
    (id: Island) => {
      patch({ guided: false, drawer: '', map: false })
      if (tween.current) {
        queued.current = id
        return
      }
      if (current.current !== id) navigate('/world/' + id)
    },
    [navigate],
  )
  useLayoutEffect(() => {
    const legs = route(current.current, destination)
    patch({ map: false, arrived: current.current })
    if (!legs.length || compact || reduced) {
      current.current = destination
      patch({ arrived: destination })
      setFlight(null)
      queued.current = null
      return
    }
    const trip = { legs, progress: 0 }
    setFlight(trip)
    tween.current = gsap.to(trip, {
      progress: legs.length,
      duration: 2.35 * legs.length,
      ease: 'none',
      onComplete() {
        tween.current = null
        current.current = destination
        patch({ arrived: destination })
        setFlight(null)
        const next = queued.current
        queued.current = null
        if (next && next !== destination) navigate('/world/' + next)
      },
    })
    return () => {
      tween.current?.kill()
      tween.current = null
    }
  }, [destination, compact, reduced, navigate])
  const { guided, drawer, map, stage } = useUI(),
    target = useUI(goal)
  useEffect(() => {
    if (switching || !guided || drawer || map || flight || target === destination || stage === 'idle')
      return
    if (!state().guided || state().drawer || tween.current) return
    navigate('/world/' + target)
  }, [switching, guided, drawer, map, flight, target, destination, stage, navigate])
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      if (state().drawer) state().show('')
      else if (tween.current) skip()
      else patch({ map: false })
    }
    function back() {
      queued.current = null
      patch({ guided: false, drawer: '', map: false })
    }
    window.addEventListener('keydown', escape)
    window.addEventListener('popstate', back)
    return () => {
      window.removeEventListener('keydown', escape)
      window.removeEventListener('popstate', back)
    }
  }, [skip])
  return { flight, skip, go, destination, reduced: !!reduced }
}
