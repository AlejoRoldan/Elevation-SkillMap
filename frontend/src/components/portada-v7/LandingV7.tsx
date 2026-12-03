// ES-419: contenedor de la portada v7 «amanecer» (diseño aprobado en ES-408). Aquí van el marco, los estilos y los HUECOS con sus anclas; la escena es de ES-418 y las secciones, de los tickets D–F.
// Solo usa textos que ya existen en el catálogo `landing.*`; las claves nuevas llegan con su ticket.
import { Link } from 'react-router-dom'
import { PublicFrame } from '../../shell/frames'
import { professionalsEnabled } from '../../content/landingProfessionals'
import { trustFaqEnabled } from '../../content/landingTrustFaq'
import { useScrollToHash } from '../portada/useScrollToHash'
import './landing-v7.css'

export default function LandingV7({ text }: { text: (key: string) => string }) {
  const p = (key: string) => text(`landing.portada.${key}`)
  const professionals = professionalsEnabled(import.meta.env.VITE_ENABLE_LANDING_PROFESSIONALS)
  const trust = trustFaqEnabled(import.meta.env.VITE_ENABLE_LANDING_TRUST_FAQ)
  useScrollToHash()
  return (
    <PublicFrame migrated mobileMenu>
      <div className="v7">
        <section className="v7-hero" data-slot="heroe" aria-labelledby="v7-title">
          {/* Hueco de la escena (ES-418): lienzo decorativo; lo que dice la escena va en texto */}
          <div className="v7-scene" data-slot="escena" aria-hidden="true" />
          <div className="v7-hero__text">
            <h1 id="v7-title">{p('hero_pre')} <em>{p('hero_em')}</em></h1>
            <p>{p('lead')}</p>
            <Link className="v7-btn" to="/login?mode=register">{p('cta_create')}</Link>
          </div>
        </section>
        {/* Huecos de las secciones (D–F). Se conservan las anclas enlazadas hoy y las banderas de profesionales y confianza. */}
        <div id="como-funciona" data-slot="como-funciona" tabIndex={-1} />
        <div id="ejemplo" data-slot="demostracion" tabIndex={-1} />
        {trust && <div id="privacidad" data-slot="privacidad" tabIndex={-1} />}
        <div data-slot="disponible" />
        {professionals && <div data-slot="profesionales" />}
        {trust && <div data-slot="preguntas" />}
        <div id={trust ? undefined : 'privacidad'} data-slot="cierre" tabIndex={trust ? undefined : -1} />
      </div>
    </PublicFrame>
  )
}
