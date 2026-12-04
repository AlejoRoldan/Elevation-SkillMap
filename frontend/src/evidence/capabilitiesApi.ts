export type Capability = { skillKey: string; label: string; quote: string; rationale: string }
export type CapabilityProposal = Capability & { token: string }
export type CapabilityList = { consent: boolean; accepted: Capability[] }

export class CapabilityError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code = '') {
    super('Capability request failed')
    this.status = status
    this.code = code
  }
}

const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
function capability(value: unknown): value is Capability {
  return object(value) && typeof value.skillKey === 'string' && typeof value.label === 'string'
    && typeof value.quote === 'string' && typeof value.rationale === 'string'
}

function proposal(value: unknown): value is CapabilityProposal {
  return capability(value) && 'token' in value && typeof value.token === 'string'
}

function requester(base: string, token: string) {
  return async function request(endpoint: string, method: 'GET' | 'PUT' | 'POST', signal: AbortSignal, body?: object): Promise<unknown> {
    const response = await fetch(`${base.replace(/\/$/, '')}${endpoint}`, {
      method, signal, cache: 'no-store',
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    const reply: unknown = await response.json().catch(() => null)
    if (!response.ok) throw new CapabilityError(response.status, object(reply) && typeof reply.code === 'string' ? reply.code : '')
    return reply
  }
}

export function capabilityPermissionApi(base: string, token: string) {
  const request = requester(base, token)
  return {
    async read(signal: AbortSignal): Promise<CapabilityList> {
      const reply = await request('/api/consents', 'GET', signal)
      if (!object(reply) || !Array.isArray(reply.consents)) throw new CapabilityError(502)
      const decision = reply.consents.find(item => object(item) && item.purpose === 'evidence_ai')
      if (!object(decision) || typeof decision.status !== 'string'
        || !['granted', 'revoked', 'undecided', 'outdated'].includes(decision.status)) throw new CapabilityError(502)
      return { consent: decision.status === 'granted', accepted: [] }
    },
    async save(granted: boolean, signal: AbortSignal): Promise<void> {
      const status = granted ? 'granted' : 'revoked'
      const reply = await request('/api/consents/evidence_ai', 'PUT', signal, { status })
      if (!object(reply) || reply.purpose !== 'evidence_ai' || reply.status !== status) throw new CapabilityError(502)
    },
  }
}

export function capabilitiesApi(base: string, token: string, id: number, version: number, locale: 'es' | 'en') {
  const path = `/api/evidence/${id}/capabilities`
  const request = requester(base, token)
  function versioned(reply: unknown): Record<string, unknown> {
    if (!object(reply)) throw new CapabilityError(502)
    if (reply.version !== version) throw new CapabilityError(409)
    return reply
  }
  return {
    async read(signal: AbortSignal): Promise<CapabilityList> {
      const reply = versioned(await request(`${path}?locale=${locale}`, 'GET', signal))
      if (typeof reply.consent === 'boolean' && Array.isArray(reply.accepted) && reply.accepted.every(capability)) {
        return { consent: reply.consent, accepted: reply.accepted }
      }
      throw new CapabilityError(502)
    },
    async propose(signal: AbortSignal): Promise<CapabilityProposal[]> {
      const reply = versioned(await request(`${path}/proposals`, 'POST', signal, { version, locale }))
      if (Array.isArray(reply.proposals) && reply.proposals.every(proposal)) return reply.proposals
      throw new CapabilityError(502)
    },
    async accept(item: CapabilityProposal, signal: AbortSignal): Promise<Capability[]> {
      const { skillKey, quote, rationale, token } = item
      const reply = versioned(await request(`${path}/accept?locale=${locale}`, 'POST', signal, { version, skillKey, quote, rationale, token }))
      if (Array.isArray(reply.accepted) && reply.accepted.every(capability)
        && reply.accepted.some(item => item.skillKey === skillKey && item.quote === quote)) return reply.accepted
      throw new CapabilityError(502)
    },
  }
}
