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
}

export function AmanecerScene({ stage, paused, status, reducedMotion, plain, rise }: AmanecerSceneProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const scene = useRef<Scene | null>(null)
  const preference = useReducedMotion()
  const reduced = reducedMotion ?? preference
  const ready = useAfterFirstPaint()
  const [loaded, setLoaded] = useState(false)
  const latest = useRef({ stage, paused, reducedMotion: reduced })
  useEffect(() => { latest.current = { stage, paused, reducedMotion: reduced } })

  useEffect(() => {
    if (!ready) return
    let cancelled = false
    // Si el motor no carga, queda el fondo y el texto: la escena es decorativa.
    import('./engine').then(({ createScene }) => {
      if (cancelled || !canvas.current) return
      scene.current = createScene(canvas.current, { ...latest.current, plain, rise })
      setLoaded(scene.current !== null)
    }).catch(() => {})
    return () => { cancelled = true; scene.current?.destroy(); scene.current = null }
  }, [ready, plain, rise])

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
