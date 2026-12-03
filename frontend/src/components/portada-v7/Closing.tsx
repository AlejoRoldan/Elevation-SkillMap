// ES-425 · Cierre con acceso. Sin la frase de mayores de 18 (espera a ES-409). El fondo usa los colores del amanecer, sin segundo lienzo.
import { Link } from 'react-router-dom'
import './secciones.css'
import './Closing.css'

export function Closing({ text, professionals }: { text: (key: string) => string; professionals: boolean }) {
  const t = (key: string) => text(`landing.portada.${key}`)
  return (
    <section className="v7-sec v7-final" aria-labelledby="v7-final">
      <h2 id="v7-final">{t('entry.title')}</h2>
      <p>{t('entry.body')}</p>
      <div className="v7-actions">
        <Link className="v7-btn" to="/login?mode=register">{text('landing.portada.cta_create')}</Link>
        <Link className="v7-btn v7-btn--ghost" to="/login">{t('next.signin')}</Link>
      </div>
      {professionals && <p><Link to="/profesionales">{t('entry.pro')}</Link></p>}
    </section>
  )
}
