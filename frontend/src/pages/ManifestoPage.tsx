// ES-207: lectura pública del manifiesto ético activo (sin sesión). Texto plano en párrafos, nunca HTML.
// ES-444: la lectura pública (sin sesión de junta) usa el estilo v7; con sesión de junta se conserva el marco de la junta tal cual.
// El servidor solo entrega versión, texto y fecha de publicación (GET /api/manifest/active); la edición vive en /admin/manifest.
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLanguage } from '../i18n/useLanguage'
import { formatDate } from '../i18n/format'
import { Banner } from '../cartografia/pieces'
import { Button } from '../cartografia/controls'
import { BoardFrame, PublicFrame } from '../shell/frames'
import { AmanecerScene } from '../components/amanecer/AmanecerScene'
import { LegalFooter } from '../legal/LegalFooter'
import '../components/portada-v7/landing-v7.css' // ES-444: tokens y cabecera en píldora de la v7 (los comparte el marco con .lgv7)
import '../legal/legal-v7.css'
import './manifesto.css'

const API = import.meta.env.VITE_BACKEND_URL ?? (import.meta.env.DEV ? 'http://localhost:8080' : '')

type Manifesto = { version: string; content: string; contentEn: string | null; publishedAt: string | null }
type State = { status: 'loading' } | { status: 'empty' } | { status: 'error' } | { status: 'ready'; manifesto: Manifesto }

const hasSession = () => { try { return Boolean(localStorage.getItem('elevation_token')) && localStorage.getItem('elevation_role') === 'board' } catch { return false } }

/** Párrafos separados por líneas en blanco; los saltos simples dentro de un párrafo se conservan (CSS pre-line). */
const splitParagraphs = (content: string) => content.split(/\n\s*\n/).map(part => part.trim()).filter(Boolean)

function isManifesto(value: unknown): value is Manifesto {
  if (!value || typeof value !== 'object') return false
  const data = value as Record<string, unknown>
  return typeof data.version === 'string' && typeof data.content === 'string' && (data.publishedAt == null || typeof data.publishedAt === 'string')
}

export function ManifestoPage() {
  const { lang, t } = useLanguage()
  const [state, setState] = useState<State>({ status: 'loading' })
  const load = useCallback(async (signal?: AbortSignal) => {
    setState({ status: 'loading' })
    try {
      const res = await fetch(`${API}/api/manifest/active`, { signal })
      if (!res.ok) throw new Error('http')
      const data: unknown = await res.json()
      if (data && typeof data === 'object' && (data as { content?: unknown }).content === null) { setState({ status: 'empty' }); return }
      if (!isManifesto(data) || !data.content.trim()) throw new Error('shape')
      const en = (data as { contentEn?: unknown }).contentEn // E45-1: opcional; ausente o vacío = no hay versión en inglés
      setState({ status: 'ready', manifesto: { version: data.version, content: data.content, contentEn: typeof en === 'string' && en.trim() ? en : null, publishedAt: data.publishedAt ?? null } })
    } catch (error) {
      if (signal?.aborted || (error instanceof DOMException && error.name === 'AbortError')) return
      setState({ status: 'error' })
    }
  }, [])
  useEffect(() => { const controller = new AbortController(); void load(controller.signal); return () => controller.abort() }, [load])

  const board = hasSession()
  // E45-1: en inglés se muestra la versión en inglés si existe; si no, el texto en español con un aviso y lang="es" en el cuerpo (lectores de pantalla pronuncian bien).
  const fallback = lang === 'en' && state.status === 'ready' && !state.manifesto.contentEn
  const body = state.status === 'ready' ? (lang === 'en' && state.manifesto.contentEn ? state.manifesto.contentEn : state.manifesto.content) : ''
  const date = state.status === 'ready' && state.manifesto.publishedAt ? formatDate(state.manifesto.publishedAt, lang, { dateStyle: 'long' }) : ''
  const meta = state.status === 'ready' ? (date ? t('manifest_public_version', { version: state.manifesto.version, date }) : state.manifesto.version) : ''
  const paragraphs = splitParagraphs(body)
  const heading = (className?: string) => <h1 id="manifesto-title" className={className}>{t('manifest_public_title')}</h1>
  const pageTitle = `${t('manifest_public_title')} · Elevation`
  useEffect(() => { document.title = pageTitle }, [pageTitle])
  if (!board) {
    // ES-444: sin manifiesto publicado, el paisaje «antes del amanecer» (la escena de la portada sin sol ni sendero) y el texto de siempre como estado vacío.
    const empty = state.status === 'empty'
    const back = <Link className="lgv7-btn" to="/">{t('manifest_public_back')}</Link>
    // QA-503-01: mientras carga no se pinta ninguna de las dos disposiciones (ni el pie): solo el aviso para lectores de pantalla; así nada visible cambia de sitio cuando llega el texto.
    if (state.status === 'loading') return <PublicFrame migrated mobileMenu termsLink><div className="lgv7" data-loading><p role="status" aria-live="polite" className="cg-sr">{t('manifest_public_loading')}</p></div></PublicFrame>
    return (
      <PublicFrame migrated mobileMenu termsLink>
        <div className="lgv7">
          {empty ? (
            <article className="lgv7-empty" aria-labelledby="manifesto-title">
              <div>
                {heading()}
                <p className="lgv7-empty__text">{t('manifest_public_empty')}</p>
                {back}
              </div>
              <div className="lgv7-frame"><AmanecerScene plain stage={0} paused status={t('legalui.dawnAlt')} /></div>
            </article>
          ) : (
            <article className="lgv7-doc lgv7-doc--one" aria-labelledby="manifesto-title">
              <div>
                <div className="lgv7-head">{heading()}</div>
                {state.status === 'error' && (
                  <div className="lgv7-alert" role="alert"><p>{t('manifest_public_error')}</p><button type="button" className="lgv7-btn" onClick={() => void load()}>{t('manifest_public_retry')}</button></div>
                )}
                {state.status === 'ready' && (
                  <>
                    <div className="lgv7-meta lgv7-version"><span className="lgv7-pill">{meta}</span></div>
                    {fallback && <div className="lgv7-meta lgv7-version"><span className="lgv7-pill lgv7-pill--draft">{t('manifest_public_en_missing')}</span></div>}
                    <div className="lgv7-art lgv7-body" lang={fallback ? 'es' : undefined}>{paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}</div>
                  </>
                )}
                <p className="lgv7-after">{back}</p>
              </div>
            </article>
          )}
          <LegalFooter />
        </div>
      </PublicFrame>
    )
  }
  return (
    <BoardFrame>
      <article className="manifesto" aria-labelledby="manifesto-title">
        {heading('cg-h1 manifesto__title')}
        {state.status === 'loading' && <p role="status" aria-live="polite" className="cg-muted">{t('manifest_public_loading')}</p>}
        {state.status === 'error' && (
          <Banner kind="error" title={t('manifest_public_error')}>
            <div className="cg-row"><Button onClick={() => void load()}>{t('manifest_public_retry')}</Button></div>
          </Banner>
        )}
        {state.status === 'empty' && <p className="manifesto__empty">{t('manifest_public_empty')}</p>}
        {state.status === 'ready' && (
          <>
            <p className="cg-tag manifesto__meta">{meta}</p>
            {fallback && <Banner kind="note" title={t('manifest_public_en_missing')} />}
            <div className="manifesto__body" lang={fallback ? 'es' : undefined}>
              {paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
            </div>
          </>
        )}
        <p className="manifesto__back"><Link className="cg-btn cg-btn--ghost" to="/">{t('manifest_public_back')}</Link></p>
      </article>
    </BoardFrame>
  )
}
