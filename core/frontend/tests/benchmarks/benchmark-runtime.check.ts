import { spawn } from 'node:child_process'

import { expect, test } from '@playwright/test'

import { createCleanupStack, stopStaticServer, waitForStaticServer } from './benchmarkRuntime'
import { maximumObservedTreeRss, type MemorySample } from './processMemory'

test('benchmark runtime closes all acquired resources in reverse order on partial failure', async () => {
  const closed: string[] = []
  const stack = createCleanupStack()
  stack.add('static-server', () => {
    closed.push('static-server')
  })
  stack.add('browser-server', async () => {
    closed.push('browser-server')
    throw new Error('synthetic close failure')
  })
  stack.add('browser', () => {
    closed.push('browser')
  })
  expect(await stack.close()).toEqual(['browser-server'])
  expect(closed).toEqual(['browser', 'browser-server', 'static-server'])
  expect(await stack.close()).toEqual([])
})

test('benchmark runtime stops its owned child when readiness times out', async () => {
  // A synthetic child that never announces readiness; no network or file access.
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  try {
    await expect(waitForStaticServer(child, 100)).rejects.toThrow('static server did not start')
    expect(child.exitCode !== null || child.signalCode !== null).toBe(true)
  } finally {
    await stopStaticServer(child)
  }
})

test('benchmark runtime observed RSS maximum is not the sum of individual peaks', () => {
  const sample = (rssMiB: number, sumPresentProcessPeaksMiB: number): MemorySample => ({
    method: 'proc',
    browser: {
      processes: 2,
      rssMiB,
      peakRssMiB: 25,
      rootRssMiB: 10,
      rootPeakRssMiB: 25,
      sumPresentProcessPeaksMiB,
    },
    server: null,
    note: 'synthetic',
  })
  expect(maximumObservedTreeRss([sample(20, 50), sample(30, 60), undefined])).toBe(30)
  expect(maximumObservedTreeRss([undefined])).toBeNull()
})
