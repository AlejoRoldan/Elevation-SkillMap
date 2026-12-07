// ES-425 · Cierre con acceso. ES-446: con el paisaje animado del amanecer (el mismo motor del héroe, sin primer plano) y el texto centrado sobre un velo.
// El segundo lienzo se crea solo cuando el cierre está cerca de la pantalla; fuera de ella, con la pestaña oculta, en pausa o con movimiento reducido no dibuja en bucle.
// ES-443: la frase de mayores de 18 solo sale si la clave está en el catálogo; «¿Eres profesional…?» es un enlace discreto.
import { Link } from 'react-router-dom'
import { AmanecerScene } from '../amanecer/AmanecerScene'
import { useNearViewport } from './useNearViewport'
import './secciones.css'
import './Closing.css'

export function Closing({ text, optional, professionals, paused = false }: { text: (key: string) => string; optional: (key: string) => string; professionals: boolean; paused?: boolean }) {
  const t = (key: string) => text(`landing.portada.${key}`)
  const adults = optional('landing.portada.adults')
  const [section, near] = useNearViewport<HTMLElement>()
  return (
    <section ref={section} className="v7-sec v7-final" aria-labelledby="v7-final">
      <div className="v7-final__scene" aria-hidden="true">
        {near && <AmanecerScene stage={2} paused={paused} status="" low birds speed={5} from={0.25} reach={0.16} />}
      </div>
      <div className="v7-final__wrap">
        <h2 id="v7-final">{t('entry.title')}</h2>
        <p>{t('entry.body')}</p>
        <div className="v7-actions">
          <Link className="v7-btn" to="/login?mode=register">{text('landing.portada.cta_create')}</Link>
          <Link className="v7-btn v7-btn--ghost" to="/login">{t('next.signin')}</Link>
        </div>
        {adults && <p className="v7-final__adults">{adults}</p>}
        {professionals && <p className="v7-final__pro"><Link to="/profesionales">{t('entry.pro')}</Link></p>}
      </div>
    </section>
  )
}
