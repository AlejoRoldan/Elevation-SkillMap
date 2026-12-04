import './register'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Banner, Button, Card, Dialog, TextAreaField } from '../cartografia'
import { useLanguage } from '../i18n/useLanguage'
import { Notice } from '../space/PersonScreen'
import { capabilitiesApi, capabilityPermissionApi, CapabilityError, type CapabilityList, type CapabilityProposal } from './capabilitiesApi'
import { readEvidenceToken } from './session'

type Action = 'permission' | 'generating' | 'accepting'
type Message = { key: string; error?: boolean }
type Operation = { (signal: AbortSignal): Promise<void> }

export function CapabilityPanel({ base, token, source }: { base: string; token: string; source?: { id: number; version: number } }) {
  const { t, lang } = useLanguage()
  const copy = (key: string) => t(`evidence.capability_${key}`)
  const id = source?.id
  const version = source?.version
  const api = useMemo(() => id !== undefined && version !== undefined ? capabilitiesApi(base, token, id, version, lang) : null,
    [base, token, id, version, lang])
  const permissions = useMemo(() => capabilityPermissionApi(base, token), [base, token])
  const read = api?.read ?? permissions.read
  const [overview, setOverview] = useState<CapabilityList | null>(null)
  const [proposals, setProposals] = useState<CapabilityProposal[]>([])
  const [action, setAction] = useState<Action | null>(null)
  const [message, setMessage] = useState<Message | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [revokeOpen, setRevokeOpen] = useState(false)
  const [stale, setStale] = useState(false)
  const session = useRef<AbortController | null>(null)
  const feedback = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    session.current = controller
    void read(signal).then(state => {
      if (!signal.aborted && readEvidenceToken() === token) setOverview(state)
    }).catch((error: unknown) => {
      if (signal.aborted || readEvidenceToken() !== token) return
      const outdated = error instanceof CapabilityError && [404, 409, 422].includes(error.status)
      setStale(outdated)
      setMessage({ key: outdated ? 'stale' : 'read_error', error: true })
    })
    return () => controller.abort()
  }, [read, attempt, token])

  useEffect(() => { if (message) feedback.current?.focus() }, [message])

  async function run(kind: Action, work: Operation) {
    const signal = session.current?.signal
    if (action || !signal || signal.aborted || readEvidenceToken() !== token) return
    setAction(kind)
    setMessage(null)
    try {
      await work(signal)
    } catch (error) {
      if (signal.aborted || readEvidenceToken() !== token) return
      if (error instanceof CapabilityError && [404, 409].includes(error.status)) {
        setStale(true)
        setProposals([])
        setMessage({ key: 'stale', error: true })
      } else if (kind === 'permission' || (error instanceof CapabilityError && [401, 403].includes(error.status))) {
        setOverview(null)
        setProposals([])
        setMessage({ key: 'permission_error', error: true })
      } else {
        setMessage({ key: kind === 'generating' ? 'generate_error' : 'accept_error', error: true })
      }
    } finally {
      if (!signal.aborted && readEvidenceToken() === token) setAction(null)
    }
  }

  function changePermission(granted: boolean) {
    setRevokeOpen(false)
    void run('permission', async signal => {
      await permissions.save(granted, signal)
      const state = await read(signal)
      if (signal.aborted || readEvidenceToken() !== token) return
      setOverview(state)
      setProposals([])
      setMessage({ key: state.consent ? 'permission_on' : 'permission_off' })
    })
  }

  function generate() {
    if (!api) return
    void run('generating', async signal => {
      const items = await api.propose(signal)
      if (signal.aborted || readEvidenceToken() !== token) return
      setProposals(items)
      setMessage({ key: items.length ? 'ready' : 'empty' })
    })
  }

  function accept(item: CapabilityProposal) {
    if (!api) return
    void run('accepting', async signal => {
      const accepted = await api.accept(item, signal)
      if (signal.aborted || readEvidenceToken() !== token) return
      setOverview(current => current && { ...current, accepted })
      setProposals(current => current.filter(proposal => proposal.skillKey !== item.skillKey))
      setMessage({ key: 'saved' })
    })
  }

  function reject(skillKey: string) {
    setProposals(current => current.filter(item => item.skillKey !== skillKey))
    setMessage({ key: 'rejected' })
  }

  return <Card as="section" className="pg-card">
    <h2>{copy(api ? 'title' : 'permission_title')}</h2>
    {api && <p>{copy('privacy')}</p>}
    {message && <div className="pg-focus" ref={feedback} tabIndex={-1}>
      <Notice text={copy(message.key)} error={message.error} />
      {stale ? <Button variant="ghost" onClick={() => window.location.reload()}>{copy('reload')}</Button>
        : !overview && <Button variant="ghost" onClick={() => { setMessage(null); setAttempt(value => value + 1) }}>{t('evidence.retry')}</Button>}
    </div>}
    <Notice text={action ? copy(action) : !overview && !message ? copy('loading') : ''} />
    {overview && !stale && <>
      <div className="pg-actions">
        {overview.consent && <>
          {api && <Button onClick={generate} disabled={!!action || proposals.length > 0}>{copy('generate')}</Button>}
          <Button variant="ghost" onClick={() => setRevokeOpen(true)} disabled={!!action}>{copy('revoke')}</Button>
        </>}
        {!overview.consent && api && <Button onClick={() => changePermission(true)} disabled={!!action}>{copy('grant')}</Button>}
        {!overview.consent && !api && !message && <p className="cg-hint">{copy('permission_inactive')}</p>}
      </div>
      {proposals.map(item => <Card as="article" className="pg-card" key={item.skillKey}>
        <h3>{item.label}</h3>
        <p className="cg-hint">{copy('proposal')}</p>
        <blockquote className="pg-quote">{item.quote}</blockquote>
        <TextAreaField
          label={copy('edit').replace('{skill}', item.label)}
          rows={3} maxLength={400} value={item.rationale} readOnly={!!action}
          onChange={event => setProposals(current => current.map(proposal => proposal.skillKey === item.skillKey
            ? { ...proposal, rationale: event.target.value } : proposal))}
        />
        <div className="pg-actions">
          <Button variant="ghost" onClick={() => accept(item)} disabled={!!action || !item.rationale.trim()}>{copy('accept')}</Button>
          <Button variant="ghost" onClick={() => reject(item.skillKey)} disabled={!!action}>{copy('reject')}</Button>
        </div>
      </Card>)}
      {overview.accepted.length > 0 && <div>
        <h3>{copy('accepted')}</h3>
        {overview.accepted.map(item => <Card as="article" className="pg-card" key={item.skillKey}>
          <h4>{item.label}</h4>
          <blockquote className="pg-quote">{item.quote}</blockquote>
          <p>{item.rationale}</p>
        </Card>)}
      </div>}
    </>}
    <Dialog open={revokeOpen} onClose={() => setRevokeOpen(false)} title={copy('revoke_title')} actions={<>
      <Button variant="ghost" onClick={() => setRevokeOpen(false)}>{t('evidence.delete_cancel')}</Button>
      <Button variant="danger" onClick={() => changePermission(false)}>{copy('revoke_confirm')}</Button>
    </>}>
      <Banner title={copy('revoke_body')} />
    </Dialog>
  </Card>
}
