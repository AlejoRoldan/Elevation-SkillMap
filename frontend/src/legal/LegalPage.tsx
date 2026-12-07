// ES-301: páginas públicas /privacidad y /terminos (mismo componente). Texto de legalCopy.ts (o el publicado en la base, ES-336), SIN revisión legal mientras haya marcadores.
// ES-444: presentación con el estilo de la portada v7 (diseño aprobado el 6-dic-2026, ES-408 / PR #481): columna de lectura con índice, píldora de estado, resumen de pendientes y huecos con etiqueta.
// El texto legal va TAL CUAL; solo cambia cómo se ven los huecos. Mientras haya marcadores la página lleva <meta name="robots" content="noindex"> (condición de Infra en ES-301).
import { Fragment, useEffect, useMemo, useRef } from 'react'
import { Link } from 'react-router-dom'
import { useLanguage } from '../i18n/useLanguage'
import { PublicFrame } from '../shell/frames'
import '../components/portada-v7/landing-v7.css' // tokens y cabecera en píldora de la v7 (los comparte el marco con .lgv7)
import { LEGAL, type LegalDoc } from './legalCopy.ts'
import { contentHasMarkers, hasMarkers } from './markup.tsx'
import { buildModel, countByKind, type Block, type Pending, type Token, type TodoKind } from './legalDoc.ts'
import { LegalFooter } from './LegalFooter.tsx'
import { jumpTo, useActiveSection } from './useSectionNav.ts'
import { useLegalContent } from './useLegalContent.ts'
import './legal-v7.css'

const KIND_KEY = { c: 'legalui.kindC', v: 'legalui.kindV', l: 'legalui.kindL' } as const satisfies Record<TodoKind, string>
const COUNT_KEY = { c: 'legalui.countC', v: 'legalui.countV', l: 'legalui.countL' } as const satisfies Record<TodoKind, string>

function Tokens({ tokens, label }: { tokens: Token[]; label: (kind: TodoKind) => string }) {
  return (
    <>
      {tokens.map((token, index) => {
        if (token.type === 'strong') return <strong key={index}>{token.text}</strong>
        if (token.type === 'todo') return <mark key={index} id={token.id} tabIndex={-1} className={`lg-todo lgv7-todo lgv7-todo--${token.kind}`}><b>{label(token.kind)}</b>{token.body && <> {token.body}</>}</mark>
        return <Fragment key={index}>{token.text}</Fragment>
      })}
    </>
  )
}

function Blocks({ blocks, label }: { blocks: Block[]; label: (kind: TodoKind) => string }) {
  return (
    <>
      {blocks.map((block, index) => {
        if (block.type === 'p') return <p key={index}><Tokens tokens={block.tokens} label={label} /></p>
        const items = block.items.map((item, i) => <li key={i}><Tokens tokens={item} label={label} /></li>)
        return block.type === 'ul' ? <ul key={index}>{items}</ul> : <ol key={index}>{items}</ol>
      })}
    </>
  )
}

function PendingSummary({ pending, label, count }: { pending: Pending[]; label: (kind: TodoKind) => string; count: (kind: TodoKind) => string }) {
  const { t } = useLanguage()
  const totals = countByKind(pending)
  return (
    <details className="lgv7-pend">
      <summary>
        <span>{t('legalui.pending')}: {pending.length}</span>
        {(['c', 'v', 'l'] as const).filter(kind => totals[kind]).map(kind => <span key={kind} className="lgv7-pill"><i className={`lgv7-dot lgv7-dot--${kind}`} aria-hidden="true" />{totals[kind]} {count(kind)}</span>)}
      </summary>
      <ul>
        {pending.map(item => (
          <li key={item.id}><a href={`#${item.id}`} onClick={event => jumpTo(event, item.id)}><i className={`lgv7-dot lgv7-dot--${item.kind}`} aria-hidden="true" /><span><b>{label(item.kind)}</b>{item.body && <> · {item.body}</>}</span></a></li>
        ))}
      </ul>
    </details>
  )
}

export function LegalPage({ doc }: { doc: LegalDoc }) {
  const { lang, t } = useLanguage()
  // ES-336: el texto publicado en la base si llega y es válido; mientras tanto (o si falla) el empaquetado en legalCopy.ts: nunca una página vacía.
  const { content } = useLegalContent(doc, lang)
  const other = LEGAL[lang][doc === 'privacy' ? 'terms' : 'privacy']
  const model = useMemo(() => buildModel(doc, content), [doc, content])
  const markers = contentHasMarkers(content) || hasMarkers(doc, lang === 'es' ? 'en' : 'es')
  const label = (kind: TodoKind) => t(KIND_KEY[kind])
  const count = (kind: TodoKind) => t(COUNT_KEY[kind])
  const active = useActiveSection(model.toc.map(item => item.id))
  const tocMobile = useRef<HTMLDetailsElement>(null)
  useEffect(() => { document.title = `${content.title} · Elevation` }, [content.title])
  useEffect(() => {
    if (!markers) return
    const meta = document.createElement('meta'); meta.name = 'robots'; meta.content = 'noindex'; document.head.appendChild(meta)
    return () => { meta.remove() }
  }, [markers])
  const toc = (mobile: boolean) => model.toc.map(item => (
    <li key={item.id}><a href={`#${item.id}`} aria-current={!mobile && active === item.id ? 'true' : undefined} onClick={event => jumpTo(event, item.id, () => { if (mobile && tocMobile.current) { tocMobile.current.open = false } })}>{item.heading}</a></li>
  ))
  return (
    <PublicFrame migrated mobileMenu termsLink footer={<LegalFooter />}>
      <div className="lgv7">
        <div className="lgv7-doc">
          {model.toc.length > 0 && <nav className="lgv7-toc" aria-label={t('legalui.toc')}><p className="lgv7-toc__h">{t('legalui.toc')}</p><ol>{toc(false)}</ol></nav>}
          <div>
            <div className="lgv7-head">
              <h1 id="lg-title" tabIndex={-1}>{model.title}</h1>
              <div className="lgv7-meta"><span className={model.pending.length > 0 ? 'lgv7-pill lgv7-pill--draft' : 'lgv7-pill'}>{model.draft}</span></div>
              {model.pending.length > 0 && <PendingSummary pending={model.pending} label={label} count={count} />}
            </div>
            {model.toc.length > 0 && <details className="lgv7-tocm" ref={tocMobile}><summary>{t('legalui.toc')}</summary><ol>{toc(true)}</ol></details>}
            <article className={doc === 'terms' ? 'lgv7-art lgv7-art--terms' : 'lgv7-art'} aria-labelledby="lg-title">
              {model.sections.map((section, index) => (
                <section key={index} className="lgv7-sec">
                  {section.heading && section.id && <h2 id={section.id} tabIndex={-1}>{section.heading}</h2>}
                  <Blocks blocks={section.blocks} label={label} />
                </section>
              ))}
            </article>
            <nav className="lgv7-after" aria-label={content.also}>
              <Link to={doc === 'privacy' ? '/terminos' : '/privacidad'}>{other.title}</Link>
              <Link to="/login?mode=register">{content.backToRegister}</Link>
            </nav>
          </div>
        </div>
      </div>
    </PublicFrame>
  )
}
