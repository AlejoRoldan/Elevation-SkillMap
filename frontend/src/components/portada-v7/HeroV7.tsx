// ES-423: héroe de la portada v7 con la escena «amanecer» (ES-418). Textos de `landing.portada.*` (ES-422).
// ES-443 (diseño aprobado el 6-dic-2026): un botón («Crear cuenta») y el enlace «Míralo funcionar»; tres etiquetas iguales; sin medidor, sin rótulos sobre el dibujo y sin etapas:
// la leyenda va fuera del dibujo, en una barra ligera con «Pausar animación». La animación (amanecer, sendero, bandera) arranca sola y no cambia.
// El nivel y las etapas son un EJEMPLO, no datos de nadie. El lienzo es decorativo: el estado se dice en texto. Si el motor no carga queda el fondo dibujado en CSS.
import { Fragment, useCallback, useRef, useState, type MouseEvent } from 'react'
import { Link } from 'react-router-dom'
import { AmanecerScene } from '../amanecer/AmanecerScene'
import { STAGES } from '../amanecer/geometry'
import { useReducedMotion, useSceneAutoplay } from '../amanecer/hooks'
import './hero-v7.css'

const coarse = () => typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches

/** El salto a la demostración también lleva el foco (teclado y lector de pantalla). */
const goToDemo = (event: MouseEvent<HTMLAnchorElement>) => {
  const target = document.getElementById('ejemplo')
  if (!target) return
  event.preventDefault()
  target.scrollIntoView({ block: 'start' }); target.focus({ preventScroll: true })
  window.history.replaceState(null, '', '#ejemplo')
}

const Icon = ({ paused }: { paused: boolean }) => (
  <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" focusable="false">{paused ? <path d="M3 1.5v11l9-5.5z" fill="currentColor" /> : <path d="M3 1.5h3v11H3zM8 1.5h3v11H8z" fill="currentColor" />}</svg>
)

/** `optional` devuelve '' si la clave aún no está en el catálogo (la etiqueta no se inventa). */
export default function HeroV7({ text, optional, paused, onTogglePause }: { text: (key: string) => string; optional: (key: string) => string; paused: boolean; onTogglePause: () => void }) {
  const p = (key: string) => text(`landing.portada.${key}`)
  const h = (key: string) => p(`hero.${key}`)
  const reducedMotion = useReducedMotion()
  const { stage } = useSceneAutoplay({ paused, reducedMotion })
  const [touch] = useState(coarse)
  const bar = useRef<HTMLDivElement>(null)
  // El primer plano de la escena se acomoda para quedar por encima de la barra de abajo (se mide, no se supone).
  const clearance = useCallback(() => bar.current?.getBoundingClientRect().top ?? null, [])
  const { level } = STAGES[stage]
  const levelText = level ? h('level').replace('{n}', String(level)) : h('level0')
  const [first, ...rest] = p('promise.p1').split(' ')
  const eyebrow = p('eyebrow').split(' · ') // el « · » es adorno: en móvil cada parte va en su línea y no queda un punto suelto
  const adults = optional('landing.portada.adults')
  return (
    <section className="v7-hero" data-slot="heroe" aria-labelledby="v7-title">
      <div className="v7-hero__text">
        <p className="v7-eyebrow">{eyebrow.map((part, i) => <Fragment key={i}>{i > 0 && <> <span className="v7-eyebrow__sep" aria-hidden="true">·</span> </>}<span>{part}</span></Fragment>)}</p>
        <h1 id="v7-title">{first} <em>{rest.join(' ')}</em></h1>
        <p className="v7-sentence">{h('sentence')}</p>
        <div className="v7-actions">
          <Link className="v7-btn" to="/login?mode=register">{p('cta_create')}</Link>
          <a className="v7-link" href="#ejemplo" onClick={goToDemo}>{h('cta_demo')}</a>
        </div>
        <ul className="v7-facts"><li>{p('chip_nonclinical')}</li><li>{p('chip_nojob')}</li>{adults && <li>{adults}</li>}</ul>
      </div>
      <div className="v7-viz" data-slot="escena">
        <div className="v7-viz__fallback" aria-hidden="true" />
        <AmanecerScene stage={stage} paused={paused} reducedMotion={reducedMotion} foreground clearance={clearance} status={`${h(`stage${stage}`)}. ${levelText}`} />
        <p className="v7-sr">{h('alt')}</p>
      </div>
      <div className="v7-herobar" ref={bar}>
        <div className="v7-ctrl">
          <ul className="v7-key" aria-hidden="true">
            <li><i className="v7-glyph v7-glyph--here" />{p('here')}</li>
            <li><i className="v7-glyph v7-glyph--flag" />{h('flag')}</li>
            <li><i className="v7-glyph v7-glyph--reach" />{h('reach')}</li>
          </ul>
          <button type="button" className="v7-chip" onClick={onTogglePause}><Icon paused={paused} />{paused ? h('play') : h('pause')}</button>
        </div>
        <p className="v7-caption">{h('caption')} <span>{h(touch ? 'hint_touch' : 'hint_mouse')}</span></p>
      </div>
    </section>
  )
}
