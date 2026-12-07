export type SourceRef = { evidenceId: number; version: number; skillKey: string }
export type ProfileSource = SourceRef & { title: string; quote: string; labels: { es: string; en: string } }
export type Claim = { id: string; text: string; source: SourceRef }
export type Profile = { version: number; summary: string; claims: (Claim & { evidence: ProfileSource | null })[]; sources: ProfileSource[] }
export type ProfileWrite = { expectedVersion: number; summary: string; claims: Claim[] }

export const sourceKey = ({ evidenceId, version, skillKey }: SourceRef) => `${evidenceId}:${version}:${skillKey}`

export class ProfileError extends Error {
  readonly status: number
  constructor(status: number) {
    super('Professional profile request failed')
    this.status = status
  }
}

const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const positive = (value: unknown) => Number.isSafeInteger(value) && Number(value) > 0
const isRef = (value: unknown): value is SourceRef => object(value)
  && positive(value.evidenceId) && positive(value.version) && typeof value.skillKey === 'string'
const isSource = (value: unknown): value is ProfileSource => object(value)
  && typeof value.title === 'string' && typeof value.quote === 'string' && object(value.labels)
  && typeof value.labels.es === 'string' && typeof value.labels.en === 'string' && isRef(value)

function parseProfile(value: unknown): Profile {
  if (!object(value) || !(value.version === 0 || positive(value.version)) || typeof value.summary !== 'string'
    || !Array.isArray(value.sources) || !value.sources.every(isSource) || !Array.isArray(value.claims)
    || !value.claims.every(claim => object(claim) && typeof claim.id === 'string' && typeof claim.text === 'string'
      && isRef(claim.source) && (claim.evidence === null || (isSource(claim.evidence) && sourceKey(claim.evidence) === sourceKey(claim.source))))) {
    throw new ProfileError(502)
  }
  return value as Profile
}

export async function requestProfile(token: string, signal: AbortSignal, body?: ProfileWrite): Promise<Profile> {
  const base = import.meta.env.VITE_BACKEND_URL ?? (import.meta.env.DEV ? 'http://localhost:8080' : '')
  const response = await fetch(`${base.replace(/\/$/, '')}/api/user/professional-profile`, {
    method: body ? 'PUT' : 'GET', signal, cache: 'no-store',
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  if (!response.ok) throw new ProfileError(response.status)
  return parseProfile(await response.json())
}
