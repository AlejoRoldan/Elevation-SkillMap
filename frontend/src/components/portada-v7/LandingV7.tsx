// ES-419: contenedor de la portada v7 «amanecer» (diseño aprobado en ES-408). Aquí van el marco, los estilos y los HUECOS con sus anclas; la escena es de ES-418 y las secciones, de los tickets D–F.
// Solo usa textos que ya existen en el catálogo `landing.*`; las claves nuevas llegan con su ticket.
import { useEffect, useState } from 'react'
import { legalUiCopy } from '../../legal/legalUiCopy'
import { FooterV7 } from './FooterV7'
import { PublicFrame } from '../../shell/frames'
import { professionalsEnabled } from '../../content/landingProfessionals'
import { trustFaqEnabled } from '../../content/landingTrustFaq'
import { useScrollToHash } from '../portada/useScrollToHash'
import HeroV7 from './HeroV7'
import Demostracion from './Demostracion'
import QueHacemos from './QueHacemos'
import { landingV7Optional, landingV7Text } from '../../content/landingV7Content'
import type { LandingLanguage, LandingValues } from '../../content/landingContent'
import './landing-v7.css'
import { Journey } from './Journey'
import { Privacy } from './Privacy'
import { Today } from './Today'
import { Professional } from './Professional'
import { Faq } from './Faq'
import { Closing } from './Closing'
import './anchos-v7.css' // ES-442: la última, para ganar a las hojas de cada sección

export default function LandingV7({ lang, values }: { lang: LandingLanguage; values: LandingValues | null }) {
  // ES-422: las claves de la v7 viven en landing-content-v7.json (bloque diferido); las compartidas se resuelven como siempre. Los huecos reciben este `text`.
  const text = (key: string) => landingV7Text(key, lang, values)
  const optional = (key: string) => landingV7Optional(key, lang, values) // ES-443: claves que pueden no estar aún en el catálogo
  const professionals = professionalsEnabled(import.meta.env.VITE_ENABLE_LANDING_PROFESSIONALS)
  const trust = trustFaqEnabled(import.meta.env.VITE_ENABLE_LANDING_TRUST_FAQ)
  useScrollToHash()
  const [paused, setPaused] = useState(false) // ES-446: «Pausar animación» detiene el héroe y el paisaje del cierre
  // ES-426: título de la pestaña por idioma; al salir de la portada vuelve el que había.
  const title = text('landing.portada.page_title')
  useEffect(() => { const before = document.title; document.title = title; return () => { document.title = before } }, [title])
  return (
    <PublicFrame migrated mobileMenu footer={<FooterV7 text={text} label={legalUiCopy[lang].footerAria} />}>
      <div className="v7">
        <HeroV7 text={text} optional={optional} paused={paused} onTogglePause={() => setPaused(value => !value)} />
        {/* Huecos de las secciones (D–F). Se conservan las anclas enlazadas hoy y las banderas de profesionales y confianza. */}
        <div id="como-funciona" data-slot="como-funciona" tabIndex={-1}><QueHacemos text={text} /></div>
        <div id="ejemplo" data-slot="demostracion" tabIndex={-1}><Demostracion text={text} /></div>
        <div id="recorrido" data-slot="recorrido" tabIndex={-1}><Journey text={text} /></div>
        {/* ES-426: la privacidad en palabras simples se ve siempre; la bandera de confianza solo gobierna las preguntas */}
        <div id="privacidad" data-slot="privacidad" tabIndex={-1}><Privacy text={text} /></div>
        <div data-slot="disponible"><Today text={text} /></div>
        {professionals && <div data-slot="profesionales"><Professional text={text} /></div>}
        {trust && <div data-slot="preguntas"><Faq text={text} /></div>}
        <div data-slot="cierre"><Closing text={text} optional={optional} professionals={professionals} paused={paused} /></div>
      </div>
    </PublicFrame>
  )
}
