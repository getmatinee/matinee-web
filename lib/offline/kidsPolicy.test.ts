// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Kids mode hides downloads by the server's own rule and keeps doing so after an offline cold start

import assert from 'node:assert/strict'
import test from 'node:test'
import { registerHooks } from 'node:module'
import { api, getSessionScope } from '@/lib/api'
import { getKidsPolicy, kidsAllowsMedia, rememberKidsPolicy, type KidsPolicy } from '@/lib/offline/kidsPolicy'

const values = new Map<string, string>()
Object.assign(globalThis, {
  localStorage: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  },
  window: { Capacitor: { isNativePlatform: () => true } },
})

function signIn(user: string): string {
  values.set('user', JSON.stringify({ id: user }))
  values.set('token', 'mtk_' + user)
  values.set('serverBaseUrl', 'https://kids.test')
  return getSessionScope()!
}

const active: KidsPolicy = { profileEnabled: true, active: true, maxAge: 12, libraryIds: ['kids-lib'] }

test('kids mode follows the server predicate for library, age and audio', () => {
  const cases: [string, KidsPolicy | null, Parameters<typeof kidsAllowsMedia>[1], boolean][] = [
    ['everything shows while kids mode is off', { ...active, active: false }, { mediaType: 'movie', libraryId: 'adult-lib', certificationAge: 18 }, true],
    ['no stored policy means kids mode was never seen on', null, { mediaType: 'movie' }, true],
    ['a film under the age limit in a kids library shows', active, { mediaType: 'movie', libraryId: 'kids-lib', certificationAge: 6 }, true],
    ['the age limit itself is allowed', active, { mediaType: 'tv_series', libraryId: 'kids-lib', certificationAge: 12 }, true],
    ['a film over the age limit is hidden', active, { mediaType: 'movie', libraryId: 'kids-lib', certificationAge: 16 }, false],
    ['a video without a known certification is hidden', active, { mediaType: 'documentary', libraryId: 'kids-lib', certificationAge: null }, false],
    ['a video with no certification field is hidden', active, { mediaType: 'movie', libraryId: 'kids-lib' }, false],
    ['music needs no certification inside a kids library', active, { mediaType: 'music', libraryId: 'kids-lib' }, true],
    ['an audiobook outside the kids libraries is hidden', active, { mediaType: 'audiobook', libraryId: 'adult-lib' }, false],
    ['a download with no known library is hidden', active, { mediaType: 'music', certificationAge: 0 }, false],
    ['without a known age limit every video is hidden', { ...active, maxAge: null }, { mediaType: 'movie', libraryId: 'kids-lib', certificationAge: 0 }, false],
  ]
  for (const [name, policy, media, expected] of cases) assert.equal(kidsAllowsMedia(policy, media), expected, name)
})

test('the policy is stored per account and survives a reload of the module state', () => {
  const first = signIn('kids-first')
  const second = signIn('kids-second')
  rememberKidsPolicy(first, { profileEnabled: true, active: true, maxAge: 9, libraryIds: ['a'] })
  rememberKidsPolicy(second, { profileEnabled: true })
  assert.deepEqual(getKidsPolicy(first), { profileEnabled: true, active: true, maxAge: 9, libraryIds: ['a'] })
  assert.equal(getKidsPolicy(second)?.active, false)
  rememberKidsPolicy(first, { active: false })
  assert.deepEqual(getKidsPolicy(first), { profileEnabled: true, active: false, maxAge: 9, libraryIds: ['a'] }, 'a partial update keeps the limits')
  const stored = values.get('kids_policy')!
  values.set('kids_policy', '{broken')
  assert.equal(getKidsPolicy(first), null)
  values.set('kids_policy', stored)
  assert.equal(getKidsPolicy(first)?.maxAge, 9, 'a cold start reads the stored text again')
})

test('the account state persists kids mode with the limits it carries', async () => {
  const { activateKidsMode, deactivateKidsMode, rememberAccountKids, storedAccountKids } = await import('@/lib/kidsMode')
  const scope = signIn('kids-account')
  rememberAccountKids(scope, { kidsProfileEnabled: true, kidsModeActive: false }, { kids_max_age: 7, kids_library_ids: ['kids-lib'] })
  assert.deepEqual(getKidsPolicy(scope), { profileEnabled: true, active: false, maxAge: 7, libraryIds: ['kids-lib'] })
  rememberAccountKids(scope, { kidsProfileEnabled: true, kidsModeActive: true }, {})
  assert.deepEqual(getKidsPolicy(scope), { profileEnabled: true, active: true, maxAge: 7, libraryIds: ['kids-lib'] }, 'an account without limits keeps the stored ones')
  assert.deepEqual(storedAccountKids(scope), { kidsProfileEnabled: true, kidsModeActive: true })
  assert.deepEqual(storedAccountKids(null), { kidsProfileEnabled: false, kidsModeActive: false })

  const originalPost = api.post
  let refuse = false
  api.post = (async () => {
    if (refuse) throw new Error('wrong PIN')
    return { data: {} }
  }) as typeof api.post
  try {
    refuse = true
    await assert.rejects(deactivateKidsMode('0000'))
    assert.equal(getKidsPolicy(scope)?.active, true, 'a refused PIN leaves kids mode on for the offline filter')
    refuse = false
    await deactivateKidsMode('1234')
    assert.equal(getKidsPolicy(scope)?.active, false)
    await activateKidsMode()
    assert.equal(getKidsPolicy(scope)?.active, true, 'kids mode switched on just before going offline is already stored')
  } finally {
    api.post = originalPost
  }
})

test('the catalog hides what kids mode refuses from every lookup but keeps it for download maintenance', async () => {
  let document: unknown = null
  Object.assign(globalThis, {
    kidsCatalogFiles: {
      read: async () => structuredClone(document),
      write: async (_path: string, next: unknown) => { document = structuredClone(next) },
    },
  })
  const hooks = registerHooks({ resolve(specifier, context, next) {
    if (specifier === '@/lib/native/capacitor' && context.parentURL?.endsWith('/catalog.ts')) {
      return { url: 'data:text/javascript,export const OFFLINE_DIR="matinee", readJsonFile=globalThis.kidsCatalogFiles.read, writeJsonFile=globalThis.kidsCatalogFiles.write, deleteFileQuiet=async()=>{}, getFilesystem=()=>({}), getDataDirectory=()=>"DATA"', shortCircuit: true }
    }
    return next(specifier, context)
  } })
  try {
    const catalog = await import('@/lib/offline/catalog')
    const owner = signIn('kids-catalog')
    const base = { owner, artwork: {}, status: 'ready' as const, progress: 100, downloadedAt: '', serverUrl: 'https://kids.test/api' }
    const file = (id: string) => [{ mediaFileId: id, localPath: id + '.mp4', sizeBytes: 1, container: 'mp4' }]
    await catalog.loadCatalog()
    await catalog.upsertItem({ ...base, storageId: 's1', mediaId: 'cartoon', mediaType: 'movie', title: 'Cartoon', libraryId: 'kids-lib', certificationAge: 6, files: file('cartoon-file') })
    await catalog.upsertItem({ ...base, storageId: 's2', mediaId: 'thriller', mediaType: 'movie', title: 'Thriller', libraryId: 'kids-lib', certificationAge: 16, files: file('thriller-file') })
    await catalog.upsertItem({ ...base, storageId: 's3', mediaId: 'older', mediaType: 'movie', title: 'Older download', detail: { library_id: 'kids-lib', certification_age: 0 }, files: file('older-file') })
    await catalog.upsertItem({ ...base, storageId: 's4', mediaId: 'unrated', mediaType: 'movie', title: 'Unrated', libraryId: 'kids-lib', files: file('unrated-file') })
    assert.equal(catalog.getCatalogSnapshot().length, 4)

    let notified = 0
    const unsubscribe = catalog.subscribeCatalog(() => notified++)
    rememberKidsPolicy(owner, active)
    unsubscribe()
    assert.ok(notified > 0, 'switching kids mode re-renders the catalog readers')
    assert.deepEqual(catalog.getCatalogSnapshot().map((item) => item.mediaId), ['cartoon', 'older'])
    assert.equal(catalog.getItemSnapshot('thriller'), undefined, 'the detail page fallback cannot fill itself from a hidden download')
    assert.equal(catalog.getLocalFileSnapshot('thriller-file'), undefined, 'local playback cannot open a hidden download')
    assert.equal(catalog.getLocalFileSnapshot('unrated-file'), undefined)
    assert.equal(catalog.getLocalFileSnapshot('cartoon-file')?.item.mediaId, 'cartoon')
    assert.equal(catalog.getOwnedSnapshot().length, 4, 'resume and repair still see every download of the account')

    rememberKidsPolicy(owner, { active: false })
    assert.equal(catalog.getCatalogSnapshot().length, 4)
  } finally {
    hooks.deregister()
    delete (globalThis as any).kidsCatalogFiles
  }
})
