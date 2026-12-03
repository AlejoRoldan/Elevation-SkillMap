// ES-423: héroe de la portada v7 con la escena «amanecer» (ES-418). Textos de `landing.portada.*` (ES-422). La frase de 18+ no se publica hasta que ES-409 esté desplegado.
// El nivel y las etapas son un EJEMPLO, no datos de nadie. El lienzo es decorativo: el estado se dice en texto. Si el motor no carga queda el fondo dibujado en CSS.
import { useState, type MouseEvent } from 'react'
import { Link } from 'react-router-dom'
import { AmanecerScene } from '../amanecer/AmanecerScene'
import { NEXT_STEP, STAGES, YOU, type Point } from '../amanecer/geometry'
import { useReducedMotion, useSceneAutoplay } from '../amanecer/hooks'
import './hero-v7.css'

const TICKS = [1, 2, 3, 4]
const at = ([x, y]: Point) => ({ left: `${x * 100}%`, top: `calc(var(--sy, 1) * ${y * 100}%)` })
const coarse = () => typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches

/** El salto a la demostración también lleva el foco (teclado y lector de pantalla). */
const goToDemo = (event: MouseEvent<HTMLAnchorElement>) => {
  const target = document.getElementById('ejemplo')
  if (!target) return
  event.preventDefault()
  target.scrollIntoView({ block: 'start' }); target.focus({ preventScroll: true })
  window.history.replaceState(null, '', '#ejemplo')
}

export default function HeroV7({ text }: { text: (key: string) => string }) {
  const p = (key: string) => text(`landing.portada.${key}`)
  const h = (key: string) => p(`hero.${key}`)
  const [paused, setPaused] = useState(false)
  const reducedMotion = useReducedMotion()
  const { stage, choose, replay } = useSceneAutoplay({ paused, reducedMotion })
  const [touch] = useState(coarse)
  const { level, flag } = STAGES[stage]
  const levelText = level ? h('level').replace('{n}', String(level)) : h('level0')
  const [first, ...rest] = p('promise.p1').split(' ')
  return (
    <section className="v7-hero" data-slot="heroe" aria-labelledby="v7-title">
      <div className="v7-viz" data-slot="escena">
        <div className="v7-viz__fallback" aria-hidden="true" />
        <AmanecerScene stage={stage} paused={paused} reducedMotion={reducedMotion} status={`${h(`stage${stage}`)}. ${levelText}`} />
        <p className="v7-sr">{h('alt')}</p>
        <div className="v7-marks" aria-hidden="true">
          <span className="v7-lbl v7-lbl--here" style={at(YOU)}>{p('here')}</span>
          <span className="v7-lbl v7-lbl--flag" data-on={flag === 1} style={at(NEXT_STEP)}>{h('flag')}</span>
          <span className="v7-lbl v7-lbl--reach" data-on={flag === 1} style={at(YOU)}>{h('reach')}</span>
          <div className="v7-gauge">
            <div className="v7-gauge__bar"><i style={{ height: `${level * 25}%` }} /></div>
            {TICKS.map(n => <span key={n} className="v7-tick" style={{ bottom: `${(n - 1) * 25 + 6}%` }}><i />{n}</span>)}
            <b>{levelText}</b>
          </div>
        </div>
      </div>
      <div className="v7-hero__text">
        <p className="v7-eyebrow">{p('eyebrow')}</p>
        <h1 id="v7-title">{first} <em>{rest.join(' ')}</em></h1>
        <p className="v7-sentence">{h('sentence')}</p>
        <div className="v7-actions">
          <a className="v7-btn" href="#ejemplo" onClick={goToDemo}>{h('cta_demo')}</a>
          <Link className="v7-btn v7-btn--ghost" to="/login?mode=register">{p('cta_create')}</Link>
        </div>
        <ul className="v7-facts"><li>{p('chip_nonclinical')}</li><li>{p('chip_nojob')}</li></ul>
      </div>
      <div className="v7-herobar">
        <div className="v7-ctrl" role="group" aria-label={h('group')}>
          <span className="v7-ctrl__label" aria-hidden="true">{h('group')}</span>
          {([0, 1, 2] as const).map(n => <button key={n} type="button" className="v7-chip" aria-pressed={stage === n} onClick={() => choose(n)}>{h(`stage${n}`)}</button>)}
          <button type="button" className="v7-chip" onClick={() => { setPaused(false); replay() }}>{h('replay')}</button>
          <button type="button" className="v7-chip" onClick={() => setPaused(value => !value)}>{paused ? h('play') : h('pause')}</button>
        </div>
        <p className="v7-caption">{h('caption')} <span>{h(touch ? 'hint_touch' : 'hint_mouse')}</span></p>
      </div>
    </section>
  )
}
