// ES-444: enlaces legales del pie de las páginas con el estilo v7 (los tres, con su nombre completo; la frase «no es terapia…» la pone el pie del marco).
import { Link } from 'react-router-dom'
import { useLanguage } from '../i18n/useLanguage'

export function LegalFooter() {
  const { t } = useLanguage()
  return (
    <nav className="lgv7-foot" aria-label={t('legalui.footerAria')}>
      <Link to="/privacidad">{t('legalui.footerPrivacy')}</Link>
      <Link to="/terminos">{t('legalui.footerTerms')}</Link>
      <Link to="/manifiesto">{t('legalui.footerManifest')}</Link>
    </nav>
  )
}
