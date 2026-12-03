// ES-422: textos de la portada v7. Aparte de landingContent.ts para que su JSON no entre en la carga inicial: lo importan solo los
// componentes de la v7 (que se cargan de forma diferida). Las claves compartidas con la portada actual se resuelven como siempre.
import v7 from '../../../shared/landing-content-v7.json' with { type: 'json' }
import { landingText, type LandingLanguage, type LandingValues } from './landingContent.ts'

export function landingV7Text(key: string, lang: LandingLanguage, values?: LandingValues | null): string {
  const entry = v7.find(item => item.key === key)
  if (!entry) return landingText(key, lang, values)
  const value = values?.[key]
  return typeof value === 'string' && value.trim() ? value : entry[lang]
}
