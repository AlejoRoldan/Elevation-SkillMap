// ES-321 (E297-1): ¿el encabezado está en su disposición móvil? Es el mismo corte que el CSS de shell.css (max-width: 900px).
// Lectura síncrona al montar (useSyncExternalStore): el primer pintado ya tiene el orden correcto, sin parpadeo. Sin matchMedia (pruebas, navegadores raros) = escritorio.
import { useSyncExternalStore } from 'react'

export const NARROW_HEADER_QUERY = '(max-width: 900px)'
const supported = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function'
const subscribe = (notify: () => void) => {
  if (!supported()) return () => {}
  const query = window.matchMedia(NARROW_HEADER_QUERY)
  query.addEventListener('change', notify)
  return () => query.removeEventListener('change', notify)
}
const read = () => supported() && window.matchMedia(NARROW_HEADER_QUERY).matches
export const useNarrowHeader = () => useSyncExternalStore(subscribe, read, () => false)

// ES-443: con letra grande (la del navegador) la navegación pública de la portada no cabe en una fila entre 901 px y ~1350 px. `em` en una consulta de medios es el tamaño de letra
// del navegador (no el de la página). Con letra normal (16 px) las dos partes de la consulta valen lo mismo que antes (≤ 900 px y un rango vacío: no cambia nada); con letra de 24 px el menú compacto llega hasta 1536 px. Solo lo usa el marco público con menú móvil (`guest`).
export const LARGE_TEXT_HEADER_QUERY = '(max-width: 56.26em), (min-width: 1024.5px) and (max-width: 64em)'
const subscribeLarge = (notify: () => void) => {
  if (!supported()) return () => {}
  const query = window.matchMedia(LARGE_TEXT_HEADER_QUERY)
  query.addEventListener('change', notify)
  return () => query.removeEventListener('change', notify)
}
const readLarge = () => supported() && window.matchMedia(LARGE_TEXT_HEADER_QUERY).matches
export const useLargeTextHeader = (enabled: boolean) => useSyncExternalStore(subscribeLarge, () => enabled && readLarge(), () => false)
