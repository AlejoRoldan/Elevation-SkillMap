// ES-448: al seguir un enlace entre páginas públicas, la nueva se abre arriba y el foco pasa a su contenido (teclado y lector de pantalla).
import { useLayoutEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'
import { scrollStep } from './scrollPolicy'

export function PublicScroll() {
  const { pathname, search, hash, key } = useLocation()
  const type = useNavigationType()
  const last = useRef({ key, pathname, search })
  useLayoutEffect(() => {
    const from = last.current
    if (from.key === key) return // la carga de la página no se toca
    last.current = { key, pathname, search }
    const step = scrollStep({ type, from: from.pathname, to: pathname, hash, fromSearch: from.search, search })
    if (step.top) window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
    if (!step.focus) return
    const focus = (main: HTMLElement) => {
      main.setAttribute('data-route-focus', '') // sin aro alrededor de toda la página (shell.css)
      main.addEventListener('blur', () => main.removeAttribute('data-route-focus'), { once: true })
      main.focus({ preventScroll: true })
    }
    const ready = document.getElementById('main')
    if (ready) return focus(ready)
    // QA-505-02: la primera llegada a «/» monta su marco cuando baja su bloque; se espera a <main> sin quitarle el foco a quien ya lo haya movido.
    const observer = new MutationObserver(() => {
      const main = document.getElementById('main')
      if (!main) return
      observer.disconnect()
      if (!document.activeElement || document.activeElement === document.body) focus(main)
    })
    observer.observe(document.body, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [key, pathname, search, hash, type])
  return null
}
