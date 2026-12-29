// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for JSON writes that outlive their timeout

import assert from 'node:assert/strict'
import test, { before } from 'node:test'
import { registerHooks } from 'node:module'

const writes: { resolve: () => void; reject: (error: Error) => void }[] = []
Object.assign(globalThis, {
  capacitorFilesystemTest: { writeDocument: () => new Promise<void>((resolve, reject) => { writes.push({ resolve, reject }) }) },
  window: { Capacitor: { isNativePlatform: () => true } },
})
const hooks = registerHooks({ resolve(specifier, context, next) {
  if (specifier.startsWith('@capacitor/') && context.parentURL?.endsWith('/capacitor.ts')) {
    return {
      url: 'data:text/javascript,export const App={};export const Network={};export const registerPlugin=()=>globalThis.capacitorFilesystemTest;export const Directory={Data:"DATA"};export const Filesystem=globalThis.capacitorFilesystemTest',
      shortCircuit: true,
    }
  }
  return next(specifier, context)
} })
let writeJsonFile: typeof import('@/lib/native/capacitor')['writeJsonFile']
let readJsonFile: typeof import('@/lib/native/capacitor')['readJsonFile']
before(async () => {
  ({ writeJsonFile, readJsonFile } = await import('@/lib/native/capacitor'))
  hooks.deregister()
})

const turn = () => new Promise<void>((resolve) => setImmediate(resolve))

test('missing storage is distinct from corrupt or unreadable storage', async () => {
  const filesystem = (globalThis as any).capacitorFilesystemTest
  filesystem.readFile = async () => { throw { code: 'OS-PLUG-FILE-0008' } }
  assert.equal(await readJsonFile('catalog.json'), null)
  filesystem.readFile = async () => { throw new Error('permission denied') }
  await assert.rejects(readJsonFile('catalog.json'), /permission denied/)
  filesystem.readFile = async () => ({ data: '{broken' })
  await assert.rejects(readJsonFile('catalog.json'), SyntaxError)
  filesystem.readFile = async () => ({ data: '{"items":[]}' })
  assert.deepEqual(await readJsonFile('catalog.json'), { items: [] })
})

test('a timed-out write refuses its path until the native call settles, and only that path', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const first = writeJsonFile('matinee/a.json', { n: 1 })
  const rejected = assert.rejects(first, /timed out/)
  await turn()
  t.mock.timers.tick(15_000)
  await rejected
  await assert.rejects(writeJsonFile('matinee/a.json', { n: 2 }), /still pending/)
  await assert.rejects(readJsonFile('matinee/a.json'), /still pending/)
  const other = writeJsonFile('matinee/b.json', { n: 1 })
  await turn()
  assert.equal(writes.length, 2)
  writes[1].resolve()
  await other
  writes[0].resolve()
  await turn()
  const third = writeJsonFile('matinee/a.json', { n: 3 })
  await turn()
  assert.equal(writes.length, 3)
  writes[2].resolve()
  await third
})

test('a stalled write that finally fails also frees the path', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const before = writes.length
  const rejected = assert.rejects(writeJsonFile('matinee/c.json', { n: 1 }), /timed out/)
  await turn()
  t.mock.timers.tick(15_000)
  await rejected
  writes[before].reject(new Error('disk full'))
  await turn()
  const next = writeJsonFile('matinee/c.json', { n: 2 })
  await turn()
  assert.equal(writes.length, before + 2)
  writes[before + 1].resolve()
  await next
})
