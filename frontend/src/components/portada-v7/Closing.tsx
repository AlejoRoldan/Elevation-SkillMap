// ES-425 · Cierre con acceso. El fondo usa los colores del amanecer, sin segundo lienzo.
// ES-443: la frase de mayores de 18 (misma etiqueta que en el héroe) solo sale si la clave ya está en el catálogo; «¿Eres profesional…?» es un enlace discreto.
import { Link } from 'react-router-dom'
import './secciones.css'
import './Closing.css'

export function Closing({ text, optional, professionals }: { text: (key: string) => string; optional: (key: string) => string; professionals: boolean }) {
  const t = (key: string) => text(`landing.portada.${key}`)
  const adults = optional('landing.portada.adults')
  return (
    <section className="v7-sec v7-final" aria-labelledby="v7-final">
      <h2 id="v7-final">{t('entry.title')}</h2>
      <p>{t('entry.body')}</p>
      <div className="v7-actions">
        <Link className="v7-btn" to="/login?mode=register">{text('landing.portada.cta_create')}</Link>
        <Link className="v7-btn v7-btn--ghost" to="/login">{t('next.signin')}</Link>
      </div>
      {adults && <p className="v7-final__adults">{adults}</p>}
      {professionals && <p className="v7-final__pro"><Link to="/profesionales">{t('entry.pro')}</Link></p>}
    </section>
  )
}
