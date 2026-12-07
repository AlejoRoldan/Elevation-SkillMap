// ES-418 · Escena «amanecer» de la portada v7. TODAVÍA NO SE MONTA en la portada (eso es el héroe, ticket D de ES-408 §7).
// El lienzo es decorativo (aria-hidden); el estado se dice en texto con `status`, que pone quien la usa desde el catálogo ES/EN.
// El motor de dibujo se carga aparte y después del primer pintado.
import { useEffect, useRef, useState } from 'react'
import { useAfterFirstPaint } from '../portada/useAfterFirstPaint'
import type { Scene } from './engine'
import type { Stage } from './geometry'
import { useReducedMotion } from './hooks'
import './scene.css'

export type AmanecerSceneProps = {
  stage: Stage
  paused: boolean
  /** Frase que describe el estado actual, ya traducida. */
  status: string
  /** Por defecto, la preferencia del sistema. */
  reducedMotion?: boolean
  /** ES-424: solo terreno y luz (sin sendero, bandera ni marcador). Se lee al crear la escena. */
  plain?: boolean
  /** ES-442: la montaña sube con la luz y solo se redibuja mientras cambia (sin bucle). Se lee al crear la escena. */
  rise?: boolean
  /** ES-443: primer plano con lomas y sendero; solo se pinta donde el CSS pone `--fg: 1`. Se lee al crear la escena. */
  foreground?: boolean
  /** ES-443: y (en la ventana) del borde de arriba de lo que cubre la parte baja de la escena. */
  clearance?: () => number | null
  /** ES-446: opciones del paisaje del cierre (ver `SceneOptions`). Se leen al crear la escena. */
  low?: boolean; birds?: boolean; speed?: number; from?: number; reach?: number
}

export function AmanecerScene({ stage, paused, status, reducedMotion, plain, rise, foreground, clearance, low, birds, speed, from, reach }: AmanecerSceneProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const scene = useRef<Scene | null>(null)
  const preference = useReducedMotion()
  const reduced = reducedMotion ?? preference
  const ready = useAfterFirstPaint()
  const [loaded, setLoaded] = useState(false)
  const latest = useRef({ stage, paused, reducedMotion: reduced })
  useEffect(() => { latest.current = { stage, paused, reducedMotion: reduced } })
  const clearanceRef = useRef(clearance)
  useEffect(() => { clearanceRef.current = clearance })

  useEffect(() => {
    if (!ready) return
    let cancelled = false
    // Si el motor no carga, queda el fondo y el texto: la escena es decorativa.
    import('./engine').then(({ createScene }) => {
      if (cancelled || !canvas.current) return
      scene.current = createScene(canvas.current, { ...latest.current, plain, rise, foreground, low, birds, speed, from, reach, clearance: () => clearanceRef.current?.() ?? null })
      setLoaded(scene.current !== null)
    }).catch(() => {})
    return () => { cancelled = true; scene.current?.destroy(); scene.current = null }
  }, [ready, plain, rise, foreground, low, birds, speed, from, reach])

  useEffect(() => { scene.current?.setStage(stage) }, [stage, loaded])
  useEffect(() => { scene.current?.setPaused(paused) }, [paused, loaded])
  useEffect(() => { scene.current?.setReducedMotion(reduced) }, [reduced, loaded])

  return (
    <div className="sc-scene" data-stage={stage}>
      <canvas ref={canvas} className="sc-canvas" aria-hidden="true" />
      <p className="sc-status" role="status">{status}</p>
    </div>
  )
}
