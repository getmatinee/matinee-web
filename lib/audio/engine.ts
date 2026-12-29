// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Seam between the music player provider and the player that makes sound, so a native engine can take the place of the html one
import type { ExpiredReason } from '@/lib/playbackProgress'
import type { RepeatMode } from '@/lib/queueAdvance'

export type ShuffleMode = 'off' | 'album' | 'all'
export interface MusicTrack {
  mediaFileId: string
  trackTitle: string
  artist?: string
  trackNumber?: number
  discNumber?: number
  albumId: string
  albumTitle: string
  albumArtist?: string
  albumYear?: number
  posterUrl?: string
  libraryId?: string
  durationSeconds?: number
  mediaType?: string
  replaygainTrackGain?: number
  replaygainAlbumGain?: number
}

export type SleepTimerSetting = number | 'track' | null
export type SleepTimerState = { kind: 'minutes'; endsAt: number } | { kind: 'track' }
export type AudioEngineError =
  | { kind: 'limit'; limit: string }
  | { kind: 'stream' }
  | { kind: 'expired'; reason: ExpiredReason }
  | { kind: 'blocked' }

export interface AudioEngineState {
  isPlaying: boolean
  index: number
  positionSeconds: number
  durationSeconds: number
  loading: boolean
  repeatMode: RepeatMode
  shuffleMode: ShuffleMode
  error: AudioEngineError | null
}

export interface AudioEngine {
  setQueue(tracks: MusicTrack[], startIndex: number, startTimeSeconds?: number): void
  restoreQueue?(tracks: MusicTrack[], startIndex: number, positionSeconds: number): void
  play(): void
  pause(): void
  stop(): Promise<void>
  seek(seconds: number): void
  skipTo(index: number, restart?: boolean): void
  setRepeatMode(mode: RepeatMode): void
  setShuffleMode(mode: ShuffleMode): void
  setPlaybackRate(rate: number): void
  setVolume(volume: number, muted: boolean): void
  setGain(factor: number): void
  setFavorite(favorite: boolean | null): void
  setSleepTimer(timer: SleepTimerState | null, onElapsed?: () => void): void
  release(): void
  onState(listener: (state: AudioEngineState) => void): () => void
  onQueue(listener: (tracks: MusicTrack[], index: number) => void): () => void
  onTrackFinished?(listener: (mediaFileId: string) => void): () => void
}
