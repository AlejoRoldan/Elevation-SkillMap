// ES-446: pie aprobado (portada v7 y páginas legales): la frase «No es terapia…» a la izquierda y los tres enlaces a la derecha, en una sola franja.
// Los textos salen del catálogo `landing.*` (con lo que guarde administración); aquí no se escribe ninguno.
import { Link } from 'react-router-dom'
import './footer-v7.css'

export function FooterV7({ text, label }: { text: (key: string) => string; label: string }) {
  return (
    <footer className="v7-ft">
      <span>{text('landing.portada.not.1')}</span>
      <nav aria-label={label}>
        <Link to="/manifiesto">{text('landing.portada.footer.manifest')}</Link>
        <Link to="/privacidad">{text('landing.trust.policy')}</Link>
        <Link to="/terminos">{text('landing.portada.footer.terms')}</Link>
      </nav>
    </footer>
  )
}
