import '../skill-map/register.ts' // ES-232: catálogo de textos de esta pantalla (ya no va en el arranque)
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { PersonFrame } from '../shell/frames'
import { useLanguage } from '../i18n/useLanguage'
import { readSkillMap, SkillMapError, type MapFailure } from '../skill-map/api'
import { ConsentError, readBridgeStatus, revokeBridge, type BridgeStatus } from '../skill-map/consent'
import type { SkillMap } from '../skill-map/model'
import { MapGuide } from '../skill-map/MapAccess'
import { AiAnalysisPanel } from '../skill-map/AiAnalysisPanel'
import { MAX_SKILLS } from '../skill-map/aiProposalApi'
import { SectionBoundary } from '../components/RouteErrorBoundary'
import { RadarBoard } from '../skill-map/RadarView'
import { SkillDetail, TerritoryList } from '../skill-map/SkillViews'
import { ReliefMap } from '../skill-map/ReliefMap'
import { MapSummary } from '../skill-map/MapSummary'
import { noLevelAnywhere } from '../skill-map/status'
import { resolveTerritories, territories } from '../skill-map/territories'
import '../skill-map/skillMap.css'
import '../skill-map/radar.css'
import '../skill-map/mapCartografia.css' // ES-160: el mapa usa los tokens de Cartografía (claro/oscuro)
import '../skill-map/aiCartografia.css' // ES-161: panel de análisis con IA y diálogo de revocación
import '../skill-map/mapV7.css'

const backend = import.meta.env.VITE_BACKEND_URL ?? (import.meta.env.DEV ? 'http://localhost:8080' : '')
const mapV7 = import.meta.env.VITE_ENABLE_LANDING_V7 === 'true'
const readToken = () => { try { return localStorage.getItem('elevation_token') ?? '' } catch { return '' } }
type PageState = { status: 'loading' } | { status: 'ready'; map: SkillMap; token: string } | { status: 'error'; reason: MapFailure }
type Revoke = 'idle' | 'confirm' | 'saving' | 'done' | 'error' | 'expired' | 'unsure' | 'not_seen' | 'checking'

/** Ruta /app/skill-map: la pantalla ya migrada a Cartografía, dentro del marco de persona (ES-153). Las demás pantallas de /app/* siguen con su encabezado hasta su historia. */
export function SkillMapPage() {
  return <PersonFrame migrated><SkillMapContent /></PersonFrame>
}

function SkillMapContent() {
  const { t, lang } = useLanguage()
  const [state, setState] = useState<PageState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [selected, setSelected] = useState<string | null>(null)
  // ES-160: tres vistas — Relieve (por defecto), Lista por territorios y Radar. El radar sigue disponible por decisión del PO (comentario 10961).
  const [view, setView] = useState<'relief' | 'list' | 'radar'>('relief')
  const [ai, setAi] = useState<string[] | null>(null)
  const aiRef = useRef<HTMLDivElement>(null)
  const [bridge, setBridge] = useState<BridgeStatus | 'loading'>('loading')
  const [revoke, setRevoke] = useState<Revoke>('idle')
  const [saved, setSaved] = useState('')
  const errorRef = useRef<HTMLDivElement>(null)
  const detailRef = useRef<HTMLDivElement>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const revokeButton = useRef<HTMLButtonElement>(null)
  const checkButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const controller = new AbortController()
    const token = readToken()
    void readSkillMap({ baseUrl: backend, token, signal: controller.signal }).then(map => {
      if (controller.signal.aborted) return
      if (readToken() !== token) { setState({ status: 'error', reason: 'expired' }); return }
      setState({ status: 'ready', map, token })
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setState({ status: 'error', reason: error instanceof SkillMapError ? error.reason : 'load_error' })
    })
    void readBridgeStatus({ baseUrl: backend, token, signal: controller.signal }).then(setBridge).catch(() => { if (!controller.signal.aborted) setBridge('unknown') })
    return () => controller.abort()
  }, [attempt])
  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (event.key === 'elevation_token' || event.key === null) {
        setState({ status: 'loading' }); setSelected(null); setBridge('loading'); setRevoke('idle')
        setAttempt(value => value + 1)
      }
    }
    window.addEventListener('storage', changed)
    return () => window.removeEventListener('storage', changed)
  }, [])
  useEffect(() => { if (state.status === 'error') errorRef.current?.focus() }, [state.status])
  useEffect(() => {
    const dialog = dialogRef.current; if (!dialog) return
    if (revoke === 'confirm' || revoke === 'saving') { if (!dialog.open) dialog.showModal() } else if (dialog.open) dialog.close()
  }, [revoke])
  // E249-1: el foco se coloca DESPUÉS de renderizar el resultado y de cerrar el diálogo modal (un setTimeout 0 corría con el botón aún deshabilitado y el foco caía a body).
  // «Sin confirmar» → «Comprobar»; error / sesión vencida / «todavía no lo vemos» → «Revocar todos» (habilitado); «Listo» deja «Revocar todos» deshabilitado → la región principal.
  useEffect(() => {
    if (revoke === 'unsure') { checkButton.current?.focus(); return }
    if (revoke !== 'done' && revoke !== 'error' && revoke !== 'expired' && revoke !== 'not_seen') return
    const button = revokeButton.current
    if (button && !button.disabled) button.focus(); else document.getElementById('main')?.focus()
  }, [revoke])
  const refresh = () => { setState({ status: 'loading' }); setSelected(null); setBridge('loading'); setRevoke('idle'); setAttempt(value => value + 1) }
  const pick = (key: string) => {
    setSelected(key); setSaved('')
    window.setTimeout(() => detailRef.current?.scrollIntoView({ block: 'nearest', behavior: 'auto' }), 0)
  }
  const register = (key: string) => { pick(key); window.setTimeout(() => detailRef.current?.focus(), 0) }
  const aiOpener = useRef<HTMLElement | null>(null)
  const openAi = (keys: string[]) => { aiOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null; setAi(keys); window.setTimeout(() => aiRef.current?.scrollIntoView({ block: 'nearest', behavior: 'auto' }), 0) }
  // ES-161: al cerrar el panel el foco vuelve al botón que lo abrió (si sigue en pantalla).
  const closeAi = () => { setAi(null); window.setTimeout(() => { const target = aiOpener.current; aiOpener.current = null; if (target?.isConnected) target.focus() }, 0) }
  // Se vuelve a leer el mapa SIN pasar por «cargando» tras guardar propuestas de la IA (para no desmontar el panel con el resultado) y tras «Revocar todos» (QA H-86-03).
  const reloadMap = async () => {
    const token = readToken(); if (!token) return
    try { const next = await readSkillMap({ baseUrl: backend, token }); if (readToken() === token) setState({ status: 'ready', map: next, token }) } catch { /* el siguiente «Actualizar mapa» lo reintenta */ }
  }
  const close = () => { setRevoke('idle'); window.setTimeout(() => revokeButton.current?.focus(), 0) }
  const finish = () => { setBridge('revoked'); setRevoke('done'); void reloadMap() }
  // ES-249: si la respuesta de «Revocar todos» se pierde, el servidor pudo haber retirado el permiso igual (el PUT es idempotente): se relee el estado real antes de informar.
  const verify = async () => {
    setRevoke('checking')
    try {
      const real = await readBridgeStatus({ baseUrl: backend, token: readToken(), signal: AbortSignal.timeout(15000) })
      if (real === 'revoked') finish()
      else if (real === 'granted' || real === 'outdated') { setBridge(real); setRevoke('not_seen') }
      else setRevoke('unsure')
    } catch (error) { setRevoke(error instanceof ConsentError && error.reason === 'expired' ? 'expired' : 'unsure') }
  }
  const confirm = async () => {
    setRevoke('saving')
    try { await revokeBridge({ baseUrl: backend, token: readToken() }); finish() }
    catch (error) {
      if (error instanceof ConsentError && error.reason === 'unsure') { await verify(); return }
      setRevoke(error instanceof ConsentError && error.reason === 'expired' ? 'expired' : 'error')
    }
  }
  // Never paint a response belonging to a token that has since changed.
  const map = state.status === 'ready' && state.token === readToken() ? state.map : null
  const error = state.status === 'error' ? state.reason : state.status === 'ready' && !map ? 'expired' : null
  const skill = map?.skills.find(item => item.skillKey === selected) ?? null
  // H-86-02: sin ninguna capacidad con territorio no se dibujan cinco recuadros vacíos: se muestra el aviso y la lista.
  const noTerritories = !!map && map.skills.length > 0 && resolveTerritories(map.skills, territories).groups.every(group => group.skills.length === 0)
  const nothingToRevoke = bridge === 'revoked' || bridge === 'undecided'
  const message = revoke === 'done' ? t('skill_map.revoke_done') : revoke === 'error' ? t('skill_map.revoke_error') : revoke === 'expired' ? t('skill_map.expired')
    : revoke === 'checking' ? t('skill_map.revoke_checking') : revoke === 'unsure' ? t('skill_map.revoke_unsure') : revoke === 'not_seen' ? t('skill_map.revoke_not_seen') : nothingToRevoke ? t('skill_map.revoke_none') : ''
  // El marco (PersonFrame, ES-153) pone el encabezado, «Saltar al contenido», el <main> y el pie; aquí solo va el contenido de la pantalla.
  return <div className={mapV7 ? 'skill-map-scope cg-map skill-map-v7' : 'skill-map-scope cg-map'} data-loading={state.status === 'loading' ? '' : undefined}>
    <div className="skill-map-main">
      <Link to="/app/dashboard" className="elv-link skill-map-back">{t('skill_map.back')}</Link>
      <div className="skill-map-title">
        <div>
          <p className="skill-map-eyebrow">{t('skill_map.eyebrow')}</p>
          <h1>{t('skill_map.title')}</h1>
          <p className="skill-map-intro">{t('skill_map.intro')}</p>
        </div>
        <div className="skill-map-tools">
          <div className="skill-map-views" role="group" aria-label={t('skill_map.views')}>
            <button type="button" aria-pressed={view === 'relief'} onClick={() => setView('relief')}>{t('skill_map.view_relief')}</button>
            <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')}>{t('skill_map.view_list_short')}</button>
            <button type="button" aria-pressed={view === 'radar'} onClick={() => setView('radar')}>{t('skill_map.view_radar')}</button>
          </div>
          {/* ES-317: el botón ocupa su sitio desde la carga (deshabilitado, como «Actualizar mapa»); si aparecía al llegar el mapa, la fila de herramientas cambiaba de líneas y empujaba el contenido (CLS). */}
          {view !== 'radar' && <button type="button" className="elv-btn skill-map-primary" disabled={state.status !== 'ready'} onClick={() => { if (state.status === 'ready') openAi(state.map.skills.slice(0, MAX_SKILLS).map(item => item.skillKey)) }}>{t('skill_map.ai_open')}</button>}
          <button type="button" className="elv-btn" ref={revokeButton} onClick={() => setRevoke('confirm')}
            disabled={bridge === 'loading' || nothingToRevoke || revoke === 'saving' || revoke === 'checking'}>{t('skill_map.revoke_all')}</button>
          <button type="button" className="elv-btn" onClick={refresh} disabled={state.status === 'loading'}>{t('skill_map.refresh')}</button>
        </div>
      </div>
      <p className="skill-map-reading">{t(view === 'radar' ? 'skill_map.radar_reading' : view === 'relief' ? 'skill_map.relief_reading' : 'skill_map.reading')}</p>
      <p role="status" aria-live="polite" className="skill-map-revoke-status">{message}</p>
      {revoke === 'unsure' && <button type="button" className="elv-btn" ref={checkButton} onClick={() => void verify()}>{t('skill_map.revoke_check')}</button>}
      {state.status === 'loading' && <p role="status" aria-live="polite">{t('skill_map.loading')}</p>}
      {error && <div ref={errorRef} tabIndex={-1} role="alert" className="skill-map-error">
        <p>{t(`skill_map.${error}`)}</p>
        {error === 'expired' ? <Link className="elv-link" to="/login">{t('skill_map.signin')}</Link>
          : error !== 'forbidden' && <button type="button" className="elv-btn" onClick={refresh}>{t('skill_map.retry')}</button>}
      </div>}
      {map && <>
        <p role="status" className="skill-map-catalog">{t('skill_map.catalog')}: {map.catalogVersion}</p>
        {map.skills.length === 0 ? <p role="status">{t('skill_map.empty')}</p> : <>
          {noLevelAnywhere(map.skills) && <MapGuide />}
          {view !== 'radar' && <MapSummary skills={map.skills} lang={lang} t={t} onRegister={register} />}
          {view === 'radar' ? <>
            <RadarBoard skills={map.skills} selected={selected} onSelect={pick} onRegister={register} onAnalyze={() => openAi(map.skills.slice(0, 8).map(item => item.skillKey))} lang={lang} t={t} />
          {ai && state.status === 'ready' && <div ref={aiRef}><SectionBoundary><AiAnalysisPanel skills={map.skills} initialKeys={ai} lang={lang} t={t} backend={backend} token={state.token}
            onSaved={reloadMap} onClose={closeAi} /></SectionBoundary></div>}
          <div ref={detailRef} tabIndex={-1} className="skill-map-detail-wrap" aria-live="polite">
            {skill ? <>{saved && <p role="status" className="skill-map-notice">{saved}</p>}<SectionBoundary resetKey={skill.skillKey}><SkillDetail skill={skill} catalogVersion={map.catalogVersion} territories={territories} lang={lang} t={t} onAnalyze={key => openAi([key])}
              self={{ backend, token: state.status === 'ready' ? state.token : '', onChanged: kind => { setSaved(t(kind === 'saved' ? 'skill_map.reg_saved' : 'skill_map.reg_retired')); setAttempt(value => value + 1) } }} /></SectionBoundary></>
              : <p className="skill-map-note">{t('skill_map.select_hint')}</p>}
          </div>
          </> : <>
            {noTerritories && <p role="status" className="skill-map-note skill-map-no-territories">{t('skill_map.no_territories')}</p>}
            <div className="skill-map-sheet">
              <div className="skill-map-sheet-main">
                {view === 'relief' && !noTerritories && <ReliefMap skills={map.skills} territories={territories} selected={selected} onSelect={pick} lang={lang} t={t} />}
                <TerritoryList skills={map.skills} territories={territories} selected={selected} onSelect={pick} lang={lang} t={t} />
              </div>
              <aside className="skill-map-sheet-side" aria-label={t('skill_map.detail')}>
            <div ref={detailRef} tabIndex={-1} className="skill-map-detail-wrap" aria-live="polite">
              {skill ? <>{saved && <p role="status" className="skill-map-notice">{saved}</p>}<SectionBoundary resetKey={skill.skillKey}><SkillDetail skill={skill} catalogVersion={map.catalogVersion} territories={territories} lang={lang} t={t} onAnalyze={key => openAi([key])}
                self={{ backend, token: state.status === 'ready' ? state.token : '', onChanged: kind => { setSaved(t(kind === 'saved' ? 'skill_map.reg_saved' : 'skill_map.reg_retired')); setAttempt(value => value + 1) } }} /></SectionBoundary></>
                : <p className="skill-map-note">{t('skill_map.select_hint')}</p>}
            </div>
              </aside>
            </div>
          {ai && state.status === 'ready' && <div ref={aiRef}><SectionBoundary><AiAnalysisPanel skills={map.skills} initialKeys={ai} lang={lang} t={t} backend={backend} token={state.token}
            onSaved={reloadMap} onClose={closeAi} /></SectionBoundary></div>}
          </>}
          <p className="skill-map-note">{t('skill_map.revoke_scope')}</p>
        </>}
      </>}
    </div>
    <dialog ref={dialogRef} className="skill-map-dialog" aria-labelledby="skill-map-revoke-title" onCancel={event => { event.preventDefault(); if (revoke !== 'saving') close() }}>
      <h2 id="skill-map-revoke-title">{t('skill_map.revoke_title')}</h2>
      <p>{t('skill_map.revoke_body')}</p>
      <div className="skill-map-dialog-actions">
        <button type="button" className="elv-btn" autoFocus onClick={close} disabled={revoke === 'saving'}>{t('skill_map.revoke_cancel')}</button>
        <button type="button" className="elv-btn skill-map-danger" onClick={() => void confirm()} disabled={revoke === 'saving'}>
          {revoke === 'saving' ? t('skill_map.revoke_saving') : t('skill_map.revoke_confirm')}
        </button>
      </div>
    </dialog>
  </div>
}
