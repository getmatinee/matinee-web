// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// One subtitle choice across manifests, direct play and file transitions
import { sameLanguage } from '@/lib/languageNames'
import type { PlayerTrack, TrackDefaults } from '@/lib/mediaFileTracks'

export interface SubtitleChoice {
  value: string
  language: string
  forced: boolean
}

export interface SubtitleOption extends SubtitleChoice {
  label: string
  textIndex?: number
}

// Url is a server path for a session sidecar and an absolute URL for a downloaded file
export interface DirectSubtitle {
  index: number
  language: string
  title: string
  forced: boolean
  url: string
}

export const subtitlesOff: SubtitleChoice = { value: '-1', language: '', forced: false }

export function burnIndex(choice: SubtitleChoice): number | null {
  if (!/^burn:\d+$/.test(choice.value)) return null
  return Number(choice.value.slice(5))
}

export function defaultSubtitleChoice(tracks: PlayerTrack[], defaults: TrackDefaults): SubtitleChoice {
  const language = defaults.subtitleLanguage
  if (!language) return subtitlesOff
  const available = tracks.filter((track) => track.playable !== false)
  const matching = available.filter((track) => sameLanguage(track.language, language) && Boolean(track.forced_track) === Boolean(defaults.subtitleForced))
  const track = matching.find((track) => !track.burn_in) ?? matching[0]
  if (!track) return subtitlesOff
  return {
    value: track.burn_in && track.track_index != null ? `burn:${track.track_index}` : 'text',
    language: track.language ?? language,
    forced: Boolean(track.forced_track),
  }
}

// Carry language and forced intent, never another file's absolute stream index
export function carrySubtitleChoice(tracks: PlayerTrack[], choice: SubtitleChoice): SubtitleChoice {
  return defaultSubtitleChoice(tracks, { audioLanguage: '', subtitleLanguage: choice.language, subtitleForced: choice.forced })
}

export function selectedSubtitleOption(options: SubtitleOption[], choice: SubtitleChoice): SubtitleOption | undefined {
  const exact = options.find((option) => option.value === choice.value)
  if (exact || choice.value === '-1' || burnIndex(choice) !== null) return exact
  return options.find((option) => option.textIndex != null && sameLanguage(option.language, choice.language) && option.forced === choice.forced)
}

export function textSubtitleKey(language: string, forced: boolean, name: string, occurrence: number): string {
  return `text:${JSON.stringify([language, forced, name, occurrence])}`
}

// Enrich only an unambiguous text rendition, since bitmaps never appear in a manifest
export function subtitleMetadata(tracks: PlayerTrack[], language: string, name: string): PlayerTrack | undefined {
  const text = tracks.filter((track) => !track.burn_in && track.playable !== false)
  const named = text.filter((track) => track.title === name && sameLanguage(track.language, language))
  if (named.length === 1) return named[0]
  const matching = text.filter((track) => sameLanguage(track.language, language))
  return matching.length === 1 ? matching[0] : undefined
}

export function directSubtitleSource(url: string, resolveServerPath: (path: string) => string): string {
  return /^[a-z][a-z0-9+.-]*:/i.test(url) ? url : resolveServerPath(url)
}
