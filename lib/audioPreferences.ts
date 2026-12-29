// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Device-scoped audio playback preferences, persisted in localStorage
'use client'

import { useEffect, useState } from 'react'

export type AudioQuality = 'original' | 'high' | 'medium' | 'low'
export interface AudioPreferences {
  volumeLeveling: boolean
  streamQuality: AudioQuality
  downloadQuality: AudioQuality
}

const STORAGE_KEY = 'matinee.playback.audio'
const CHANGE_EVENT = 'matinee:audioPreferencesChanged'
const DEFAULT_PREFERENCES: AudioPreferences = {
  volumeLeveling: true,
  streamQuality: 'original',
  downloadQuality: 'original',
}

// Original means untouched bytes
export const AUDIO_QUALITY_KBPS: Record<AudioQuality, number> = {
  original: 0,
  high: 320,
  medium: 192,
  low: 128,
}

function isQuality(v: unknown): v is AudioQuality {
  return v === 'original' || v === 'high' || v === 'medium' || v === 'low'
}

export function readAudioPreferences(): AudioPreferences {
  if (typeof window === 'undefined') return DEFAULT_PREFERENCES
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return DEFAULT_PREFERENCES
    const parsed = JSON.parse(raw) as Partial<AudioPreferences>
    return {
      volumeLeveling: parsed.volumeLeveling !== false,
      streamQuality: isQuality(parsed.streamQuality) ? parsed.streamQuality : 'original',
      downloadQuality: isQuality(parsed.downloadQuality) ? parsed.downloadQuality : 'original',
    }
  } catch {
    return DEFAULT_PREFERENCES
  }
}

function writeAudioPreferences(next: AudioPreferences): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
  }
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT))
}

export function useAudioPreferences(): [AudioPreferences, (next: AudioPreferences) => void] {
  const [prefs, setPrefs] = useState<AudioPreferences>(() => readAudioPreferences())
  useEffect(() => {
    const onChange = () => setPrefs(readAudioPreferences())
    window.addEventListener(CHANGE_EVENT, onChange)
    return () => window.removeEventListener(CHANGE_EVENT, onChange)
  }, [])
  return [prefs, writeAudioPreferences]
}
