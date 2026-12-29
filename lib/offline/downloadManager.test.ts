// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Exercises download admission, native reconciliation and offline subtitle files with real catalog persistence

import assert from 'node:assert/strict'
import test from 'node:test'
import { registerHooks } from 'node:module'
import { api, getSessionScope } from '@/lib/api'

const turn = () => new Promise<void>((resolve) => setImmediate(resolve))
async function until(check: () => boolean) {
  for (let i = 0; i < 100 && !check(); i++) await turn()
  assert.ok(check(), 'operation did not settle')
}

test('double taps share one download and foreign completions survive acknowledgement failures, also on iOS 15 without randomUUID', async () => {
  const values = new Map<string, string>()
  const events = new Map<string, (event: any) => void>()
  let persisted: unknown = null
  let failAcknowledge = false
  let enqueueCalls = 0
  let freeSpace = 1e12
  const jobs = new Map<string, any>()
  const disk = new Map<string, string>()
  let releaseContext!: () => void
  const contextReady = new Promise<void>((resolve) => { releaseContext = resolve })
  const originalPost = api.post, originalGet = api.get
  const native = {
    getAbsoluteMediaDir: async () => '/data/matinee/media',
    getFreeSpace: async () => freeSpace,
    isNativeDownloaderAvailable: () => true,
    BackgroundDownloader: {
      addListener: async (name: string, callback: (event: any) => void) => { events.set(name, callback); return { remove: async () => {} } },
      enqueue: async ({ jobs: incoming }: { jobs: any[] }) => {
        enqueueCalls++
        for (const job of incoming) jobs.set(job.id, { ...job, state: 'queued' })
      },
      getState: async () => ({ jobs: [...jobs.values()] }),
      acknowledge: async ({ ids }: { ids: string[] }) => {
        if (failAcknowledge) throw new Error('native persistence unavailable')
        for (const id of ids) jobs.delete(id)
      },
      cancel: async () => {},
    },
  }
  Object.assign(globalThis, {
    localStorage: { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value), removeItem: (key: string) => values.delete(key) },
    window: { Capacitor: { isNativePlatform: () => true } },
    downloadManagerTest: {
      native, contextReady,
      readJsonFile: async () => persisted,
      writeJsonFile: async (_path: string, value: unknown) => { persisted = structuredClone(value) },
      fs: { writeFile: async ({ path, data }: { path: string; data: string }) => { disk.set(path, data) } },
      remove: async (path: string) => { disk.delete(path) },
    },
  })
  const hooks = registerHooks({ resolve(specifier, context, next) {
    const parent = context.parentURL ?? ''
    let code: string | undefined
    if (specifier === '@/lib/native/capacitor' && (parent.endsWith('/catalog.ts') || parent.endsWith('/downloadManager.ts'))) {
      code = 'export const OFFLINE_DIR="matinee", OFFLINE_MEDIA_DIR="matinee/media", OFFLINE_ART_DIR="matinee/art", readJsonFile=globalThis.downloadManagerTest.readJsonFile, writeJsonFile=globalThis.downloadManagerTest.writeJsonFile, deleteFileQuiet=globalThis.downloadManagerTest.remove, getFilesystem=()=>globalThis.downloadManagerTest.fs, getDataDirectory=()=>"DATA"'
    }
    if (specifier === '@/lib/i18n') code = 'export const translateStatic=(key)=>key'
    if (parent.endsWith('/downloadManager.ts')) {
      if (specifier === '@capacitor/core') code = 'export const Capacitor={getPlatform:()=>"android"}'
      if (specifier === '@/lib/native/backgroundDownloader') code = 'export const {BackgroundDownloader,getAbsoluteMediaDir,getFreeSpace,isNativeDownloaderAvailable}=globalThis.downloadManagerTest.native'
      if (specifier === '@/lib/native/carSession') code = 'export const ensureCarSessionContext=()=>globalThis.downloadManagerTest.contextReady'
      if (specifier === '@/lib/native/notifications') code = 'export const notifyDownloadFailed=()=>{},notifyDownloadReady=()=>{},registerDownloadNotificationTapRoute=async()=>{},requestNotificationPermissionOnce=async()=>{}'
      if (specifier === '@/lib/codecSupport') code = 'export const getClientCapabilities=()=>({video_codecs:[],audio_codecs:[],containers:[]})'
    }
    return code ? { url: 'data:text/javascript,' + encodeURIComponent(code), shortCircuit: true } : next(specifier, context)
  } })
  const select = (id: string) => {
    values.set('user', JSON.stringify({ id }))
    values.set('token', 'mtk_' + id)
    values.set('serverBaseUrl', 'https://server.test')
    return getSessionScope()!
  }
  Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true })
  try {
    api.post = (async () => ({ data: { bytes: 100 } })) as typeof api.post
    api.get = (async () => ({ data: {} })) as typeof api.get
    const catalog = await import('@/lib/offline/catalog')
    const manager = await import('@/lib/offline/downloadManager')
    const owner = select('first')
    const request = { mediaId: 'album', mediaType: 'music', title: 'Album', files: [{ mediaFileId: 'one' }, { mediaFileId: 'two' }] }
    await Promise.all([manager.enqueueDownload(request), manager.enqueueDownload(request)])
    assert.equal(catalog.getStoredItems().length, 1)
    releaseContext()
    await until(() => {
      const failed = catalog.getStoredItems().find((item) => item.status === 'error')
      assert.equal(failed, undefined, failed?.lastError)
      return jobs.size === 2
    })
    assert.equal(enqueueCalls, 1)
    const item = (await catalog.getItem('album', owner))!
    assert.ok([...jobs.keys()].every((id) => id.startsWith(item.storageId + '-')))
    await assert.rejects(manager.enqueueDownload({ ...request, files: [{ mediaFileId: 'three' }] }), /downloadInProgress/)
    select('second')
    failAcknowledge = true
    for (const job of jobs.values()) {
      Object.assign(job, { state: 'completed', finalPath: '/data/matinee/media/' + job.id + '.m4a', sizeBytes: 50, container: 'm4a' })
    }
    await manager.resumeIncompleteDownloads()
    assert.deepEqual(catalog.getCatalogSnapshot(), [])
    assert.equal((await catalog.getItem('album', owner))?.files.length, 2)
    assert.equal((await catalog.getItem('album', owner))?.status, 'ready')
    assert.equal(jobs.size, 2)
    failAcknowledge = false
    await manager.resumeIncompleteDownloads()
    assert.equal(jobs.size, 0)
    assert.equal((await catalog.getItem('album', owner))?.files.length, 2)
    jobs.set('unassigned-terminal', { id: 'unassigned-terminal', state: 'completed' })
    await manager.resumeIncompleteDownloads()
    assert.equal(jobs.size, 0)
    select('first')
    await manager.enqueueDownload({ ...request, mediaId: 'pending' })
    await until(() => {
      const failed = catalog.getStoredItems().find((item) => item.status === 'error')
      assert.equal(failed, undefined, failed?.lastError)
      return jobs.size === 2
    })
    select('second')
    for (const job of jobs.values()) Object.assign(job, { state: 'cancelled', retryable: true })
    await manager.resumeIncompleteDownloads()
    assert.equal((await catalog.getItem('pending', owner))?.status, 'queued')
    assert.ok((await catalog.getItem('pending', owner))?.pendingRequest)
    assert.equal(jobs.size, 0)

    select('first')
    const refreshed: any[] = []
    Object.assign(native.BackgroundDownloader, { refreshHeaders: async (options: any) => { refreshed.push(options) } })
    const liveJobs = () => [...jobs.values()].filter((job) => job.mediaId === 'live')
    const liveItem = () => catalog.getStoredItems().find((item) => item.mediaId === 'live')
    await manager.enqueueDownload({ ...request, mediaId: 'live', mediaType: 'movie', certificationAge: 6 })
    assert.equal(liveItem()?.certificationAge, 6, 'kids mode can judge a download before its metadata is cached')
    await until(() => liveJobs().length === 2)
    await manager.resumeIncompleteDownloads()
    assert.equal(refreshed.at(-1)?.owner, owner, 'restored native jobs need headers from the web layer')
    assert.equal(refreshed.at(-1)?.headers.Authorization, 'Bearer mtk_first')
    const [interrupted] = liveJobs()
    events.get('downloadProgress')!({ id: interrupted.id, mediaId: 'live', phase: 'transferring', progress: 0.5, bytes: 1, total: 2 })
    await until(() => liveItem()?.status === 'downloading')
    events.get('downloadFailed')!({ id: interrupted.id, mediaId: 'live', error: 'fgs-timeout', reason: 'network', retryable: true })
    await until(() => !jobs.has(interrupted.id))
    assert.equal(liveItem()?.status, 'queued', 'a retryable failure resumes later instead of failing the item')
    assert.equal(liveItem()?.reason, 'network', 'a parked item says what it waits for')

    const margin = 500 * 1024 * 1024
    freeSpace = margin + 150
    await assert.rejects(manager.enqueueDownload({ ...request, mediaId: 'roomy', files: [{ mediaFileId: 'big' }] }), /offline\.notEnoughSpace/,
      'the queued downloads still claim their estimated bytes')
    assert.equal(catalog.getStoredItems().some((item) => item.mediaId === 'roomy'), false)
    freeSpace = 1e12

    const [running] = liveJobs()
    events.get('downloadProgress')!({ id: running.id, mediaId: 'live', phase: 'transferring', progress: 0.1, bytes: 1, total: 10 })
    await until(() => liveItem()?.status === 'downloading')
    assert.equal(liveItem()?.reason, undefined, 'bytes flowing again clear the waiting reason')
    const vtt = 'WEBVTT\n\n00:00.000 --> 00:01.000\nHallo\n'
    let thirdTrack = '<html>proxy error</html>'
    const statusAsked: string[] = []
    const trackAsked: string[] = []
    let releaseStatus!: () => void
    const statusGate = new Promise<void>((resolve) => { releaseStatus = resolve })
    let statusUnreachable = false
    api.get = (async (path: string) => {
      if (path.startsWith('/downloads/status/')) {
        statusAsked.push(path)
        await statusGate
        if (statusUnreachable) throw new Error('Network Error')
        return { data: { status: 'none', subtitles: [
          { index: 2, language: 'de', title: 'Deutsch', forced: false, default: true, url: '/api/media-files/f/subtitles/2.vtt' },
          { index: 3, language: 'en', title: '', forced: true, default: false, url: '/api/media-files/f/subtitles/3.vtt' },
        ] } }
      }
      if (path === 'https://server.test/api/media-files/f/subtitles/2.vtt') { trackAsked.push(path); return { data: vtt } }
      if (path === 'https://server.test/api/media-files/f/subtitles/3.vtt') { trackAsked.push(path); return { data: thirdTrack } }
      return { data: {} }
    }) as typeof api.get
    events.get('downloadCompleted')!({ id: running.id, mediaId: 'live', finalPath: '/data/matinee/media/' + running.id + '.mp4', sizeBytes: 10, container: 'mp4' })
    await until(() => liveItem()?.files.length === 1 && statusAsked.length > 0)
    assert.equal(liveItem()?.files[0].subtitles, undefined, 'the finished file is playable before its subtitles arrive')
    releaseStatus()
    await until(() => liveItem()?.files[0].subtitlesRetryAt !== undefined)
    const base = 'matinee/media/' + running.id
    const german = { language: 'de', title: 'Deutsch', forced: false, default: true, localPath: base + '.2.vtt', sizeBytes: vtt.length }
    const english = { language: 'en', title: '', forced: true, default: false, localPath: base + '.3.vtt', sizeBytes: vtt.length }
    assert.deepEqual(liveItem()?.files[0].subtitles, [german], 'one bad subtitle leaves the others playable, even while the item still downloads')
    assert.equal(liveItem()?.files[0].subtitleAttempts, 1)
    assert.ok(liveItem()!.files[0].subtitlesRetryAt! > Date.now(), 'the missing track waits out a back-off')
    assert.deepEqual([...disk.keys()], [base + '.2.vtt'])
    assert.equal(liveItem()?.status, 'downloading', 'the video itself still counts as downloaded')

    assert.equal(manager.canRetryDownload(liveItem()!), false, 'a download waiting for the network resumes by itself')
    const pendingItem = (await catalog.getItem('pending', owner))!
    const pendingItemState = () => catalog.getStoredItems().find((item) => item.mediaId === 'pending')
    for (const file of ['two', 'one']) {
      events.get('downloadFailed')!({ id: pendingItem.storageId + '-' + file, mediaId: 'pending', error: 'ENOSPC', reason: 'storage_full', retryable: true })
      await until(() => !jobs.has(pendingItem.storageId + '-' + file))
    }
    assert.equal(pendingItemState()?.status, 'queued')
    assert.equal(pendingItemState()?.reason, 'storage_full')
    assert.equal(manager.canRetryDownload(pendingItemState()!), true, 'a full disk does not clear by itself, so the parked item offers a retry')
    await manager.retryDownload(pendingItemState()!)
    await until(() => jobs.has(pendingItem.storageId + '-one') && jobs.has(pendingItem.storageId + '-two'))
    assert.equal(pendingItemState()?.reason, undefined, 'the retried item no longer claims to wait')
    events.get('downloadFailed')!({ id: pendingItem.storageId + '-one', mediaId: 'pending', error: 'ENOSPC', reason: 'storage_full', retryable: false })
    await until(() => catalog.getStoredItems().find((item) => item.mediaId === 'pending')?.status === 'error')
    const failedItem = (await catalog.getItem('pending', owner))!
    assert.equal(failedItem.reason, 'storage_full')
    assert.equal(manager.canRetryDownload(failedItem), true, 'a failed item keeps the request its retry needs')
    await manager.retryDownload(failedItem)
    const retried = (await catalog.getItem('pending', owner))!
    assert.equal(retried.status, 'queued')
    assert.equal(retried.reason, undefined)
    assert.equal(retried.storageId, failedItem.storageId, 'a retry resumes into the same storage')

    const posted: string[] = []
    api.post = (async (path: string) => { posted.push(path); return { data: {} } }) as typeof api.post
    await manager.cancelDownload(liveItem()!)
    assert.equal(posted.includes('/downloads/cancel'), false, 'the native job already posts the server cancel')

    const settle = async () => { for (let i = 0; i < 50; i++) await turn() }
    const liveFile = () => liveItem()!.files[0]
    let asked = statusAsked.length
    await manager.resumeIncompleteDownloads()
    await settle()
    assert.equal(statusAsked.length, asked, 'a file inside its back-off is not asked again')

    thirdTrack = vtt
    trackAsked.length = 0
    await catalog.updateItemFile(liveItem()!, liveFile().mediaFileId, { subtitlesRetryAt: 0 })
    await manager.resumeIncompleteDownloads()
    await until(() => liveFile().subtitlesRetryAt === undefined)
    assert.deepEqual(liveFile().subtitles, [german, english], 'the next reconcile after the back-off fetches what is missing')
    assert.deepEqual(trackAsked, ['https://server.test/api/media-files/f/subtitles/3.vtt'], 'and only that')
    assert.equal(liveFile().subtitleAttempts, undefined)
    assert.deepEqual([...disk.keys()].sort(), [base + '.2.vtt', base + '.3.vtt'])
    asked = statusAsked.length
    await manager.resumeIncompleteDownloads()
    await settle()
    assert.equal(statusAsked.length, asked, 'a file whose subtitles are stored is not asked for again')

    statusUnreachable = true
    await catalog.updateItemFile(liveItem()!, liveFile().mediaFileId, { subtitlesRetryAt: 0 })
    await manager.resumeIncompleteDownloads()
    await until(() => statusAsked.length > asked)
    await settle()
    assert.equal(liveFile().subtitleAttempts, undefined, 'an unreachable server charges the file no attempt')
    assert.equal(liveFile().subtitlesRetryAt, 0)
    assert.deepEqual(liveFile().subtitles, [german, english])
    await catalog.updateItemFile(liveItem()!, liveFile().mediaFileId, { subtitlesRetryAt: undefined })
    await manager.removeDownload(liveItem()!)
    assert.deepEqual([...disk.keys()], [], 'removing the download removes its subtitle files')

    select('first')
    const album = (await catalog.getItem('album', owner))!
    assert.equal(album.status, 'ready')
    await catalog.updateItem(album, { stills: { one: 'matinee/art/one-still' } })
    await manager.enqueueDownload({ ...request, files: [{ mediaFileId: 'three' }] })
    assert.deepEqual((await catalog.getItem('album', owner))?.stills, { one: 'matinee/art/one-still' },
      'queuing more episodes keeps the stills of the downloaded ones, which offline has no way to fetch again')

    const answers: Record<string, unknown> = {
      '/tv/show': { title: 'Show', certification_age: 12 },
      '/media/show/cast': { cast: [{ id: 'actor' }] },
      '/tv/show/seasons': [{ season_number: 1 }, { season_number: 2 }],
      '/tv/show/seasons/1/episodes': [{ id: 'first' }],
      '/tv/show/seasons/2/episodes': [{ id: 'other' }],
    }
    api.get = (async (path: string) => {
      if (!(path in answers)) throw new Error('Network Error')
      return { data: answers[path] }
    }) as typeof api.get
    const show = () => catalog.getStoredItems().find((item) => item.mediaId === 'show')
    const series = { mediaId: 'show', mediaType: 'tv_series', title: 'Show' }
    await manager.enqueueDownload({ ...series, files: [{ mediaFileId: 's1' }] })
    await until(() => jobs.has(show()?.storageId + '-s1') && show()?.episodesBySeason !== undefined)
    events.get('downloadCompleted')!({ id: show()!.storageId + '-s1', mediaId: 'show', finalPath: '/data/matinee/media/s1.mp4', sizeBytes: 1, container: 'mp4' })
    await until(() => show()?.status === 'ready')
    delete answers['/tv/show']
    delete answers['/media/show/cast']
    delete answers['/tv/show/seasons/2/episodes']
    answers['/tv/show/seasons/1/episodes'] = [{ id: 'first' }, { id: 'second' }]
    await manager.enqueueDownload({ ...series, files: [{ mediaFileId: 's2' }] })
    await until(() => (show()?.episodesBySeason?.['1'] as unknown[] | undefined)?.length === 2)
    assert.deepEqual(show()?.episodesBySeason?.['2'], [{ id: 'other' }], 'a season that could not be read again keeps its episodes')
    assert.deepEqual(show()?.detail, { title: 'Show', certification_age: 12 }, 'a failed request leaves the stored page alone')
    assert.deepEqual(show()?.cast, [{ id: 'actor' }])
  } finally {
    delete (crypto as { randomUUID?: unknown }).randomUUID
    releaseContext()
    hooks.deregister()
    api.post = originalPost
    api.get = originalGet
    delete (globalThis as any).downloadManagerTest
    delete (globalThis as any).window
    delete (globalThis as any).localStorage
  }
})
