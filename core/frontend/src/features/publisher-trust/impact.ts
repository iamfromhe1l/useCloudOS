import { request } from '@/shared/api'

export interface Publisher {
  keyId: string
  publisherId: string
  name: string
  trusted: boolean
  revoked: boolean
}
export const outcomes = {
  succeeded: 'Stop command succeeded',
  failed: 'Stop command failed',
  skipped: 'Installation changed · skipped',
  unknown: 'Stop unconfirmed',
}
interface App {
  id: string
  version: string
  status: string
  stop?: keyof typeof outcomes
}
export interface Impact {
  keyId: string
  publisherId: string
  name: string
  revision: string
  saved: boolean
  apps: App[]
}
const fingerprint = /^[a-f0-9]{64}$/
const text = (v: unknown) => typeof v === 'string' && !!v.trim()
function validRow(app: App, prior?: App) {
  return (
    text(app?.id) &&
    text(app.version) &&
    typeof app.status === 'string' &&
    (prior
      ? prior.id === app.id &&
        prior.version === app.version &&
        prior.status === app.status &&
        typeof app.stop === 'string' &&
        Object.hasOwn(outcomes, app.stop)
      : app.stop === undefined)
  )
}
export async function readImpact(p: Publisher, signal: AbortSignal, prior?: Impact) {
  if (!fingerprint.test(p.keyId) || p.revoked) throw Error()
  const data = await request<Impact>('/api/v1/publishers/' + p.keyId + '/impact', {
    signal,
    cache: 'no-store',
    redirect: 'error',
    ...(prior
      ? { method: 'DELETE', headers: { 'If-Match': '"' + prior.revision + '"' } }
      : { method: 'GET' }),
  })
  if (
    data?.keyId !== p.keyId ||
    data.publisherId !== p.publisherId ||
    data.name !== p.name ||
    data.saved !== !!prior ||
    typeof data.revision !== 'string' ||
    !fingerprint.test(data.revision) ||
    !Array.isArray(data.apps) ||
    (prior && (data.revision !== prior.revision || data.apps.length !== prior.apps.length)) ||
    !data.apps.every((app, i) => validRow(app, prior?.apps[i])) ||
    new Set(data.apps.map((app) => app.id)).size !== data.apps.length
  )
    throw Error()
  return data
}
