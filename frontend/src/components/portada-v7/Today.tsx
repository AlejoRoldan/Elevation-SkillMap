// ES-425 · «Disponible hoy»: una sola escala de estado (Disponible / En preparación). Rutas, en preparación mientras no haya catálogo real.
import { TODAY_ROWS } from './filas'
import './secciones.css'
import './Today.css'

export function Today({ text }: { text: (key: string) => string }) {
  const t = (key: string) => text(`landing.portada.today.${key}`)
  return (
    <section className="v7-sec" aria-labelledby="v7-today">
      <p className="v7-tag">{text('landing.portada.nav.today')}</p>
      <h2 id="v7-today">{t('title')}</h2>
      <ul className="v7-today">
        {TODAY_ROWS.map(({ key, ready, note }) => (
          <li key={key}>
            <span>{t(key)}{note && <small>{t(note)}</small>}</span>
            <span className={ready ? 'v7-badge' : 'v7-badge v7-badge--soon'}>{text(ready ? 'landing.status.available' : 'landing.status.soon')}</span>
          </li>
        ))}
      </ul>
      <div className="v7-card">
        <h3>{text('landing.next.pilot.title')}</h3>
        <p>{text('landing.next.pilot.body')}</p>
      </div>
    </section>
  )
}
