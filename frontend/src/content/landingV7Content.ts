// ES-422: textos de la portada v7. Aparte de landingContent.ts para que su JSON no entre en la carga inicial: lo importan solo los
// componentes de la v7 (que se cargan de forma diferida). Las claves compartidas con la portada actual se resuelven como siempre.
import v7 from '../../../shared/landing-content-v7.json' with { type: 'json' }
import { hasLandingKey, landingText, type LandingLanguage, type LandingValues } from './landingContent.ts'

export function landingV7Text(key: string, lang: LandingLanguage, values?: LandingValues | null): string {
  const entry = v7.find(item => item.key === key)
  if (!entry) return landingText(key, lang, values)
  const value = values?.[key]
  return typeof value === 'string' && value.trim() ? value : entry[lang]
}

/** ES-443: texto de una clave que puede no estar todavía en el catálogo (p. ej. la frase de 18+ hasta que se publique): devuelve '' si no existe; nunca se inventa. */
export function landingV7Optional(key: string, lang: LandingLanguage, values?: LandingValues | null): string {
  return v7.some(item => item.key === key) || hasLandingKey(key) ? landingV7Text(key, lang, values) : ''
}
