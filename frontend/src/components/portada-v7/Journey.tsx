// ES-425 · «El recorrido»: cinco paradas; la quinta (rutas) está en preparación y dice que el catálogo aún no está disponible.
import './secciones.css'
import './Journey.css'

const POINTS = [[10, 8], [30, 30], [50, 52], [70, 72], [90, 92]] as const
const y = (value: number) => 150 - value * 1.3
const path = (points: ReadonlyArray<readonly [number, number]>) => points.map(([x, v], i) => `${i ? 'L' : 'M'}${x * 10} ${y(v)}`).join(' ')

export function Journey({ text }: { text: (key: string) => string }) {
  const t = (key: string) => text(`landing.portada.${key}`)
  return (
    <section className="v7-sec" aria-labelledby="v7-journey">
      <p className="v7-tag">{t('nav.journey')}</p>
      <h2 id="v7-journey">{t('journey.title')}</h2>
      <p className="v7-lead">{t('journey.note')}</p>
      <div className="v7-profile" aria-hidden="true">
        <svg viewBox="0 0 1000 150" preserveAspectRatio="none">
          <path className="v7-profile__fill" d={`${path(POINTS.slice(0, 4))} L700 150 L100 150Z`} />
          <path className="v7-profile__line" d={path(POINTS.slice(0, 4))} />
          <path className="v7-profile__line v7-profile__line--soon" d={path(POINTS.slice(3))} />
        </svg>
        {POINTS.map(([x, v], i) => <span key={x} className={i === 4 ? 'v7-profile__pt v7-profile__pt--soon' : 'v7-profile__pt'} style={{ left: `${x}%`, bottom: `${v}%` }} />)}
      </div>
      <ol className="v7-ladder">
        {[1, 2, 3, 4, 5].map(n => (
          <li key={n} className={n === 5 ? 'v7-card v7-stop v7-stop--soon' : 'v7-card v7-stop'}>
            <span className="v7-stop__num" aria-hidden="true">{n}</span>
            <h3>{t(`journey.s${n}.t`)}{n === 5 && <> <span className="v7-badge v7-badge--soon">{text('landing.status.soon')}</span></>}</h3>
            <p>{t(`journey.s${n}.b`)}</p>
            <p className="v7-stop__get"><b>{t('journey.get')}</b> {t(`journey.s${n}.g`)}</p>
            {n === 5 && <p className="v7-notice">{t('routes.unavailable')}</p>}
          </li>
        ))}
      </ol>
    </section>
  )
}
