// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Persists the player volume and mute state in localStorage and applies it to media elements

export interface PlaybackVolumeState {
  volume: number
  muted: boolean
}

const STORAGE_KEY = 'matinee.playback.volume'
const DEFAULT_PLAYBACK_VOLUME: PlaybackVolumeState = {
  volume: 1,
  muted: false,
}

export function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_PLAYBACK_VOLUME.volume
  return Math.min(1, Math.max(0, value))
}

export function readPlaybackVolume(): PlaybackVolumeState {
  if (typeof window === 'undefined') return DEFAULT_PLAYBACK_VOLUME
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return DEFAULT_PLAYBACK_VOLUME
    const parsed = JSON.parse(raw) as Partial<PlaybackVolumeState>
    return {
      volume: clampVolume(typeof parsed.volume === 'number' ? parsed.volume : DEFAULT_PLAYBACK_VOLUME.volume),
      muted: Boolean(parsed.muted),
    }
  } catch {
    return DEFAULT_PLAYBACK_VOLUME
  }
}

export function writePlaybackVolume(state: PlaybackVolumeState) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        volume: clampVolume(state.volume),
        muted: state.muted,
      }),
    )
  } catch {
  }
}

export function applyPlaybackVolume(
  media: HTMLMediaElement,
  state: PlaybackVolumeState = readPlaybackVolume(),
): PlaybackVolumeState {
  const next = {
    volume: clampVolume(state.volume),
    muted: state.muted,
  }
  media.volume = next.volume
  media.muted = next.muted
  return next
}

// Raising the volume above zero always lifts the mute, or the slider would travel on a silent player
export function updatePlaybackVolume(
  media: HTMLMediaElement,
  change: Partial<PlaybackVolumeState>,
): PlaybackVolumeState {
  const volume = clampVolume(change.volume ?? media.volume)
  const muted = change.muted ?? (volume > 0 ? false : media.muted)
  media.volume = volume
  media.muted = muted
  writePlaybackVolume({ volume, muted })
  return { volume, muted }
}
