// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Storage cleanup accounts for unassigned files and preserves every owned or active download with its subtitle files

import assert from 'node:assert/strict'
import test from 'node:test'
import { registerHooks } from 'node:module'

test('unassigned cleanup preserves other accounts and active native jobs', async () => {
  const item = (owner: string | undefined, storageId: string, name: string) => ({
    owner, storageId, mediaId: name, title: name, mediaType: 'movie', status: 'ready',
    files: [{ mediaFileId: name, localPath: 'matinee/media/' + name + '.mp4', sizeBytes: 100, container: 'mp4' }], artwork: {},
  })
  const first = item('["https://server.test","first"]', 'first-store', 'first')
  const subtitle = { language: 'de', title: '', forced: false, default: false, localPath: 'matinee/media/first.0.vtt', sizeBytes: 10 }
  let document = { items: [{ ...first, files: [{ ...first.files[0], subtitles: [subtitle] }] }, item('["https://server.test","second"]', 'second-store', 'second'), item(undefined, '', 'old')] }
  const files = new Map<string, number>([
    ['matinee/media/first.mp4', 100], ['matinee/media/second.mp4', 100], ['matinee/media/old.mp4', 100],
    ['matinee/media/orphan.mp4', 100], ['matinee/media/active.mp4.part', 100], ['matinee/media/second-store-unused.mp4.part', 100],
    ['matinee/art/orphan.jpg', 50], ['matinee/media/first.0.vtt', 10],
  ])
  let failDelete = false
  Object.assign(globalThis, {
    window: { Capacitor: { isNativePlatform: () => true } },
    localStorage: { getItem: () => null },
    downloadStorageTest: {
      readJsonFile: async () => document,
      writeJsonFile: async (_path: string, value: typeof document) => { document = structuredClone(value) },
      fs: {
        readdir: async ({ path }: { path: string }) => ({ files: [...files.entries()].filter(([name]) => name.startsWith(path + '/')).map(([name, size]) => ({ name: name.split('/').pop(), size, type: 'file' })) }),
        deleteFile: async ({ path }: { path: string }) => { if (failDelete) throw new Error('disk unavailable'); files.delete(path) },
      },
    },
  })
  const hooks = registerHooks({ resolve(specifier, context, next) {
    let code: string | undefined
    if (specifier === '@/lib/native/capacitor') code = 'export const OFFLINE_DIR="matinee",OFFLINE_MEDIA_DIR="matinee/media",OFFLINE_ART_DIR="matinee/art",readJsonFile=globalThis.downloadStorageTest.readJsonFile,writeJsonFile=globalThis.downloadStorageTest.writeJsonFile,deleteFileQuiet=async()=>{},getFilesystem=()=>globalThis.downloadStorageTest.fs,getDataDirectory=()=>"DATA"'
    if (specifier === '@/lib/native/backgroundDownloader') code = 'export const isNativeDownloaderAvailable=()=>true,BackgroundDownloader={getState:async()=>({jobs:[{id:"active",state:"transferring"}]})}'
    return code ? { url: 'data:text/javascript,' + encodeURIComponent(code), shortCircuit: true } : next(specifier, context)
  } })
  try {
    const { inspectDownloadStorage, removeUnassignedDownloads } = await import('@/lib/offline/storage')
    const usage = await inspectDownloadStorage()
    assert.equal(usage.totalBytes, 660)
    assert.equal(usage.unassignedBytes, 250, 'the subtitle file of an owned download is not unassigned')
    failDelete = true
    await assert.rejects(removeUnassignedDownloads(), /disk unavailable/)
    assert.equal(document.items.length, 3)
    assert.equal(files.size, 8)
    failDelete = false
    await removeUnassignedDownloads()
    assert.equal(document.items.length, 2)
    assert.equal(files.size, 5)
    assert.ok(files.has('matinee/media/first.0.vtt'))
    const after = await inspectDownloadStorage()
    assert.equal(after.totalBytes, 410)
    assert.equal(after.unassignedBytes, 0)
    assert.ok(files.has('matinee/media/second.mp4'))
    assert.ok(files.has('matinee/media/active.mp4.part'))
    assert.ok(files.has('matinee/media/second-store-unused.mp4.part'))
  } finally {
    hooks.deregister()
    delete (globalThis as any).downloadStorageTest
    delete (globalThis as any).window
    delete (globalThis as any).localStorage
  }
})
