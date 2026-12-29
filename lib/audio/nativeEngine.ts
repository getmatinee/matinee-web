// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// The audio engine both phone apps play through
import { readAudioPreferences } from '@/lib/audioPreferences'
import { logNative } from '@/lib/native/debugLog'
import { expiredReason } from '@/lib/playbackProgress'
import { refreshFavoriteTrackIds } from '@/lib/useFavoriteTracks'
import { registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import type {
  AudioEngine,
  AudioEngineError,
  AudioEngineState,
  MusicTrack,
  ShuffleMode,
  SleepTimerState,
} from '@/lib/audio/engine'
import type { RepeatMode } from '@/lib/queueAdvance'

export interface NativeStatePayload {
  isPlaying?: boolean
  index?: number
  positionSeconds?: number
  durationSeconds?: number
  loading?: boolean
  repeatMode?: RepeatMode
  shuffleMode?: ShuffleMode
  error?: { kind?: string; limit?: string } | null
}

interface NativeQueuePayload {
  tracks?: MusicTrack[]
  index?: number
}

// Implemented by MediaPlayerPlugin on Android and on iOS, so a change here has to land in both
interface MediaPlayerPlugin {
  setQueue(options: {
    tracks: MusicTrack[]
    startIndex: number
    startTimeSeconds: number
    paused?: boolean
  }): Promise<void>
  play(): Promise<void>
  pause(): Promise<void>
  stop(): Promise<void>
  seek(options: { positionSeconds: number }): Promise<void>
  skipTo(options: { index: number; restart: boolean }): Promise<void>
  setRepeatMode(options: { mode: RepeatMode }): Promise<void>
  setShuffleMode(options: { mode: ShuffleMode }): Promise<void>
  setPlaybackRate(options: { rate: number }): Promise<void>
  setVolume(options: { volume: number; muted: boolean }): Promise<void>
  setGain(options: { factor: number }): Promise<void>
  setFavorite(options: { favorite: boolean | null }): Promise<void>
  setSleepTimer(options: { kind: string; endsAt: number }): Promise<void>
  setQuality(options: { quality: string }): Promise<void>
  getState(): Promise<{ state: NativeStatePayload; queue: NativeQueuePayload }>
  addListener(event: 'state', callback: (state: NativeStatePayload) => void): Promise<PluginListenerHandle>
  addListener(event: 'queue', callback: (queue: NativeQueuePayload) => void): Promise<PluginListenerHandle>
  addListener(event: 'sleepElapsed', callback: () => void): Promise<PluginListenerHandle>
  addListener(
    event: 'favorite',
    callback: (favorite: { mediaFileId: string; favorite: boolean }) => void,
  ): Promise<PluginListenerHandle>
}

export function nativeErrorFrom(raw: { kind?: string; limit?: string; reason?: string }): AudioEngineError {
  if (raw.kind === 'limit') return { kind: 'limit', limit: String(raw.limit ?? '') }
  if (raw.kind === 'expired') return { kind: 'expired', reason: expiredReason(raw.reason) }
  return { kind: 'stream' }
}

// Keeps the failure object stable so it toasts once, and clamps the index because the ticker can race a queue swap
export function mergeEngineState(
  previous: AudioEngineState,
  native: NativeStatePayload,
  queueLength: number,
  trackDurationSeconds = 0,
): AudioEngineState {
  const next: AudioEngineState = {
    isPlaying: Boolean(native.isPlaying),
    index: Math.min(Math.max(0, Math.floor(native.index ?? 0)), Math.max(queueLength - 1, 0)),
    positionSeconds: Math.max(0, native.positionSeconds ?? 0),
    durationSeconds: Math.max(0, native.durationSeconds || trackDurationSeconds),
    loading: Boolean(native.loading),
    repeatMode: native.repeatMode ?? previous.repeatMode,
    shuffleMode: native.shuffleMode ?? previous.shuffleMode,
    error: native.error ? nativeErrorFrom(native.error) : previous.error,
  }
  if (
    !native.error &&
    next.isPlaying === previous.isPlaying &&
    next.index === previous.index &&
    next.positionSeconds === previous.positionSeconds &&
    next.durationSeconds === previous.durationSeconds &&
    next.loading === previous.loading &&
    next.repeatMode === previous.repeatMode &&
    next.shuffleMode === previous.shuffleMode
  ) {
    return previous
  }
  return next
}

// Paused on the saved track before the native side has answered
export function restoredState(
  previous: AudioEngineState,
  tracks: MusicTrack[],
  index: number,
  positionSeconds: number,
): AudioEngineState {
  return {
    ...previous,
    isPlaying: false,
    index,
    positionSeconds: Math.max(0, positionSeconds),
    durationSeconds: Math.max(0, tracks[index]?.durationSeconds ?? 0),
    loading: false,
    error: null,
  }
}

export function sleepTimerPayload(timer: SleepTimerState | null): { kind: string; endsAt: number } {
  if (!timer) return { kind: '', endsAt: 0 }
  if (timer.kind === 'track') return { kind: 'track', endsAt: 0 }
  return { kind: 'minutes', endsAt: timer.endsAt }
}

export class NativeAudioEngine implements AudioEngine {
  private readonly plugin = registerPlugin<MediaPlayerPlugin>('MediaPlayer')
  private state: AudioEngineState = {
    isPlaying: false,
    index: 0,
    positionSeconds: 0,
    durationSeconds: 0,
    loading: false,
    repeatMode: 'off',
    shuffleMode: 'off',
    error: null,
  }
  private tracks: MusicTrack[] = []
  private stateListeners = new Set<(state: AudioEngineState) => void>()
  private queueListeners = new Set<(tracks: MusicTrack[], index: number) => void>()
  private onSleepElapsed: (() => void) | undefined

  constructor() {
    void this.attach()
    if (typeof window !== 'undefined') {
      window.addEventListener('matinee:audioPreferencesChanged', () => {
        this.send('setQuality', this.plugin.setQuality({ quality: readAudioPreferences().streamQuality }))
      })
    }
  }

  setQueue(tracks: MusicTrack[], startIndex: number, startTimeSeconds?: number): void {
    const index = Math.min(Math.max(startIndex, 0), Math.max(tracks.length - 1, 0))
    this.state = { ...this.state, error: null }
    this.tracks = tracks
    this.emitQueue(index)
    this.send('setQuality', this.plugin.setQuality({ quality: readAudioPreferences().streamQuality }))
    this.send(
      'setQueue',
      this.plugin.setQueue({ tracks, startIndex: index, startTimeSeconds: startTimeSeconds ?? 0 }),
    )
  }

  // Queue the native side already holds wins, since it is either the car's or a newer one
  restoreQueue(tracks: MusicTrack[], startIndex: number, positionSeconds: number): void {
    if (this.tracks.length > 0 || tracks.length === 0) return
    const index = Math.min(Math.max(startIndex, 0), tracks.length - 1)
    this.tracks = tracks
    this.emitQueue(index)
    this.state = restoredState(this.state, tracks, index, positionSeconds)
    for (const listener of this.stateListeners) listener(this.state)
    this.send('setQuality', this.plugin.setQuality({ quality: readAudioPreferences().streamQuality }))
    this.send(
      'setQueue',
      this.plugin.setQueue({ tracks, startIndex: index, startTimeSeconds: Math.max(0, positionSeconds), paused: true }),
    )
  }

  play(): void {
    this.send('play', this.plugin.play())
  }

  pause(): void {
    this.send('pause', this.plugin.pause())
  }

  stop(): Promise<void> {
    this.tracks = []
    this.emitQueue(0)
    return this.plugin.stop().catch((err: unknown) => logNative(`mediaPlayer stop failed: ${err}`))
  }

  seek(seconds: number): void {
    this.state = { ...this.state, positionSeconds: Math.max(0, seconds) }
    for (const listener of this.stateListeners) listener(this.state)
    this.send('seek', this.plugin.seek({ positionSeconds: seconds }))
  }

  skipTo(index: number, restart = false): void {
    this.send('skipTo', this.plugin.skipTo({ index, restart }))
  }

  setRepeatMode(mode: RepeatMode): void {
    this.send('setRepeatMode', this.plugin.setRepeatMode({ mode }))
  }

  setShuffleMode(mode: ShuffleMode): void {
    this.send('setShuffleMode', this.plugin.setShuffleMode({ mode }))
  }

  setPlaybackRate(rate: number): void {
    this.send('setPlaybackRate', this.plugin.setPlaybackRate({ rate }))
  }

  setVolume(volume: number, muted: boolean): void {
    this.send('setVolume', this.plugin.setVolume({ volume, muted }))
  }

  setGain(factor: number): void {
    this.send('setGain', this.plugin.setGain({ factor }))
  }

  setFavorite(favorite: boolean | null): void {
    this.send('setFavorite', this.plugin.setFavorite({ favorite }))
  }

  setSleepTimer(timer: SleepTimerState | null, onElapsed?: () => void): void {
    this.onSleepElapsed = onElapsed
    this.send('setSleepTimer', this.plugin.setSleepTimer(sleepTimerPayload(timer)))
  }

  release(): void {
    this.stateListeners.clear()
    this.queueListeners.clear()
  }

  onState(listener: (state: AudioEngineState) => void): () => void {
    this.stateListeners.add(listener)
    listener(this.state)
    return () => this.stateListeners.delete(listener)
  }

  onQueue(listener: (tracks: MusicTrack[], index: number) => void): () => void {
    this.queueListeners.add(listener)
    if (this.tracks.length > 0) listener(this.tracks, this.state.index)
    return () => this.queueListeners.delete(listener)
  }

  private async attach(): Promise<void> {
    try {
      await Promise.all([
        this.plugin.addListener('state', (state) => this.applyState(state)),
        this.plugin.addListener('queue', (queue) => {
          this.tracks = queue.tracks ?? []
          this.emitQueue(Math.max(0, Math.floor(queue.index ?? 0)))
        }),
        this.plugin.addListener('sleepElapsed', () => this.onSleepElapsed?.()),
        this.plugin.addListener('favorite', () => {
          void refreshFavoriteTrackIds().catch(() => {})
        }),
      ])
      const current = await this.plugin.getState()
      this.tracks = current.queue?.tracks ?? []
      this.applyState(current.state ?? {})
      if (this.tracks.length > 0) this.emitQueue(Math.max(0, Math.floor(current.queue?.index ?? 0)))
    } catch (err) {
      logNative(`mediaPlayer native NOT AVAILABLE: ${err}`)
    }
  }

  private applyState(native: NativeStatePayload): void {
    const track = this.tracks[Math.floor(native.index ?? this.state.index)]
    const merged = mergeEngineState(this.state, native, this.tracks.length, track?.durationSeconds ?? 0)
    if (merged === this.state) return
    this.state = merged
    for (const listener of this.stateListeners) listener(this.state)
  }

  private emitQueue(index: number): void {
    this.state = { ...this.state, index }
    for (const listener of this.queueListeners) listener(this.tracks, index)
  }

  private send(label: string, call: Promise<void>): void {
    call.catch((err: unknown) => logNative(`mediaPlayer ${label} failed: ${err}`))
  }
}
