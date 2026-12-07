// ES-444 / ES-446: pie de las páginas legales: el mismo de la portada v7, con los textos del catálogo (y lo que guarde administración).
import { FooterV7 } from '../components/portada-v7/FooterV7'
import { landingV7Text } from '../content/landingV7Content'
import { useLandingContent } from '../content/useLandingContent'
import { useLanguage } from '../i18n/useLanguage'

export function LegalFooter() {
  const { lang, t } = useLanguage()
  const { values } = useLandingContent(lang)
  return <FooterV7 text={key => landingV7Text(key, lang, values)} label={t('legalui.footerAria')} />
}
