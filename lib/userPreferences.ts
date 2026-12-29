// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Account-wide playback preferences from /me/preferences. Writes send only changed fields, which the server merges

import { api } from '@/lib/api'

export const DEFAULT_AUTOPLAY_COUNTDOWN_SECONDS = 10

// The named choices the server accepts, each list starting with its default
export const SUBTITLE_SIZES = ['medium', 'small', 'large', 'extra_large'] as const
export const SUBTITLE_COLORS = ['white', 'yellow', 'cyan', 'green'] as const
export const SUBTITLE_BACKGROUNDS = ['translucent', 'outline', 'solid'] as const

export interface SubtitleAppearance {
  subtitle_size: (typeof SUBTITLE_SIZES)[number]
  subtitle_color: (typeof SUBTITLE_COLORS)[number]
  subtitle_background: (typeof SUBTITLE_BACKGROUNDS)[number]
}

export const DEFAULT_SUBTITLE_APPEARANCE: SubtitleAppearance = {
  subtitle_size: SUBTITLE_SIZES[0],
  subtitle_color: SUBTITLE_COLORS[0],
  subtitle_background: SUBTITLE_BACKGROUNDS[0],
}

export interface UserPreferences extends SubtitleAppearance {
  autoplay_next: boolean
  autoplay_countdown_seconds: number
  auto_skip_intro: boolean
}

function choice<T extends string>(value: unknown, choices: readonly T[]): T {
  return choices.includes(value as T) ? (value as T) : choices[0]
}

// The server answers reads and writes with the complete stored set
export function readPreferences(data: any): UserPreferences {
  return {
    autoplay_next: data?.autoplay_next !== false,
    autoplay_countdown_seconds: Number(data?.autoplay_countdown_seconds) || DEFAULT_AUTOPLAY_COUNTDOWN_SECONDS,
    auto_skip_intro: Boolean(data?.auto_skip_intro),
    subtitle_size: choice(data?.subtitle_size, SUBTITLE_SIZES),
    subtitle_color: choice(data?.subtitle_color, SUBTITLE_COLORS),
    subtitle_background: choice(data?.subtitle_background, SUBTITLE_BACKGROUNDS),
  }
}

export async function getUserPreferences(): Promise<UserPreferences> {
  const { data } = await api.get('/me/preferences')
  return readPreferences(data)
}

export async function updateUserPreferences(patch: Partial<UserPreferences>): Promise<UserPreferences> {
  const { data } = await api.put('/me/preferences', patch)
  return readPreferences(data)
}
