// ES-425 · Bloque para profesionales. Solo se monta con la bandera de profesionales.
import { Link } from 'react-router-dom'
import './secciones.css'
import './Professional.css'

export function Professional({ text }: { text: (key: string) => string }) {
  const t = (key: string) => text(`landing.portada.pro.${key}`)
  return (
    <section className="v7-sec v7-card v7-pro" aria-labelledby="v7-pro">
      <div>
        <h2 id="v7-pro">{t('title')}</h2>
        <p>{t('body')}</p>
      </div>
      <Link className="v7-btn v7-btn--ghost" to="/profesionales">{t('cta')}</Link>
    </section>
  )
}
