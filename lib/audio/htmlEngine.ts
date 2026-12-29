// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// The audio engine every browser gets

import { resolveAssetUrl } from '@/lib/api'
import { getClientCapabilities } from '@/lib/codecSupport'
import { readAudioPreferences } from '@/lib/audioPreferences'
import { createProgressReporter, expiredReason, watchedFlag, type ExpiredReason, type ProgressReporter } from '@/lib/playbackProgress'
import { clampVolume } from '@/lib/playbackVolume'
import { StreamSessionCache, streamLimitFromError, releaseStreamSession, retireStreamSession, type StreamSession } from '@/lib/streamSession'
import {
  setMediaMetadata,
  setMediaPlaybackState,
  setMediaPositionState,
} from '@/lib/native/mediaSession'
import { prefetchIndex, sleepTimerElapsed } from '@/lib/audio/queuePolicy'
import { nextQueueIndex, type RepeatMode } from '@/lib/queueAdvance'
import { recoveryStep } from '@/lib/audio/streamRecovery'
import { VolumeFader } from '@/lib/audio/volumeFade'
import type {
  AudioEngine,
  AudioEngineError,
  AudioEngineState,
  MusicTrack,
  ShuffleMode,
  SleepTimerState,
} from '@/lib/audio/engine'

// Ten seconds would match the server's write interval exactly, so one dropped write would age the row out of the live window
function progressIntervalMs(mediaType?: string): number {
  return mediaType === 'audiobook' ? 2000 : 8000
}

const idleState: AudioEngineState = {
  isPlaying: false,
  index: 0,
  positionSeconds: 0,
  durationSeconds: 0,
  loading: false,
  repeatMode: 'off',
  shuffleMode: 'off',
  error: null,
}

export class HtmlAudioEngine implements AudioEngine {
  private audio: HTMLAudioElement | null = null
  private tracks: MusicTrack[] = []
  private index = 0
  private state: AudioEngineState = idleState
  private stateListeners = new Set<(state: AudioEngineState) => void>()
  private queueListeners = new Set<(tracks: MusicTrack[], index: number) => void>()
  private finishedListeners = new Set<(mediaFileId: string) => void>()
  private playIntent = false
  private loading = false
  private stopping = false
  private expired = false
  private blocked = false
  private attachedFileId: string | undefined
  private attemptId: string | undefined
  private currentFileId: string | undefined
  private pendingStart: number | undefined
  private repeatMode: RepeatMode = 'off'
  private volume = 1
  private muted = false
  private gain = 1
  private rate = 1
  private sleepTimer: SleepTimerState | null = null
  private onSleepElapsed: (() => void) | undefined
  private lastRecover = 0
  private recoverAttempts = 0
  private recoverTimer: ReturnType<typeof setTimeout> | null = null
  private readonly fader = new VolumeFader()
  private loadToken = 0
  private prefetchTimer: ReturnType<typeof setTimeout> | null = null
  private positionTimer: ReturnType<typeof setInterval> | null = null
  private documentListening = false
  private readonly progress: ProgressReporter
  private readonly sessionCache: StreamSessionCache
  private stoppingReport: Promise<void> = Promise.resolve()

  constructor() {
    this.progress = createProgressReporter((fileId, reason) => this.handleExpired(fileId, reason))
    this.sessionCache = new StreamSessionCache({
      request: () => ({ quality: readAudioPreferences().streamQuality, ...getClientCapabilities() }),
      onError: (err, quiet, fileId) => {
        if (quiet) return
        const response = (err as { response?: { status?: number; data?: { status?: string; reason?: string } } })?.response
        if (response?.status === 409 && response.data?.status === 'expired') {
          this.handleExpired(fileId, expiredReason(response.data.reason ?? 'ended'))
          return
        }
        const limit = streamLimitFromError(err)
        if (limit !== null) this.fail({ kind: 'limit', limit })
        else console.error('Failed to load audio stream', err)
      },
    })
  }

  setQueue(tracks: MusicTrack[], startIndex: number, startTimeSeconds?: number): void {
    const index = Math.min(Math.max(startIndex, 0), Math.max(tracks.length - 1, 0))
    const outgoing = this.tracks[this.index]
    const incoming = tracks[index]
    if (outgoing && incoming && outgoing.mediaFileId !== incoming.mediaFileId) {
      void this.retireCurrent()
      this.progress.stopPausedKeepAlive()
    }
    const sameFile = incoming != null && incoming.mediaFileId === this.currentFileId
    // Shuffle keeps the position, while an explicit start, including zero, seeks the current element
    if (!sameFile) this.pendingStart = startTimeSeconds != null && startTimeSeconds > 0 ? startTimeSeconds : undefined
    this.tracks = tracks
    this.index = index
    this.emit({ index })
    this.emitQueue()
    if (sameFile && startTimeSeconds !== undefined) this.seek(startTimeSeconds)
    this.syncCurrent()
  }

  restoreQueue(tracks: MusicTrack[], startIndex: number, positionSeconds: number): void {
    if (this.tracks.length > 0 || tracks.length === 0) return
    const index = Math.min(Math.max(startIndex, 0), tracks.length - 1)
    this.tracks = tracks
    this.index = index
    this.pendingStart = positionSeconds > 0 ? positionSeconds : undefined
    this.playIntent = false
    this.emit({
      index,
      isPlaying: false,
      positionSeconds: Math.max(0, positionSeconds),
      durationSeconds: tracks[index].durationSeconds ?? 0,
      error: null,
    })
    this.emitQueue()
    this.pushMetadata()
    this.pushPlaybackState()
  }

  play(): void {
    this.playIntent = true
    if (this.sleepElapsedNow()) this.endSleepTimer(false)
    if (this.currentFileId === undefined && this.tracks.length > 0) {
      this.syncCurrent()
    } else {
      const audio = this.element()
      if (audio) {
        audio.autoplay = true
        if (this.tracks.length > 0 && (this.expired || audio.error || !audio.currentSrc)) {
          if (this.expired) {
            this.recoverAttempts = 0
            this.lastRecover = 0
          }
          this.expired = false
          this.recoverStream()
        }
      }
    }
    this.setPlaying(true)
  }

  pause(): void {
    this.playIntent = false
    this.blocked = false
    if (this.audio) this.audio.autoplay = false
    void this.savePlaybackState(true)
    this.setPlaying(false)
  }

  async stop(): Promise<void> {
    this.playIntent = false
    this.stopping = true
    this.expired = false
    this.progress.stopPausedKeepAlive()
    const reported = this.retireCurrent()
    this.sessionCache.releaseAllExcept()
    this.setPlaying(false)
    this.loadToken += 1
    this.clearTimers()
    this.tracks = []
    this.index = 0
    this.currentFileId = undefined
    this.attachedFileId = undefined
    this.pendingStart = undefined
    this.sleepTimer = null
    this.emit({ index: 0, positionSeconds: 0, durationSeconds: 0 })
    this.emitQueue()
    const audio = this.audio
    if (audio) {
      audio.pause()
      audio.autoplay = false
      audio.removeAttribute('src')
      audio.load()
    }
    this.restartPositionTimer()
    void setMediaPlaybackState('none')
    void setMediaMetadata({})
    void setMediaPositionState({})
    await reported
  }

  seek(seconds: number): void {
    const audio = this.audio
    if (!Number.isFinite(seconds)) return
    this.pendingStart = Math.max(0, seconds)
    if (!audio || this.loading || !this.attachedFileId || this.attachedFileId !== this.currentFileId) {
      this.emit({ positionSeconds: this.pendingStart })
      return
    }
    this.applyPendingStart()
    if (this.pendingStart !== undefined) return
    this.pushPosition()
    void this.savePlaybackState(true)
  }

  skipTo(index: number, restart = false): void {
    if (index < 0 || index >= this.tracks.length) return
    if (index === this.index) {
      if (restart) this.restartTrack()
      else this.play()
      return
    }
    void this.retireCurrent()
    this.progress.stopPausedKeepAlive()
    this.moveTo(index)
  }

  setRepeatMode(mode: RepeatMode): void {
    this.repeatMode = mode
    this.emit({ repeatMode: mode })
  }

  setShuffleMode(mode: ShuffleMode): void {
    this.emit({ shuffleMode: mode })
  }

  setPlaybackRate(rate: number): void {
    this.rate = rate
    const audio = this.audio
    if (!audio) return
    audio.playbackRate = rate
    this.pushPosition()
  }

  setVolume(volume: number, muted: boolean): void {
    this.volume = volume
    this.muted = muted
    const audio = this.element()
    if (!audio) return
    audio.muted = muted
    if (!this.fader.active) audio.volume = this.targetVolume()
  }

  setGain(factor: number): void {
    this.gain = factor
    const audio = this.audio
    if (audio && !this.fader.active) audio.volume = this.targetVolume()
  }

  setFavorite(): void {}

  setSleepTimer(timer: SleepTimerState | null, onElapsed?: () => void): void {
    this.sleepTimer = timer
    this.onSleepElapsed = onElapsed
  }

  // Leaves the engine as it was constructed, so a provider that mounts again can reuse it
  release(): void {
    this.loadToken += 1
    this.clearTimers()
    this.fader.cancel()
    this.progress.stopPausedKeepAlive()
    const audio = this.audio
    if (audio) {
      this.detachElement(audio)
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
      audio.remove()
    }
    this.audio = null
    this.detachDocument()
    this.tracks = []
    this.index = 0
    this.currentFileId = undefined
    this.attachedFileId = undefined
    this.pendingStart = undefined
    this.playIntent = false
    this.loading = false
    this.stopping = false
    this.expired = false
    this.sleepTimer = null
    this.onSleepElapsed = undefined
    this.lastRecover = 0
    this.recoverAttempts = 0
    this.state = { ...idleState, repeatMode: this.repeatMode, shuffleMode: this.state.shuffleMode }
    this.stateListeners.clear()
    this.queueListeners.clear()
    this.finishedListeners.clear()
    this.sessionCache.releaseAllExcept()
  }

  onState(listener: (state: AudioEngineState) => void): () => void {
    this.stateListeners.add(listener)
    return () => this.stateListeners.delete(listener)
  }

  onQueue(listener: (tracks: MusicTrack[], index: number) => void): () => void {
    this.queueListeners.add(listener)
    return () => this.queueListeners.delete(listener)
  }

  onTrackFinished(listener: (mediaFileId: string) => void): () => void {
    this.finishedListeners.add(listener)
    return () => this.finishedListeners.delete(listener)
  }

  private element(): HTMLAudioElement | null {
    if (this.audio) return this.audio
    const audio = this.createElement()
    if (!audio) return null
    this.audio = audio
    this.attachElement(audio)
    this.attachDocument()
    return audio
  }

  private createElement(): HTMLAudioElement | null {
    if (typeof document === 'undefined') return null
    const audio = document.createElement('audio')
    audio.preload = 'auto'
    audio.className = 'hidden'
    audio.volume = this.targetVolume()
    audio.muted = this.muted
    document.body.appendChild(audio)
    return audio
  }

  private targetVolume(): number {
    return clampVolume(this.volume * this.gain)
  }

  private emit(patch: Partial<AudioEngineState>): void {
    this.state = { ...this.state, ...patch }
    for (const listener of this.stateListeners) listener(this.state)
  }

  private fail(error: AudioEngineError): void {
    this.emit({ error })
  }

  private emitQueue(): void {
    for (const listener of this.queueListeners) listener(this.tracks, this.index)
  }

  private clearTimers(): void {
    if (this.prefetchTimer) clearTimeout(this.prefetchTimer)
    if (this.recoverTimer) clearTimeout(this.recoverTimer)
    if (this.positionTimer) clearInterval(this.positionTimer)
    this.prefetchTimer = null
    this.recoverTimer = null
    this.positionTimer = null
  }

  private moveTo(index: number): void {
    this.index = index
    this.pendingStart = undefined
    this.emit({ index })
    this.emitQueue()
    this.syncCurrent()
    this.setPlaying(true)
  }

  private setPlaying(next: boolean): void {
    const changed = this.state.isPlaying !== next
    if (next) {
      this.playIntent = true
      this.resumeElement()
    } else if (this.audio && !this.audio.paused) {
      this.audio.pause()
    }
    this.emit({ isPlaying: next })
    if (!changed) return
    this.pushPlaybackState()
    this.restartPositionTimer()
    if (this.tracks[this.index] && this.state.durationSeconds) this.pushPosition()
  }

  private resumeElement(): void {
    const audio = this.audio
    if (!audio || this.loading) return
    if (audio.paused) audio.play().catch((err: unknown) => this.handlePlayRejection(err))
  }

  private syncCurrent(): void {
    const fileId = this.tracks[this.index]?.mediaFileId
    if (fileId === this.currentFileId) return
    this.currentFileId = fileId
    this.pushMetadata()
    this.pushPlaybackState()
    this.restartPositionTimer()
    this.load(fileId)
  }

  private load(fileId: string | undefined): void {
    const token = ++this.loadToken
    if (this.prefetchTimer) {
      clearTimeout(this.prefetchTimer)
      this.prefetchTimer = null
    }
    if (this.recoverTimer) {
      clearTimeout(this.recoverTimer)
      this.recoverTimer = null
    }
    const audio = this.element()
    if (!fileId) {
      if (audio) {
        audio.removeAttribute('src')
        audio.load()
      }
      this.attachedFileId = undefined
      return
    }
    this.expired = false
    this.recoverAttempts = 0
    this.lastRecover = 0
    this.loading = true
    this.emit({
      loading: true,
      error: null,
      positionSeconds: this.pendingStart ?? 0,
      durationSeconds: this.tracks[this.index]?.durationSeconds ?? 0,
    })
    const begin = async () => {
      if (audio && !audio.paused && audio.currentSrc) {
        await this.fader.ramp(audio, 0, 60)
      }
      if (token !== this.loadToken) return
      this.attachedFileId = undefined
      this.attemptId = undefined
      this.progress.stopPausedKeepAlive()
      this.progress.reset()
      if (audio) {
        audio.removeAttribute('src')
        audio.load()
      }
      await this.stoppingReport
      if (token !== this.loadToken) return
      const session = await this.sessionCache.ensure(fileId)
      if (token !== this.loadToken) return
      this.loading = false
      this.emit({ loading: false })
      if (!session) {
        this.fail({ kind: 'stream' })
        this.recoverStream()
        return
      }
      this.bindStream(fileId, session)
      this.prefetchTimer = setTimeout(() => {
        if (token !== this.loadToken || !this.playIntent) return
        const at = prefetchIndex(this.repeatMode, this.index, this.tracks.length)
        const next = at === null ? undefined : this.tracks[at]
        this.sessionCache.releaseAllExcept(new Set([fileId, next?.mediaFileId]))
        if (!next || next.mediaFileId === fileId) return
        void this.sessionCache.ensure(next.mediaFileId, true)
      }, 4000)
    }
    void begin()
  }

  private bindStream(fileId: string, session: StreamSession): void {
    const audio = this.audio
    if (!audio) return
    this.attachedFileId = fileId
    this.attemptId = session.attemptId
    audio.src = session.url
    audio.load()
    audio.autoplay = this.playIntent
    audio.playbackRate = this.rate
    this.applyPendingStart()
    audio.volume = this.targetVolume()
    if (!this.playIntent) return
    audio.play().catch((err: unknown) => this.handlePlayRejection(err))
  }

  // Seeking an element that has no metadata yet throws, so a saved position waits for it
  private applyPendingStart(): void {
    const audio = this.audio
    const resumeAt = this.pendingStart
    if (!audio || resumeAt === undefined) return
    if (!Number.isFinite(audio.duration) || audio.duration <= 0) return
    try {
      audio.currentTime = Math.min(resumeAt, audio.duration)
      this.pendingStart = undefined
      this.emit({ positionSeconds: audio.currentTime })
    } catch {

    }
  }

  private recoverStream(): void {
    const track = this.tracks[this.index]
    const audio = this.audio
    if (!track || !audio || this.loading) return
    const step = recoveryStep(this.recoverAttempts, this.lastRecover, Date.now())
    if (step.kind === 'wait') {
      if (this.recoverTimer) return
      this.recoverTimer = setTimeout(() => {
        this.recoverTimer = null
        const current = this.audio
        const stillBroken = current && (current.error || current.paused)
        if (this.playIntent && stillBroken && this.tracks[this.index]?.mediaFileId === track.mediaFileId) {
          this.recoverStream()
        }
      }, step.ms)
      return
    }
    this.lastRecover = Date.now()
    if (step.kind === 'give-up') {
      this.recoverAttempts = 0
      // Play intent survives, so a return to the tab or the network re-arms the ladder
      audio.autoplay = false
      this.setPlaying(false)
      this.fail({ kind: 'stream' })
      return
    }
    this.recoverAttempts += 1
    this.sessionCache.release(track.mediaFileId)
    const resumeAt = audio.currentTime > 1 ? audio.currentTime : this.state.positionSeconds
    this.pendingStart = resumeAt > 1 ? resumeAt : undefined
    this.loading = true
    this.emit({ loading: true })
    const token = this.loadToken
    void this.sessionCache.ensure(track.mediaFileId, false, this.attemptId).then((session) => {
      if (token !== this.loadToken) return
      if (session) this.bindStream(track.mediaFileId, session)
      this.loading = false
      this.emit({ loading: false })
      if (session) return
      if (this.expired) return
      if (this.state.error?.kind === 'limit') {
        this.playIntent = false
        this.setPlaying(false)
        return
      }
      this.recoverStream()
    })
  }

  private handleExpired(fileId: string, reason: ExpiredReason): void {
    if (fileId !== this.attachedFileId) return
    this.progress.stopPausedKeepAlive()
    this.progress.retire(fileId)
    this.sessionCache.release(fileId)
    this.expired = true
    this.attemptId = undefined
    this.playIntent = false
    if (this.audio) this.audio.autoplay = false
    this.setPlaying(false)
    this.fail({ kind: 'expired', reason })
  }

  private handlePlayRejection(err: unknown): void {
    const name = (err as DOMException | null)?.name
    if (name === 'NotAllowedError') {
      this.playIntent = false
      this.blocked = true
      this.setPlaying(false)
      this.fail({ kind: 'blocked' })
    } else if (name === 'NotSupportedError' && this.playIntent && !this.loading) {
      this.recoverStream()
    }
  }

  private restartTrack(): void {
    const audio = this.audio
    if (!audio) return
    if (audio.paused) {
      const finished = audio.ended
      audio.currentTime = 0
      if (finished) {
        this.playIntent = true
        audio.autoplay = true
        void audio
          .play()
          .then(() => this.setPlaying(true))
          .catch((err: unknown) => this.handlePlayRejection(err))
      }
      return
    }
    const fader = this.fader
    void fader.ramp(audio, 0, 40).then(() => {
      audio.currentTime = 0
      void fader.ramp(audio, this.targetVolume(), 80)
    })
  }

  private retireCurrent(watched?: boolean): Promise<void> {
    const fileId = this.tracks[this.index]?.mediaFileId
    const attached = fileId === this.attachedFileId
    const position = this.pendingStart ?? this.state.positionSeconds
    const pending = fileId ? this.sessionCache.take(fileId) : undefined
    const reported = attached
      ? this.savePlaybackState(true, watched, true)
      : pending?.then((session) => retireStreamSession(fileId!, session, position)) ?? Promise.resolve()
    this.stoppingReport = Promise.all([this.stoppingReport, reported]).then(() => {})
    return reported.then(() => {
      if (attached) void pending?.then((session) => releaseStreamSession(session?.sessionId))
    })
  }

  private savePlaybackState(force = false, watchedOverride?: boolean, stopped = false): Promise<void> {
    const audio = this.audio
    const track = this.tracks[this.index]
    if (!audio || !track) return Promise.resolve()
    if (track.mediaFileId !== this.attachedFileId) return Promise.resolve()
    // Outgoing sessions need a stop even if the element never loaded its metadata
    if (this.pendingStart !== undefined && !stopped) return Promise.resolve()
    const t = this.pendingStart ?? audio.currentTime
    const dur = this.state.durationSeconds || audio.duration || track.durationSeconds || 0
    if (!stopped && (t <= 0 || !dur || dur <= 0)) return Promise.resolve()
    return this.progress.save(
      {
        mediaFileId: track.mediaFileId,
        currentTime: t,
        watched: watchedFlag(watchedOverride),
        paused: stopped || audio.paused,
        stopped,
        attemptId: this.attemptId,
      },
      { force, minIntervalMs: progressIntervalMs(track.mediaType) },
    )
  }

  private sleepElapsedNow(): boolean {
    return sleepTimerElapsed(this.sleepTimer, { now: Date.now(), ended: false })
  }

  private endSleepTimer(pause: boolean): void {
    this.sleepTimer = null
    if (pause) {
      if (this.audio) this.audio.autoplay = false
      void this.savePlaybackState(true)
      this.playIntent = false
      this.setPlaying(false)
    }
    this.onSleepElapsed?.()
  }

  private pushMetadata(): void {
    const track = this.tracks[this.index]
    if (!track) return
    void setMediaMetadata({
      title: track.trackTitle,
      artist: track.artist || track.albumTitle,
      album: track.albumTitle,
      artworkUrl: resolveAssetUrl(track.posterUrl, undefined, undefined, 480),
      mediaId:
        track.mediaType === 'audiobook'
          ? `audiobook/${track.albumId}`
          : `album/${track.albumId}/${track.mediaFileId}`,
    })
  }

  private pushPlaybackState(): void {
    if (!this.tracks[this.index]) {
      void setMediaPlaybackState('none')
      return
    }
    void setMediaPlaybackState(this.state.isPlaying ? 'playing' : 'paused')
  }

  private pushPosition(): void {
    const audio = this.audio
    void setMediaPositionState({
      duration: this.state.durationSeconds || audio?.duration || 0,
      position: audio?.currentTime ?? 0,
      playbackRate: this.rate,
    })
  }

  private restartPositionTimer(): void {
    if (this.positionTimer) {
      clearInterval(this.positionTimer)
      this.positionTimer = null
    }
    if (!this.tracks[this.index] || !this.state.isPlaying) return
    this.positionTimer = setInterval(() => {
      if (this.audio?.duration) this.pushPosition()
    }, 15000)
  }

  private attachElement(audio: HTMLAudioElement): void {
    audio.addEventListener('timeupdate', this.onTimeUpdate)
    audio.addEventListener('durationchange', this.onDurationChange)
    audio.addEventListener('loadedmetadata', this.onLoadedMetadata)
    audio.addEventListener('ended', this.onEnded)
    audio.addEventListener('play', this.onPlay)
    audio.addEventListener('pause', this.onPause)
    audio.addEventListener('error', this.onError)
  }

  private detachElement(audio: HTMLAudioElement): void {
    audio.removeEventListener('timeupdate', this.onTimeUpdate)
    audio.removeEventListener('durationchange', this.onDurationChange)
    audio.removeEventListener('loadedmetadata', this.onLoadedMetadata)
    audio.removeEventListener('ended', this.onEnded)
    audio.removeEventListener('play', this.onPlay)
    audio.removeEventListener('pause', this.onPause)
    audio.removeEventListener('error', this.onError)
  }

  private attachDocument(): void {
    if (this.documentListening || typeof document === 'undefined') return
    this.documentListening = true
    document.addEventListener('visibilitychange', this.onVisibilityChange)
    window.addEventListener('online', this.onOnline)
    window.addEventListener('matinee:token-refreshed', this.onTokenRefreshed)
  }

  private detachDocument(): void {
    if (!this.documentListening) return
    this.documentListening = false
    document.removeEventListener('visibilitychange', this.onVisibilityChange)
    window.removeEventListener('online', this.onOnline)
    window.removeEventListener('matinee:token-refreshed', this.onTokenRefreshed)
  }

  private readonly onTimeUpdate = (): void => {
    const audio = this.audio
    if (!audio) return
    if (this.loading) return
    this.recoverAttempts = 0
    this.emit({ positionSeconds: audio.currentTime })
    void this.savePlaybackState(false)
    if (this.sleepElapsedNow()) this.endSleepTimer(true)
  }

  private readonly onLoadedMetadata = (): void => {
    this.applyPendingStart()
  }

  private readonly onDurationChange = (): void => {
    const audio = this.audio
    if (!audio || this.attachedFileId !== this.currentFileId) return
    const duration = Number.isFinite(audio.duration) && audio.duration > 0
      ? audio.duration
      : this.tracks[this.index]?.durationSeconds ?? 0
    this.emit({ durationSeconds: duration })
    if (this.state.durationSeconds && this.tracks[this.index]) this.pushPosition()
  }

  private readonly onEnded = (): void => {
    const audio = this.audio
    if (!audio) return
    if (this.loading) return
    const finishedId = this.attachedFileId ?? this.tracks[this.index]?.mediaFileId
    if (finishedId === undefined) return
    for (const listener of this.finishedListeners) {
      try {
        listener(finishedId)
      } catch (err) {
        console.error('Track finished listener threw', err)
      }
    }
    if (sleepTimerElapsed(this.sleepTimer, { now: Date.now(), ended: true })) {
      void this.retireCurrent(true)
      this.currentFileId = undefined
      this.sleepTimer = null
      audio.autoplay = false
      this.playIntent = false
      this.setPlaying(false)
      this.onSleepElapsed?.()
      return
    }
    const next = nextQueueIndex(this.repeatMode, this.index, this.tracks.length)
    if (next === null) {
      audio.autoplay = false
      this.playIntent = false
      void this.retireCurrent(true)
      this.currentFileId = undefined
      this.setPlaying(false)
      return
    }

    if (next === this.index) {
      void this.savePlaybackState(true, true)
      audio.currentTime = 0
      audio.play().catch(() => this.setPlaying(false))
      return
    }
    void this.retireCurrent(true)
    this.moveTo(next)
  }

  private readonly onPlay = (): void => {
    this.stopping = false
    this.blocked = false
    this.progress.stopPausedKeepAlive()
    this.progress.reset()
    void this.savePlaybackState(true)
    this.setPlaying(true)
  }

  private readonly onPause = (): void => {
    const audio = this.audio
    if (!audio) return
    if (audio.ended || this.stopping || this.loading) return
    void this.savePlaybackState(true)
    const fileId = this.attachedFileId
    if (fileId) {
      this.progress.startPausedKeepAlive(fileId, () => {
        if (this.attachedFileId === fileId) void this.savePlaybackState(true)
      })
    }
    this.setPlaying(false)
  }

  private readonly onError = (): void => {
    if (this.playIntent && !this.loading) this.recoverStream()
  }

  // Calls or alarms pause the audio behind our back, so coming back resumes it unless the sleep deadline passed meanwhile
  private readonly onVisibilityChange = (): void => {
    if (document.visibilityState !== 'visible') return
    const audio = this.audio
    if (!audio) return
    if (this.sleepElapsedNow()) {
      this.endSleepTimer(this.playIntent)
      return
    }
    if (this.playIntent && !this.loading && (audio.error || this.expired)) {
      this.expired = false
      this.recoverStream()
      return
    }
    if (this.blocked && audio.paused && !this.loading && audio.currentSrc) {
      this.blocked = false
      this.playIntent = true
      audio
        .play()
        .then(() => this.setPlaying(true))
        .catch((err: unknown) => this.handlePlayRejection(err))
      return
    }
    if (this.playIntent && audio.paused && !this.loading) {
      audio
        .play()
        .then(() => this.setPlaying(true))
        .catch(() => {})
    }
  }

  private readonly onOnline = (): void => {
    const audio = this.audio
    if (!audio) return
    if (this.playIntent && !this.loading && (audio.error || this.expired)) {
      this.expired = false
      this.recoverStream()
    }
  }

  private readonly onTokenRefreshed = (): void => {
    this.pushMetadata()
  }
}
