// ES-425 · Privacidad: frase grande, tres hechos y el detalle plegado. Textos corregidos (QA 13048 / ES-412), PENDIENTES de aprobación del PO.
import { Link } from 'react-router-dom'
import './secciones.css'
import './Privacy.css'

export function Privacy({ text }: { text: (key: string) => string }) {
  const t = (key: string) => text(`landing.portada.privacy.${key}`)
  return (
    <section className="v7-sec v7-band" aria-labelledby="v7-privacy">
      <p className="v7-tag">{t('title')}</p>
      <h2 id="v7-privacy">{t('1')}</h2>
      <h3>{t('know')}</h3>
      <ul className="v7-facts">{['share', '4', '3'].map(key => <li key={key}>{t(key)}</li>)}</ul>
      <details className="v7-more">
        <summary>{t('more')}</summary>
        {['ai_permission', '2', '5', 'deletion'].map(key => <p key={key}>{t(key)}</p>)}
      </details>
      <p className="v7-notice">{t('pending')} <Link to="/privacidad">{text('landing.trust.policy')}</Link></p>
    </section>
  )
}
