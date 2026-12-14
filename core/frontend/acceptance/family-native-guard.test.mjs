import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  confirmFirstSessionClosed,
  confirmIndependentSession,
  exactOrigin,
  loginPrincipal,
  logoutConfirmed,
  sourceCommit,
  validateMarker,
} from './family-native-guard.mjs'

const marker = {
  origin: 'https://127.0.0.1:8443',
  source: sourceCommit,
  instanceId: 'c'.repeat(64),
  runId: 'qafam001',
  accountIds: { owner: 'owner', a: 'fictional-a-id', b: 'fictional-b-id' },
}
const config = validateMarker(marker, marker.runId)

function fixture(options = {}) {
  const calls = []
  let signedIn = false
  const response = (url, status, body) => ({
    url: () => url,
    status: () => status,
    text: async () => body,
    json: async () => body,
  })
  const context = {
    request: {
      async get(url, opts) {
        assert.equal(opts.maxRedirects, 0)
        calls.push(['GET', url])
        if (url.endsWith('/api/files-acceptance-instance'))
          return response(
            options.markerURL ?? url,
            options.markerStatus ?? 200,
            options.markerBody ?? config.instanceId,
          )
        if (url.endsWith('/api/v1/version'))
          return response(url, 200, { commit: options.commit ?? sourceCommit })
        if (url.endsWith('/api/v1/session'))
          return response(url, signedIn || options.initialSession ? 200 : 401, {
            id: options.id ?? config.accountIds.a,
            username: 'qa-family-qafam001-a',
            role: 'user',
          })
        if (url.endsWith('/api/v1/sessions'))
          return response(url, 200, { sessions: [{ id: 'fictional-session-id', current: true }] })
        throw new Error('unexpected test path')
      },
      async post(url, opts) {
        assert.equal(opts.maxRedirects, 0)
        calls.push(['POST', url])
        if (url.endsWith('/login')) {
          assert.deepEqual(opts.data, {
            username: 'qa-family-qafam001-a',
            password: 'synthetic-only',
          })
          signedIn = true
          return response(options.loginURL ?? url, options.loginStatus ?? 200)
        }
        if (url.endsWith('/logout')) {
          signedIn = options.logoutStillActive === true
          return response(url, options.logoutStatus ?? 204)
        }
        throw new Error('unexpected test path')
      },
    },
  }
  return { context, calls }
}

const login = (context) =>
  loginPrincipal(
    context,
    config,
    'qa-family-qafam001-a',
    'synthetic-only',
    'user',
    config.accountIds.a,
  )

test('marker pins exact loopback HTTPS origin, instance and distinct account IDs', () => {
  assert.equal(exactOrigin(config.origin + '/store', config.origin), true)
  assert.equal(exactOrigin('https://127.0.0.1:8444/store', config.origin), false)
  for (const bad of [
    { origin: 'http://127.0.0.1:8443' },
    { origin: 'https://127.0.0.1:8443/path' },
    { origin: 'https://127.0.0.1:8443@fixture.invalid' },
    { instanceId: '' },
    { accountIds: { owner: 'owner', a: 'same', b: 'same' } },
    { accountIds: { owner: 'owner', a: 'owner', b: 'other' } },
  ])
    assert.throws(() => validateMarker({ ...marker, ...bad }, marker.runId))
  assert.throws(() => validateMarker(marker, 'another-run'))
})

test('unconfirmed instance, version, origin or non-fresh context never sends credentials', async () => {
  for (const options of [
    { markerBody: 'different' },
    { markerStatus: 302 },
    { markerURL: 'https://127.0.0.1:8444/api/files-acceptance-instance' },
    { commit: 'different' },
    { initialSession: true },
  ]) {
    const { context, calls } = fixture(options)
    await assert.rejects(login(context))
    assert.equal(
      calls.some(([method]) => method === 'POST'),
      false,
    )
  }
})

test('ordinary login confirms exact expected principal and current session; logout must prove 401', async () => {
  const { context } = fixture()
  assert.deepEqual(await login(context), {
    id: config.accountIds.a,
    sessionId: 'fictional-session-id',
    sessionCount: 1,
  })
  await logoutConfirmed(context, config)
  // An already logged out context must still prove its unauthenticated state.
  await logoutConfirmed(context, config)
  for (const options of [
    { id: 'unknown-account' },
    { loginStatus: 307 },
    { loginURL: 'https://127.0.0.1:8444/api/v1/login' },
  ]) {
    const candidate = fixture(options)
    await assert.rejects(login(candidate.context))
  }
  for (const options of [{ logoutStillActive: true }, { logoutStatus: 503 }]) {
    const candidate = fixture(options)
    await login(candidate.context)
    await assert.rejects(logoutConfirmed(candidate.context, config))
  }
})

test('the independent same-account session remains after closing the first', () => {
  const first = { id: config.accountIds.a, sessionId: 'synthetic-first', sessionCount: 1 }
  const other = { id: config.accountIds.a, sessionId: 'synthetic-other', sessionCount: 2 }
  confirmIndependentSession(first, other)
  assert.throws(() => confirmIndependentSession(first, { ...other, sessionId: first.sessionId }))
  assert.throws(() => confirmIndependentSession(first, { ...other, id: config.accountIds.b }))
  confirmFirstSessionClosed([{ id: other.sessionId, current: true }], other)
  assert.throws(() =>
    confirmFirstSessionClosed(
      [
        { id: first.sessionId, current: false },
        { id: other.sessionId, current: true },
      ],
      other,
    ),
  )
  assert.throws(() => confirmFirstSessionClosed([], other))
})
