import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button, Card, Chip, Dialog, SelectField, TextAreaField } from '../cartografia'
import { registerEvidenceGuard } from '../evidence/navigationGuard'
import { readEvidenceToken, useEvidenceToken } from '../evidence/session'
import { useLanguage } from '../i18n/useLanguage'
import { Notice } from '../space/PersonScreen'
import { ProfileError, requestProfile, sourceKey, type Claim, type Profile, type ProfileSource } from './api'
import { profileCopy } from './copy'
import './profile.css'

type Editor = { mode: 'summary'; text: string } | { mode: 'claim'; id: string; text: string; source: string }
type CopyKey = keyof typeof profileCopy.es
const ownSession = (token: string, signal: AbortSignal) => !signal.aborted && readEvidenceToken() === token
const editable = ({ id, text, source }: Claim): Claim => ({ id, text, source })

export function ProfilePage() {
  const token = useEvidenceToken()
  const { lang } = useLanguage()
  if (!token || token !== readEvidenceToken()) {
    const c = profileCopy[lang]
    return <section className="pg"><h1 className="pg-title">{c.title} {c.titleAccent}</h1><p>{c.expired}</p>
      <Link className="cg-btn" to="/login">{c.signIn}</Link></section>
  }
  return <ProfileEditor key={token} token={token} />
}

function ProfileEditor({ token }: { token: string }) {
  const { lang } = useLanguage()
  const c = profileCopy[lang]
  const [profile, setProfile] = useState<Profile | null>(null)
  const [editor, setEditor] = useState<Editor | null>(null)
  const [selectedId, setSelectedId] = useState('')
  const [removeId, setRemoveId] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [refreshNeeded, setRefreshNeeded] = useState(false)
  const [message, setMessage] = useState<{ key: CopyKey; error?: boolean } | null>(null)
  const abort = useRef<AbortController | null>(null)
  const status = useRef<HTMLDivElement>(null)
  const form = useRef<HTMLFormElement>(null)
  const proof = useRef<HTMLElement>(null)

  useEffect(() => {
    const controller = new AbortController()
    abort.current = controller
    void requestProfile(token, controller.signal).then(result => {
      if (ownSession(token, controller.signal)) setProfile(result)
    }).catch(error => {
      if (ownSession(token, controller.signal)) {
        setMessage({ key: error instanceof ProfileError && error.status === 401 ? 'expired' : 'loadError', error: true })
      }
    })
    return () => controller.abort()
  }, [attempt, token])

  const editedClaim = editor?.mode === 'claim' ? profile?.claims.find(claim => claim.id === editor.id) : undefined
  const dirty = editor?.mode === 'summary' ? editor.text !== profile?.summary
    : editor?.mode === 'claim' && (editor.text !== (editedClaim?.text ?? '') || editor.source !== (editedClaim?.evidence ? sourceKey(editedClaim.source) : ''))
  useEffect(() => {
    if (!dirty && !busy) return
    const beforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    const unregister = registerEvidenceGuard(() => busy || !window.confirm(c.leave))
    window.addEventListener('beforeunload', beforeUnload)
    return () => { unregister(); window.removeEventListener('beforeunload', beforeUnload) }
  }, [busy, c.leave, dirty])

  const editorMode = editor?.mode
  useEffect(() => { if (editorMode) form.current?.querySelector('textarea')?.focus() }, [editorMode])
  useEffect(() => { if (message) status.current?.focus() }, [message])

  const selected = profile?.claims.find(claim => claim.id === selectedId) ?? profile?.claims[0]
  const chosen = editor?.mode === 'claim' ? profile?.sources.find(source => sourceKey(source) === editor.source) : undefined
  const blocked = busy || refreshNeeded
  const selectProof = (id: string) => {
    setSelectedId(id)
    if (window.matchMedia('(max-width: 720px)').matches) proof.current?.scrollIntoView({ block: 'nearest' })
  }

  async function refresh() {
    const signal = abort.current?.signal
    if (!signal || busy || !ownSession(token, signal)) return
    setBusy(true)
    try {
      const result = await requestProfile(token, signal)
      if (!ownSession(token, signal)) return
      setProfile(result)
      setRefreshNeeded(false)
      setMessage({ key: 'refreshed' })
    } catch (error) {
      if (ownSession(token, signal)) setMessage({ key: error instanceof ProfileError && error.status === 401 ? 'expired' : 'loadError', error: true })
    } finally {
      if (ownSession(token, signal)) setBusy(false)
    }
  }

  async function save(summary: string, claims: Claim[], nextSelected?: string) {
    const signal = abort.current?.signal
    if (!profile || !signal || blocked || !ownSession(token, signal)) return
    setBusy(true)
    setMessage(null)
    try {
      const result = await requestProfile(token, signal, { expectedVersion: profile.version, summary, claims })
      if (!ownSession(token, signal)) return
      setProfile(result)
      setEditor(null)
      setRemoveId('')
      if (nextSelected) setSelectedId(nextSelected)
      setMessage({ key: 'saved' })
    } catch (error) {
      if (!ownSession(token, signal)) return
      const code = error instanceof ProfileError ? error.status : 0
      if (code === 409 || code === 422) setRefreshNeeded(true)
      const key = code === 409 ? 'conflict' : code === 422 ? 'sourceError' : code === 401 ? 'expired' : 'saveError'
      setMessage({ key, error: true })
      setRemoveId('')
    } finally {
      if (ownSession(token, signal)) setBusy(false)
    }
  }

  function saveClaim(source: ProfileSource) {
    if (!profile || editor?.mode !== 'claim') return
    const { evidenceId, version, skillKey } = source
    // Reasociar tras revocar es una decisión nueva, aunque se elija la misma versión.
    const id = editedClaim && !editedClaim.evidence && sourceKey(editedClaim.source) === sourceKey(source) ? crypto.randomUUID() : editor.id
    const next = { id, text: editor.text.trim(), source: { evidenceId, version, skillKey } }
    const claims = profile.claims.map(claim => claim.id === editor.id ? next : editable(claim))
    if (!editedClaim) claims.push(next)
    void save(profile.summary, claims, id)
  }

  return <div className="pg professional-profile">
    <div className="profile-back">
      <Link className="cg-linkbtn" to="/app/evidence" onClick={event => { if (busy || (dirty && !window.confirm(c.leave))) event.preventDefault() }}>{c.back}</Link>
    </div>
    <header className="profile-hero">
      <div className="profile-landscape" aria-hidden="true"><i /><i /><i /></div>
      <div className="profile-hero-content">
        <p>{c.private}</p>
        <h1>{c.title} <em>{c.titleAccent}</em></h1>
        <p>{c.intro}</p>
      </div>
    </header>
    <div ref={status} tabIndex={-1} className="pg-focus">
      <Notice text={message ? c[message.key] : busy ? c.saving : !profile ? c.loading : ''} error={message?.error} />
      {message?.key === 'expired' && <Link className="cg-btn" to="/login">{c.signIn}</Link>}
      {refreshNeeded && message?.key !== 'expired' && <Button disabled={busy} variant="ghost" onClick={() => void refresh()}>{c.refresh}</Button>}
      {!profile && message?.key === 'loadError' && <Button variant="ghost" onClick={() => { setMessage(null); setAttempt(value => value + 1) }}>{c.retry}</Button>}
    </div>
    {profile && <div className="profile-columns">
      <div className="pg-stack">
        <Card as="section" className="pg-card">
          <div className="profile-title-row">
            <h2>{c.summary}</h2>
            <Button variant="ghost" disabled={!!editor || blocked} onClick={() => setEditor({ mode: 'summary', text: profile.summary })}>{c.editSummary}</Button>
          </div>
          <p className="profile-user-text">{profile.summary || c.summaryEmpty}</p>
          {editor?.mode === 'summary' && <form ref={form} className="pg-form" onSubmit={event => {
            event.preventDefault()
            if (!blocked && dirty) void save(editor.text.trim(), profile.claims.map(editable))
          }}>
            <TextAreaField label={c.summaryField} maxLength={500} rows={3} value={editor.text} readOnly={busy}
              onChange={event => setEditor({ ...editor, text: event.target.value })} />
            <div className="pg-actions">
              <Button type="submit" disabled={blocked || !dirty}>{c.saveSummary}</Button>
              <Button variant="ghost" disabled={busy} onClick={() => setEditor(null)}>{c.cancel}</Button>
            </div>
          </form>}
        </Card>
        <Card as="section" className="pg-card">
          <div className="profile-title-row">
            <h2>{c.claims}</h2>
            <Button variant="ghost" disabled={!!editor || blocked || !profile.sources.length || profile.claims.length >= 20}
              onClick={() => setEditor({ mode: 'claim', id: crypto.randomUUID(), text: '', source: '' })}>{c.add}</Button>
          </div>
          {!profile.claims.length && <p>{c.emptyClaims}</p>}
          {!profile.sources.length && <p className="cg-hint">{c.emptySources}</p>}
          {profile.claims.map(claim => <article className="profile-claim" key={claim.id}>
            {claim.evidence && <h3>{claim.evidence.labels[lang]}</h3>}
            <p className="profile-user-text">{claim.text}</p>
            <div className="profile-title-row">
              <Chip tone={claim.evidence ? 'ok' : 'wait'}>{claim.evidence ? c.backed : c.needsReview}</Chip>
              <Button variant="ghost" aria-pressed={selected?.id === claim.id} aria-controls="profile-proof"
                onClick={() => selectProof(claim.id)}>{claim.evidence ? c.showProof : c.showState}</Button>
            </div>
            <div className="pg-actions">
              <Button variant="ghost" aria-label={`${c.editClaim} · ${claim.text}`} disabled={!!editor || blocked || !profile.sources.length} onClick={() => {
                setEditor({ mode: 'claim', id: claim.id, text: claim.text, source: claim.evidence ? sourceKey(claim.source) : '' })
              }}>{c.editClaim}</Button>
              <Button variant="ghost" aria-label={`${c.remove} · ${claim.text}`} disabled={!!editor || blocked} onClick={() => setRemoveId(claim.id)}>{c.remove}</Button>
            </div>
          </article>)}
          {editor?.mode === 'claim' && <form ref={form} className="pg-form" onSubmit={event => {
            event.preventDefault()
            if (!blocked && chosen && editor.text.trim()) saveClaim(chosen)
          }}>
            <h3>{editedClaim ? c.editingClaim : c.add}</h3>
            <TextAreaField label={c.claimText} hint={c.claimHint} maxLength={400} rows={3}
              value={editor.text} readOnly={busy} onChange={event => setEditor({ ...editor, text: event.target.value })} />
            <SelectField label={c.claimSource} value={chosen ? sourceKey(chosen) : ''} disabled={busy}
              onChange={event => setEditor({ ...editor, source: event.target.value })}>
              <option value="">{c.chooseSource}</option>
              {profile.sources.map(source => <option key={sourceKey(source)} value={sourceKey(source)}>{source.labels[lang]} · {source.title}</option>)}
            </SelectField>
            {chosen && <blockquote className="profile-quote">{chosen.quote}</blockquote>}
            <div className="pg-actions">
              <Button type="submit" disabled={blocked || !chosen || !editor.text.trim()}>{c.saveClaim}</Button>
              <Button variant="ghost" disabled={busy} onClick={() => setEditor(null)}>{c.cancel}</Button>
            </div>
          </form>}
        </Card>
      </div>
      <aside className="cg-card pg-card profile-proof" id="profile-proof" ref={proof} aria-labelledby="profile-proof-title" aria-live="polite">
        <h2 id="profile-proof-title">{c.proof}</h2>
        {!selected && <p>{c.noProof}</p>}
        {selected?.evidence && <>
          <p className="cg-hint">{c.sourceTag.replace('{version}', String(selected.source.version))}</p>
          <h3>{selected.evidence.title}</h3>
          <blockquote className="profile-quote">{selected.evidence.quote}</blockquote>
          <Link className="cg-linkbtn" to={`/app/evidence/${selected.source.evidenceId}`}
            onClick={event => { if (busy || (dirty && !window.confirm(c.leave))) event.preventDefault() }}>{c.openEvidence}</Link>
        </>}
        {selected && !selected.evidence && <>
          <p className="cg-hint">{c.sourceReviewTag.replace('{version}', String(selected.source.version))}</p>
          <p className="profile-review">{c.sourceReviewBody}</p>
        </>}
      </aside>
      <Dialog open={!!removeId} onClose={() => { if (!busy) setRemoveId('') }} title={c.removeTitle}
        actions={<>
          <Button variant="ghost" disabled={busy} onClick={() => setRemoveId('')}>{c.cancel}</Button>
          <Button variant="danger" disabled={blocked} onClick={() => void save(profile.summary, profile.claims.filter(item => item.id !== removeId).map(editable))}>{c.removeConfirm}</Button>
        </>}>
        <p>{c.removeBody}</p>
      </Dialog>
    </div>}
  </div>
}
