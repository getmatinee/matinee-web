// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Downloads retain their account owner through late writes and failed persistence, and keep their subtitle files with them

import assert from 'node:assert/strict'
import test from 'node:test'
import { registerHooks } from 'node:module'
import { getSessionScope } from '@/lib/api'

test('catalog isolation survives account changes, late writes and disk failures', async () => {
  const values = new Map<string, string>()
  let document: unknown = null
  let failWrite = false
  let failAfterWrite = false
  let readError: Error | null = null
  let failCopy = false
  let backup: unknown = null
  const deleted: string[] = []
  Object.assign(globalThis, {
    localStorage: { getItem: (key: string) => values.get(key) ?? null },
    window: { Capacitor: { isNativePlatform: () => true } },
    catalogTestFiles: {
      read: async () => { if (readError) throw readError; return structuredClone(document) },
      write: async (_path: string, next: unknown) => {
        if (failWrite) throw new Error('disk full')
        document = structuredClone(next)
        if (failAfterWrite) throw new Error('write acknowledgement lost')
      },
      copy: async () => {
        if (failCopy) throw new Error('backup unavailable')
        backup = structuredClone(document)
      },
      remove: async (path: string) => { deleted.push(path) },
    },
  })
  const hooks = registerHooks({ resolve(specifier, context, next) {
    if (specifier === '@/lib/native/capacitor' && context.parentURL?.endsWith('/catalog.ts')) {
      return { url: 'data:text/javascript,export const OFFLINE_DIR="matinee", readJsonFile=globalThis.catalogTestFiles.read, writeJsonFile=globalThis.catalogTestFiles.write, deleteFileQuiet=globalThis.catalogTestFiles.remove, getFilesystem=()=>globalThis.catalogTestFiles, getDataDirectory=()=>"DATA"', shortCircuit: true }
    }
    return next(specifier, context)
  } })
  const select = (user: string, server = 'https://first.test') => {
    values.set('user', JSON.stringify({ id: user }))
    values.set('token', 'mtk_' + user)
    values.set('serverBaseUrl', server)
    return getSessionScope()!
  }
  try {
    const { loadCatalog, upsertItem, getCatalogSnapshot, getLocalFileSnapshot, getStoredItems, updateItem, deleteItem } = await import('@/lib/offline/catalog')
    document = '{truncated'
    readError = new Error('disk unavailable')
    await assert.rejects(loadCatalog(), /disk unavailable/)
    assert.equal(backup, null)
    readError = new SyntaxError('invalid JSON')
    failCopy = true
    await assert.rejects(loadCatalog(), /backup unavailable/)
    assert.equal(document, '{truncated')
    failCopy = false
    failWrite = true
    await assert.rejects(loadCatalog(), /disk full/)
    assert.equal(backup, '{truncated')
    assert.equal(document, '{truncated')
    readError = null
    failWrite = false
    const unassigned = { mediaId: 'old', title: 'Old download', mediaType: 'movie', files: [], artwork: {}, status: 'ready' }
    document = { items: [unassigned, null] }
    assert.deepEqual(await loadCatalog(), { items: [] })
    assert.deepEqual(backup, { items: [unassigned, null] })
    assert.deepEqual(document, { items: [unassigned] })
    assert.deepEqual(getStoredItems(), [unassigned])
    const first = {
      owner: select('first'), storageId: 'storage-first', mediaId: 'same-item', mediaType: 'music',
      title: 'First account', files: [{ mediaFileId: 'same-file', localPath: 'first.m4a', sizeBytes: 100, container: 'm4a' }],
      artwork: {}, status: 'ready' as const, progress: 100, downloadedAt: '', serverUrl: 'https://first.test/api',
    }
    await upsertItem(first)
    assert.equal(getCatalogSnapshot(), getCatalogSnapshot())
    const second = { ...first, owner: select('second'), storageId: 'storage-second', title: 'Second account', files: [{ ...first.files[0], localPath: 'second.m4a' }] }
    assert.deepEqual(getCatalogSnapshot(), [])
    await upsertItem(second)
    await updateItem(first, { title: 'Late first response' })
    assert.equal(getCatalogSnapshot()[0].title, 'Second account')
    assert.equal(getLocalFileSnapshot('same-file')?.file.localPath, 'second.m4a')
    for (const status of ['queued', 'downloading', 'error'] as const) {
      await updateItem(second, { status })
      assert.equal(getLocalFileSnapshot('same-file')?.file.localPath, 'second.m4a', `a finished file stays playable while its item is ${status}`)
    }
    await updateItem(second, { status: 'ready' })
    failWrite = true
    await assert.rejects(deleteItem(second), /disk full/)
    assert.equal(getLocalFileSnapshot('same-file')?.file.localPath, 'second.m4a')
    assert.deepEqual(deleted, [])
    failWrite = false
    await deleteItem(second)
    assert.deepEqual(deleted, ['second.m4a'])
    const replacement = { ...second, storageId: 'replacement', title: 'New download' }
    await upsertItem(replacement)
    await updateItem(second, { title: 'Stale completion' })
    await deleteItem(second)
    assert.equal(getCatalogSnapshot()[0].title, 'New download')
    select('first', 'https://another.test')
    assert.deepEqual(getCatalogSnapshot(), [])
    select('first')
    assert.equal(getCatalogSnapshot()[0].title, 'Late first response')
    failAfterWrite = true
    await assert.rejects(updateItem(first, { title: 'Persisted without acknowledgement' }), /acknowledgement lost/)
    assert.equal(getCatalogSnapshot()[0].title, 'Late first response')
    failAfterWrite = false
    await upsertItem(replacement)
    assert.equal(getCatalogSnapshot()[0].title, 'Persisted without acknowledgement')
    values.delete('token')
    assert.deepEqual(getCatalogSnapshot(), [])
  } finally {
    hooks.deregister()
    delete (globalThis as any).localStorage
    delete (globalThis as any).window
    delete (globalThis as any).catalogTestFiles
  }
})

test('an episode whose file was replaced on the server still finds its download', async () => {
  const { offlineSeasons } = await import('@/lib/offline/catalog')
  const file = (mediaFileId: string, episodeId?: string) => ({ mediaFileId, episodeId, localPath: `${mediaFileId}.mp4`, sizeBytes: 1, container: 'mp4' })
  const item = {
    owner: 'o', storageId: 's', mediaId: 'm', mediaType: 'tv_series', title: 'Show', status: 'ready' as const, progress: 100,
    downloadedAt: '', serverUrl: '', artwork: {}, detail: { title: 'Show' },
    seasons: [{ season_number: 1 }],
    episodesBySeason: { 1: [
      { id: 'kept', media_file_id: 'kept-file' },
      { id: 'replaced', media_file_id: 'new-file' },
      { id: 'twice', media_file_id: 'other-file' },
      { id: 'online', media_file_id: 'online-file' },
    ] },
    files: [file('kept-file', 'kept'), file('old-file', 'replaced'), file('first-copy', 'twice'), file('second-copy', 'twice'), file('nameless')],
  }
  const played = (source: typeof item) => offlineSeasons(source)[0].episodes?.map((episode) => episode.media_file_id)
  assert.deepEqual(played(item), ['kept-file', 'old-file', 'other-file', 'online-file'])
  const nested = { ...item, detail: { seasons: [{ season_number: 1, episodes: item.episodesBySeason[1] }] } }
  assert.deepEqual(played(nested as unknown as typeof item), ['kept-file', 'old-file', 'other-file', 'online-file'])
})

test('subtitle files belong to their download for size, cleanup and deletion', async () => {
  const { itemLocalPaths, itemSizeBytes } = await import('@/lib/offline/catalog')
  const subtitle = (localPath: string, sizeBytes?: number) => ({ language: 'de', title: '', forced: false, default: false, localPath, sizeBytes })
  const item = {
    owner: 'o', storageId: 's', mediaId: 'm', mediaType: 'tv_series', title: 'Show', status: 'ready' as const, progress: 100,
    downloadedAt: '', serverUrl: '', artwork: { poster: 'matinee/art/s-poster.jpg' }, stills: { e1: 'matinee/art/s-e1.jpg' },
    files: [
      { mediaFileId: 'e1', localPath: 'matinee/media/s-e1.mp4', sizeBytes: 1000, container: 'mp4', subtitles: [subtitle('matinee/media/s-e1.0.vtt', 20), subtitle('matinee/media/s-e1.1.vtt')] },
      { mediaFileId: 'e2', localPath: 'matinee/media/s-e2.mp4', sizeBytes: 500, container: 'mp4' },
    ],
  }
  assert.equal(itemSizeBytes(item), 1520)
  assert.deepEqual(itemLocalPaths(item), [
    'matinee/media/s-e1.mp4', 'matinee/media/s-e1.0.vtt', 'matinee/media/s-e1.1.vtt', 'matinee/media/s-e2.mp4',
    'matinee/art/s-poster.jpg', 'matinee/art/s-e1.jpg',
  ])
})

test('a file list written from a pipeline copy keeps the subtitles fetched meanwhile', async () => {
  const { keepSubtitleState } = await import('@/lib/offline/catalog')
  const file = (mediaFileId: string, extra: object = {}) => ({ mediaFileId, localPath: `matinee/media/s-${mediaFileId}.mp4`, sizeBytes: 1, container: 'mp4', ...extra })
  const fetched = { subtitles: [{ language: 'de', title: '', forced: false, default: true, localPath: 'matinee/media/s-e1.2.vtt' }], subtitlesRetryAt: 5, subtitleAttempts: 1 }
  const current = [file('e1', fetched), file('e2')]
  assert.deepEqual(keepSubtitleState(current, [file('e1'), file('e2'), file('e3')]), [file('e1', fetched), file('e2'), file('e3')])
  const settled = file('e1', { subtitles: [] })
  assert.deepEqual(keepSubtitleState(current, [settled]), [settled], 'a list that carries its own subtitle state wins')
  const moved = { ...file('e1'), localPath: 'matinee/media/other.mp4' }
  assert.deepEqual(keepSubtitleState(current, [moved]), [moved], 'subtitles named after another video file are not carried over')
})
