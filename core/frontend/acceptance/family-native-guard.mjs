// Shared by the opt-in smoke and in-memory contract tests. No runtime setup.
export const sourceCommit = '09996221e8077597a4932fab14f1d5760a3ae0c8'

export function requireCheck(ok) {
  if (!ok) throw new Error('QA requirement not met')
}

export function validateMarker(config, requestedRun) {
  const { origin, runId, source, instanceId, accountIds } = config
  const url = new URL(origin)
  requireCheck(
    url.protocol === 'https:' &&
      url.hostname === '127.0.0.1' &&
      url.origin === origin &&
      source === sourceCommit &&
      /^[a-z0-9]{8,16}$/.test(runId) &&
      requestedRun === runId &&
      typeof instanceId === 'string' &&
      /^[a-f0-9]{64}$/.test(instanceId) &&
      accountIds &&
      accountIds.owner === 'owner' &&
      [accountIds.a, accountIds.b].every(
        (id) => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id),
      ) &&
      new Set([accountIds.owner, accountIds.a, accountIds.b]).size === 3,
  )
  return { origin, runId, instanceId, accountIds }
}

export function exactOrigin(value, origin) {
  return new URL(value).origin === origin
}

async function getExact(context, config, path) {
  const target = config.origin + path
  const response = await context.request.get(target, { maxRedirects: 0 })
  requireCheck(response.url() === target)
  return response
}

/** Existing Files QA proxy contract: no production endpoint is introduced. */
export async function verifyInstance(context, config) {
  const marker = await getExact(context, config, '/api/files-acceptance-instance')
  requireCheck(marker.status() === 200 && (await marker.text()) === config.instanceId)
  const version = await getExact(context, config, '/api/v1/version')
  requireCheck(version.status() === 200)
  const info = await version.json()
  requireCheck([sourceCommit, sourceCommit.slice(0, 12)].includes(info.commit))
}

export async function readJSON(context, config, path) {
  const response = await getExact(context, config, path)
  requireCheck(response.status() === 200)
  return response.json()
}

/** Use the normal Core login API so credentials cannot follow a redirect. */
export async function loginPrincipal(context, config, username, password, role, id) {
  await verifyInstance(context, config)
  requireCheck((await getExact(context, config, '/api/v1/session')).status() === 401)
  const target = config.origin + '/api/v1/login'
  const response = await context.request.post(target, {
    data: { username, password },
    maxRedirects: 0,
  })
  requireCheck(response.url() === target && response.status() === 200)
  const session = await readJSON(context, config, '/api/v1/session')
  requireCheck(session.username === username && session.role === role && session.id === id)
  const sessions = (await readJSON(context, config, '/api/v1/sessions')).sessions
  const current = sessions.filter((entry) => entry.current)
  requireCheck(
    current.length === 1 && typeof current[0].id === 'string' && current[0].id.length > 0,
  )
  return { id: session.id, sessionId: current[0].id, sessionCount: sessions.length }
}

export async function logoutConfirmed(context, config) {
  await verifyInstance(context, config)
  const before = await getExact(context, config, '/api/v1/session')
  if (before.status() === 200) {
    const target = config.origin + '/api/v1/logout'
    const response = await context.request.post(target, { maxRedirects: 0 })
    requireCheck(response.url() === target && response.status() === 204)
  } else requireCheck(before.status() === 401)
  requireCheck((await getExact(context, config, '/api/v1/session')).status() === 401)
}

export function confirmIndependentSession(first, other) {
  requireCheck(
    first.sessionCount === 1 &&
      other.sessionCount === 2 &&
      first.id === other.id &&
      first.sessionId !== other.sessionId,
  )
}

export function confirmFirstSessionClosed(remaining, other) {
  requireCheck(
    remaining.length === 1 && remaining[0].id === other.sessionId && remaining[0].current === true,
  )
}
