// ES-424: «Míralo funcionar»: EJEMPLO FIJO en cuatro pasos (ES-408 §5). Sin red, sin guardar nada: todo vive en el estado del componente y sale del catálogo `landing.*`.
// El mapa reutiliza la escena de ES-418 en modo `rise` (ES-442: solo dibuja mientras cambia; luego se detiene) y sin sendero, bandera ni marcador (`plain`): «Sí» amanece, «No» queda nublada.
import { useEffect, useReducer, useRef } from 'react'
import { AmanecerScene } from '../amanecer/AmanecerScene'
import { demoReducer, nextBlocked, quotedPhrase, rises, splitAround, START, type Step } from './demoLogic'
import './demostracion.css'

// Posiciones de las capacidades sobre el mapa, en % (prototipo ES-408). «Coordinar» es la que se levanta.
const CAPS = [['coord', 34, 78, true], ['plan', 80, 62, false], ['listen', 58, 70, false], ['present', 14, 56, false]] as const
const STEPS = [0, 1, 2, 3] as const

export default function Demostracion({ text }: { text: (key: string) => string }) {
  const p = (key: string) => text(`landing.portada.${key}`)
  const [demo, dispatch] = useReducer(demoReducer, START)
  const { step, decision } = demo
  const risen = rises(demo)
  const card = useRef<HTMLDivElement>(null)
  const focus = useRef<string | null>(null)
  // Al avanzar, retroceder o decidir, el foco sigue en el control equivalente aunque React cambie el botón («Siguiente» pasa a «Volver a empezar»).
  useEffect(() => {
    const target = focus.current
    focus.current = null
    if (!target || !card.current) return
    const found = card.current.querySelector<HTMLButtonElement>(`[data-focus="${target}"]:not(:disabled)`)
    ;(found ?? card.current.querySelector<HTMLButtonElement>('[data-focus="next"]:not(:disabled), [data-focus="prev"]'))?.focus()
  }, [demo])

  const stepText = (n: Step) => p(n === 2 ? (decision === null ? 'demo.choose' : decision === 'no' ? 'demo.s3.no' : 'demo.s3.yes') : `demo.s${n + 1}.b`)
  const [before, phrase, after] = splitAround(p('try_value'), quotedPhrase(p('hint_body')))
  const blocked = nextBlocked(demo)

  return (
    <section className="v7-demo" aria-labelledby="v7-demo-title">
      <p className="v7-tag">{p('nav.demo')}</p>
      <h2 id="v7-demo-title">{p('demo.title')}</h2>
      <p className="v7-demo__lead">{p('demo.lead')}</p>
      <div className="v7-demo__box">
        <ol className="v7-steps" aria-label={p('demo.title')}>
          {STEPS.map((n) => (
            <li key={n}>
              <button type="button" className="v7-step" aria-current={step === n ? 'step' : undefined} onClick={() => dispatch({ type: 'go', step: n })}>
                <span className="v7-step__n" aria-hidden="true">{n + 1}</span><b>{p(`demo.s${n + 1}.t`)}</b><span className="v7-step__d">{stepText(n)}</span>
              </button>
            </li>
          ))}
        </ol>
        <div className="v7-stage">
          <div className={risen ? 'v7-map v7-map--rise' : 'v7-map'}>
            <AmanecerScene plain rise paused={false} stage={risen ? 1 : 0} status={p(risen ? 'demo.alt1' : 'demo.alt0')} />
            {CAPS.map(([key, x, y, main]) => (
              <span key={key} className={main ? 'v7-cap v7-cap--main' : 'v7-cap'} style={{ left: `${x}%`, top: `${y}%` }} aria-hidden="true"><i /><em>{p(`demo.cap.${key}`)}</em></span>
            ))}
          </div>
          <div ref={card} className="v7-stage__card" aria-live="polite">
            {step === 0 && (
              <div className="v7-q"><p className="v7-q__tag">{p('try_label')} <span className="v7-badge">{p('try_example')}</span></p><blockquote>{p('try_value')}</blockquote></div>
            )}
            {(step === 1 || step === 2) && (
              <div className="v7-q">
                <blockquote>{before}{phrase && <mark>{phrase}</mark>}{after}</blockquote>
                <p className="v7-q__tag">{p('hint_title')}</p>
                <p><b>{p('demo.cap_label')}: {p('demo.cap.coord')}</b></p>
                {step === 2 && (
                  <>
                    <div className="v7-row">
                      <button type="button" data-focus="yes" className="v7-pill v7-pill--solid" aria-pressed={decision === 'yes'} onClick={() => { focus.current = 'yes'; dispatch({ type: 'decide', decision: 'yes' }) }}>{p('hint_yes')}</button>
                      <button type="button" data-focus="no" className="v7-pill" aria-pressed={decision === 'no'} onClick={() => { focus.current = 'no'; dispatch({ type: 'decide', decision: 'no' }) }}>{p('hint_no')}</button>
                    </div>
                    {!decision && <p className="v7-small" id="v7-demo-choose">{p('demo.choose')}</p>}
                  </>
                )}
              </div>
            )}
            {step === 2 && decision && <div className={decision === 'no' ? 'v7-res v7-res--no' : 'v7-res'}><p><b>{stepText(2)}</b></p></div>}
            {step === 3 && (
              <>
                <div className="v7-legend"><span><i />{p('demo.nolevel')}</span>{decision === 'yes' && <span><i className="v7-legend__fill" />{p('demo.level1')}</span>}</div>
                <div className="v7-note">{p('routes.unavailable')}</div>
              </>
            )}
            <p className="v7-small">{p('demo.note')}</p>
            <div className="v7-ctl">
              <span className="v7-count">{p('demo.step').replace('{n}', String(step + 1))}</span>
              <span className="v7-row">
                {step > 0 && <button type="button" data-focus="prev" className="v7-pill" onClick={() => { focus.current = 'prev'; dispatch({ type: 'prev' }) }}>{p('demo.prev')}</button>}
                {step === 3
                  ? <button type="button" data-focus="next" className="v7-pill v7-pill--solid" onClick={() => { focus.current = 'next'; dispatch({ type: 'restart' }) }}>{p('demo.restart')}</button>
                  : <button type="button" data-focus="next" className="v7-pill v7-pill--solid" disabled={blocked} aria-describedby={blocked ? 'v7-demo-choose' : undefined} onClick={() => { focus.current = 'next'; dispatch({ type: 'next' }) }}>{p('demo.next')}</button>}
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
