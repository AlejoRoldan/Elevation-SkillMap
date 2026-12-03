// ES-418 · Preferencia de movimiento reducido y recorrido automático de las etapas (0,9 s y 3,4 s, una sola vez).
import { useCallback, useEffect, useState } from 'react'
import { AUTOPLAY_MS, type Stage } from './geometry'

const QUERY = '(prefers-reduced-motion: reduce)'
const prefersReduced = () => typeof window !== 'undefined' && window.matchMedia?.(QUERY).matches === true

export function useReducedMotion() {
  const [reduced, setReduced] = useState(prefersReduced)
  useEffect(() => {
    const media = window.matchMedia(QUERY)
    const update = () => setReduced(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  return reduced
}

/** Programa el recorrido. Con movimiento reducido o en pausa va directo al final. Devuelve cómo cancelarlo. */
export function runAutoplay(apply: (stage: Stage) => void, options: { still: boolean }, timers: { set: (fn: () => void, ms: number) => unknown; clear: (id: unknown) => void } = { set: (fn, ms) => window.setTimeout(fn, ms), clear: (id) => window.clearTimeout(id as number) }) {
  if (options.still) { apply(2); return () => {} }
  apply(0)
  const ids = AUTOPLAY_MS.map((ms, i) => timers.set(() => apply((i + 1) as Stage), ms))
  return () => ids.forEach(timers.clear)
}

/** Etapa, elección manual y «volver a ver». Al pausar o elegir una etapa se detiene el recorrido. */
export function useSceneAutoplay(options: { paused: boolean; reducedMotion: boolean }) {
  const [stage, setStage] = useState<Stage>(0)
  const [run, setRun] = useState(0)
  const [manual, setManual] = useState(false)
  const still = options.paused || options.reducedMotion
  useEffect(() => (manual ? undefined : runAutoplay(setStage, { still })), [run, still, manual])
  // Tras pausar a mitad del recorrido, al reanudar no vuelve a empezar solo.
  const [wasPaused, setWasPaused] = useState(options.paused)
  if (wasPaused !== options.paused) { setWasPaused(options.paused); if (options.paused) setManual(true) } // ajuste en el propio render, no en un efecto
  const choose = useCallback((next: Stage) => { setManual(true); setStage(next) }, [])
  const replay = useCallback(() => { setManual(false); setRun((n) => n + 1) }, [])
  return { stage, choose, replay }
}
