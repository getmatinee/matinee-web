// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Lock-screen controls through navigator.mediaSession. Music on Android has its own native session

import { registerPlugin, Capacitor, type PluginListenerHandle } from '@capacitor/core'
import { isNativeApp } from '@/lib/runtimeConfig'
import { getDeviceId, getSessionScope } from '@/lib/api'
import { readAudioPreferences } from '@/lib/audioPreferences'
import { logNative } from '@/lib/native/debugLog'

export type MediaPlaybackState = 'none' | 'paused' | 'playing'
export type MediaAction =
  | 'play'
  | 'pause'
  | 'previoustrack'
  | 'nexttrack'
  | 'seekto'
  | 'seekbackward'
  | 'seekforward'

export interface MediaMetadataInput {
  title?: string
  artist?: string
  album?: string
  artworkUrl?: string
  mediaId?: string
  mediaFileId?: string
  localArtworkUrl?: string
}

export interface MediaActionDetails {
  action?: MediaAction
  seekTime?: number | null
}

interface NativeMediaSessionPlugin {
  setSessionContext(options: {
    baseUrl: string
    userId: string
    token: string
    deviceId: string
    quality: string
    volumeLeveling: boolean
  }): Promise<void>
  setVideoMetadata(options: {
    title: string
    artist: string
    album: string
    mediaFileId: string
    artworkUrl: string
  }): Promise<void>
  setVideoPlaybackState(options: { playbackState: MediaPlaybackState }): Promise<void>
  setVideoPositionState(options: {
    duration?: number
    position?: number
    playbackRate?: number
  }): Promise<void>
  setVideoActions(options: { actions: MediaAction[] }): Promise<void>
  addListener(
    event: 'actionHandler',
    callback: (details: MediaActionDetails) => void,
  ): Promise<PluginListenerHandle>
}

const handlers = new Map<MediaAction, (details: MediaActionDetails) => void>()
let plugin: NativeMediaSessionPlugin | null = null
let queue: Promise<void> = Promise.resolve()

function isAndroidNative(): boolean {
  return isNativeApp() && Capacitor.getPlatform() === 'android'
}

let nativeActionListenerAttached = false
function ensureNativeActionListener(): void {
  if (nativeActionListenerAttached) return
  nativeActionListenerAttached = true
  void nativePlugin()
    .addListener('actionHandler', (details) => {
      if (details?.action) handlers.get(details.action)?.(details)
    })
    .catch((err) => logNative(`mediaSession native action listener failed: ${err}`))
}

// Android video session runs exactly while the player modal publishes a title, which also tells music's bindings apart from the video's
const VIDEO_ACTIONS: MediaAction[] = [
  'play',
  'pause',
  'seekto',
  'nexttrack',
  'previoustrack',
  'seekbackward',
  'seekforward',
]
let videoOpen = false
let videoActionsPending = false

// Rebinding unbinds all seven handlers first, so pushing that gap would blank the lock screen for a frame. One push per task covers both halves
function pushVideoActions(): void {
  if (videoActionsPending) return
  videoActionsPending = true
  queueMicrotask(() => {
    videoActionsPending = false
    if (!videoOpen) return
    const actions = VIDEO_ACTIONS.filter((action) => handlers.has(action))
    enqueue('setVideoActions', () => nativePlugin().setVideoActions({ actions }))
  })
}

function nativePlugin(): NativeMediaSessionPlugin {
  if (!plugin) {
    plugin = registerPlugin<NativeMediaSessionPlugin>('MediaSession')
    if (!Capacitor.isPluginAvailable('MediaSession')) logNative('mediaSession native NOT AVAILABLE')
  }
  return plugin
}

function enqueue(label: string, op: () => Promise<void>): Promise<void> {
  queue = queue.then(op).catch((err) => logNative(`mediaSession ${label} failed: ${err}`))
  return queue
}

function webSession(): MediaSession | null {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return null
  return navigator.mediaSession
}

export async function setMediaMetadata(meta: MediaMetadataInput): Promise<void> {
  const artwork =
    meta.artworkUrl && /^https?:\/\//.test(meta.artworkUrl)
      ? [{ src: meta.artworkUrl, sizes: '480x480', type: 'image/jpeg' }]
      : []
  if (isAndroidNative()) {
    videoOpen = true
    ensureNativeActionListener()
    enqueue('setVideoMetadata', () =>
      nativePlugin().setVideoMetadata({
        title: meta.title ?? '',
        artist: meta.artist ?? '',
        album: meta.album ?? '',
        mediaFileId: meta.mediaFileId ?? '',
        artworkUrl: artwork[0]?.src ?? '',
      }),
    )
    pushVideoActions()
    return
  }
  try {
    const session = webSession()
    if (session) {
      session.metadata = new MediaMetadata({
        title: meta.title,
        artist: meta.artist,
        album: meta.album,
        artwork: meta.localArtworkUrl ? [{ src: meta.localArtworkUrl, sizes: '480x480', type: 'image/jpeg' }] : artwork,
      })
    }
  } catch (err) {
    logNative(`mediaSession setMetadata failed: ${err}`)
  }
}

export async function setMediaPlaybackState(state: MediaPlaybackState): Promise<void> {
  if (isAndroidNative()) {
    if (!videoOpen) return
    if (state === 'none') videoOpen = false
    enqueue(`setVideoPlaybackState(${state})`, () =>
      nativePlugin().setVideoPlaybackState({ playbackState: state }),
    )
    return
  }
  try {
    const session = webSession()
    if (session) session.playbackState = state
  } catch {}
}

export async function setMediaPositionState(pos: {
  duration?: number
  position?: number
  playbackRate?: number
}): Promise<void> {
  const duration = Number.isFinite(pos.duration) && pos.duration! >= 0 ? pos.duration : undefined
  const position =
    Number.isFinite(pos.position) && pos.position! >= 0
      ? Math.min(pos.position!, duration ?? pos.position!)
      : undefined
  const playbackRate =
    Number.isFinite(pos.playbackRate) && pos.playbackRate! > 0 ? pos.playbackRate! : 1
  if (isAndroidNative()) {
    if (videoOpen) {
      enqueue('setVideoPositionState', () =>
        nativePlugin().setVideoPositionState({ duration, position, playbackRate }),
      )
    }
    return
  }
  try {
    const session = webSession()
    if (session?.setPositionState) {
      if (duration === undefined) session.setPositionState()
      else session.setPositionState({ duration, position: position ?? 0, playbackRate })
    }
  } catch {}
}

export async function setMediaActionHandler(
  action: MediaAction,
  handler: ((details: MediaActionDetails) => void) | null,
): Promise<void> {
  if (handler) handlers.set(action, handler)
  else handlers.delete(action)

  if (isAndroidNative()) {
    if (videoOpen) pushVideoActions()
    return
  }
  try {
    const session = webSession()
    if (session) {
      session.setActionHandler(
        action as MediaSessionAction,
        handler ? (details) => handler({ seekTime: details.seekTime }) : null,
      )
    }
  } catch (err) {
    logNative(`mediaSession setActionHandler(${action}) failed: ${err}`)
  }
}

// Session check runs when the call's turn comes, so a queued handoff cannot install credentials of an account signed out meanwhile
export function setMediaSessionContext(baseUrl: string, userId: string, token: string, scope: string | null): Promise<void> {
  if (!isNativeApp()) return Promise.resolve()
  const prefs = readAudioPreferences()
  const context = {
    baseUrl, userId, token, deviceId: getDeviceId() ?? '',
    quality: prefs.streamQuality, volumeLeveling: prefs.volumeLeveling,
  }
  return enqueue('setSessionContext', async () => {
    if (scope !== getSessionScope()) return
    await nativePlugin().setSessionContext(context)
  })
}
