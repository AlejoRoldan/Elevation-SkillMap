// ES-425 · «El recorrido»: cinco paradas; la quinta (rutas) está en preparación y dice que el catálogo aún no está disponible.
import { useEffect, useRef, useState } from 'react'
import './secciones.css'
import './Journey.css'

const STEPS = [1, 2, 3, 4, 5]
const POINTS = [[10, 8], [30, 30], [50, 52], [70, 72], [90, 92]] as const
const y = (value: number) => 150 - value * 1.3
const path = (points: ReadonlyArray<readonly [number, number]>) => points.map(([x, v], i) => `${i ? 'L' : 'M'}${x * 10} ${y(v)}`).join(' ')

// ES-441: tarjetas con resumen y límite a la vista; el texto completo se abre en un panel desplegable (a todo el ancho en escritorio, dentro de la tarjeta si no).
const WIDE = '(min-width: 1101px)'
function useWide() {
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia(WIDE).matches)
  useEffect(() => {
    const query = window.matchMedia(WIDE)
    const change = () => setWide(query.matches)
    change(); query.addEventListener('change', change)
    return () => query.removeEventListener('change', change)
  }, [])
  return wide
}

export function Journey({ text }: { text: (key: string) => string }) {
  const t = (key: string) => text(`landing.portada.${key}`)
  const wide = useWide()
  const [open, setOpen] = useState<number | null>(null)
  const profile = useRef<HTMLDivElement>(null)
  // Sin IntersectionObserver la línea nace dibujada.
  const [drawn, setDrawn] = useState(() => typeof window !== 'undefined' && !('IntersectionObserver' in window))
  useEffect(() => {
    const node = profile.current
    if (!node || !('IntersectionObserver' in window)) return
    const observer = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) { setDrawn(true); observer.disconnect() } }, { threshold: 0.4 })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  // QA-498-01: si el panel abre fuera de la ventana, se desplaza lo justo para verlo (el foco se queda en el botón).
  useEffect(() => {
    if (open === null) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    document.getElementById(`v7-journey-d${open}`)?.scrollIntoView({ block: 'nearest', behavior: still ? 'instant' : 'smooth' })
  }, [open])
  const detail = (n: number) => (
    <div key={n} className="v7-detail" id={`v7-journey-d${n}`} role="region" aria-labelledby={`v7-journey-s${n}`} hidden={open !== n}>
      {wide && <p className="v7-detail__title" aria-hidden="true">{t(`journey.s${n}.t`)}</p>}
      <p>{t(`journey.s${n}.b`)}</p>
      <p><b>{t('journey.get')}</b> {t(`journey.s${n}.g`)}</p>
    </div>
  )
  return (
    <section className="v7-sec" aria-labelledby="v7-journey">
      <p className="v7-tag">{t('nav.journey')}</p>
      <h2 id="v7-journey">{t('journey.title')}</h2>
      <p className="v7-lead">{t('journey.note')}</p>
      <div ref={profile} className={drawn ? 'v7-profile v7-profile--in' : 'v7-profile'} aria-hidden="true">
        <svg viewBox="0 0 1000 150" preserveAspectRatio="none">
          <path className="v7-profile__fill" d={`${path(POINTS.slice(0, 4))} L700 150 L100 150Z`} />
          <path className="v7-profile__line" d={path(POINTS.slice(0, 4))} />
          <path className="v7-profile__line v7-profile__line--soon" d={path(POINTS.slice(3))} />
        </svg>
        {POINTS.map(([x, v], i) => <span key={x} className={i === 4 ? 'v7-profile__pt v7-profile__pt--soon' : 'v7-profile__pt'} style={{ left: `${x}%`, bottom: `${v}%` }} />)}
      </div>
      <ol className="v7-ladder">
        {STEPS.map(n => (
          <li key={n} className={`v7-card v7-stop${n === 5 ? ' v7-stop--soon' : ''}${open === n ? ' v7-stop--open' : ''}`}>
            <div className="v7-stop__head">
              <span className="v7-stop__num" aria-hidden="true">{n}</span>
              <h3 id={`v7-journey-s${n}`}>{t(`journey.s${n}.t`)}</h3>
            </div>
            {n === 5 && <span className="v7-badge v7-badge--soon">{text('landing.status.soon')}</span>}
            <p className="v7-stop__short">{t(`journey.s${n}.short`)}</p>
            {n === 5 && !wide && <p className="v7-stop__unavail">{t('routes.unavailable')}</p>}
            <p className="v7-stop__limit">{t(`journey.s${n}.limit`)}</p>
            <button type="button" className="v7-stop__more" aria-expanded={open === n} aria-controls={`v7-journey-d${n}`} aria-describedby={`v7-journey-s${n}`} onClick={() => setOpen(open === n ? null : n)}>
              {t(open === n ? 'journey.less' : 'journey.more')}
            </button>
            {!wide && detail(n)}
          </li>
        ))}
      </ol>
      {wide && <p className="v7-stop__unavail"><b aria-hidden="true">5 · {text('landing.status.soon')}.</b> {t('routes.unavailable')}</p>}
      {wide && STEPS.map(detail)}
    </section>
  )
}
