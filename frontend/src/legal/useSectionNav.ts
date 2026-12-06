// ES-444: índice de «En esta página»: salto con foco al encabezado (teclado y lector de pantalla) y sección activa mientras se lee.
import { useEffect, useState, type MouseEvent } from 'react'

/** Lleva la vista y el foco al elemento con ese id (que lleva tabIndex -1) y deja el hash en la URL sin añadir historial. */
export function jumpTo(event: MouseEvent<HTMLElement>, id: string, after?: () => void) {
  const target = document.getElementById(id)
  if (!target) return
  event.preventDefault()
  target.scrollIntoView({ block: 'start' })
  target.focus({ preventScroll: true })
  window.history.replaceState(null, '', `#${id}`)
  after?.()
}

/** Dado el borde de arriba de cada encabezado (en orden) y la altura de la ventana: el último que ya pasó la línea de lectura (15 % de la ventana), o null si ninguno (arriba del todo). */
export function activeAt(tops: number[], ids: string[], viewport: number): string | null {
  const line = viewport * 0.15
  let active: string | null = null
  tops.forEach((top, index) => { if (top <= line) active = ids[index] })
  return active
}

/** QA-503-03: se recalcula al desplazarse (también hacia arriba): al volver al inicio no queda ninguna activa. */
export function useActiveSection(ids: string[]): string | null {
  const [active, setActive] = useState<string | null>(null)
  const key = ids.join('|')
  useEffect(() => {
    if (!ids.length) return
    let frame = 0
    const update = () => {
      frame = 0
      const tops = ids.map(id => document.getElementById(id)?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY)
      setActive(activeAt(tops, ids, window.innerHeight))
    }
    const schedule = () => { if (!frame) frame = window.requestAnimationFrame(update) }
    update()
    window.addEventListener('scroll', schedule, { passive: true }); window.addEventListener('resize', schedule)
    return () => { window.removeEventListener('scroll', schedule); window.removeEventListener('resize', schedule); if (frame) window.cancelAnimationFrame(frame) }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` resume `ids`
  }, [key])
  return active
}
