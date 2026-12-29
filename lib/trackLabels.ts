// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Readable audio and subtitle track labels and the language pick rules shared by the players and the download dialog

import { languageKey, languageName } from '@/lib/languageNames'

const CHANNEL_TITLE = /^(stereo|surround|5\.1|7\.1|dolby|aac|ac-?3|dts|pcm|mono)/i

export type ApiTrack = {
  title?: string | null
  language?: string | null
  channels?: string | null
  codec?: string | null
  default_track?: boolean
  forced_track?: boolean
  playable?: boolean
  burn_in?: boolean
}

export function renderableSubtitles<T extends ApiTrack>(tracks: T[]): T[] {
  return tracks.filter((track) => track.playable !== false)
}

export function normalizeLanguage(code?: string | null): string {
  return languageKey(code)
}

// ffprobe layouts like "5.1(side)" and NFO plain counts both map here, stereo to the empty string. The TV copy is generated from this
const CHANNEL_LAYOUT_LABELS: Record<string, string> = {
  mono: 'Mono',
  '1': 'Mono',
  stereo: '',
  downmix: '',
  '2': '',
  quad: '4.0',
  '4': '4.0',
  '5.1': '5.1',
  '6': '5.1',
  '7.1': '7.1',
  '8': '7.1',
}

export function channelLabel(channels?: string | null): string {
  if (!channels) return ''
  const layout = channels.trim().toLowerCase().replace(/\(.*\)$/, '')
  return CHANNEL_LAYOUT_LABELS[layout] ?? layout.toUpperCase()
}

function channelSuffix(channels?: string | null): string {
  const label = channelLabel(channels)
  return label ? ' ' + label : ''
}

function isChannelLayoutName(name?: string | null): boolean {
  if (!name) return false
  return CHANNEL_TITLE.test(name.trim())
}

type Translate = (key: string, vars?: Record<string, string>) => string

export function audioTrackLabel(
  index: number,
  hls: { name?: string; lang?: string } | undefined,
  api: ApiTrack | undefined,
  t: Translate,
): string {
  const lang = api?.language ?? hls?.lang ?? ''
  const langLabel = languageName(lang)
  const suffix = channelSuffix(api?.channels)

  if (langLabel && lang.toLowerCase() !== 'und') {
    return langLabel + suffix
  }

  const name = hls?.name?.trim()
  if (name && !isChannelLayoutName(name)) {
    return name + suffix
  }

  if (langLabel) return langLabel + suffix
  if (name) return name
  return t('player.audioTrackN', { n: String(index + 1) })
}

// Forced tracks hold only foreign speech and signs, so naming them keeps a mostly empty film from reading as broken
export function subtitleTrackLabel(
  index: number,
  hls: { name?: string; lang?: string } | undefined,
  api: ApiTrack | undefined,
  t: Translate,
): string {
  const lang = api?.language ?? hls?.lang ?? ''
  const langLabel = languageName(lang)

  if (langLabel && lang.toLowerCase() !== 'und') {
    const forced = api?.forced_track ? ` (${t('subtitles.forced')})` : ''
    return langLabel + forced
  }

  const name = hls?.name?.trim()
  if (name && !isChannelLayoutName(name)) {
    return name
  }

  if (langLabel) return langLabel
  if (name) return name
  return t('player.subtitleTrackN', { n: String(index + 1) })
}

const CONTENT_LANGUAGES: { locale: string; code: string }[] = [
  { locale: 'en', code: 'eng' },
  { locale: 'de', code: 'ger' },
  { locale: 'it', code: 'ita' },
  { locale: 'es', code: 'spa' },
  { locale: 'fr', code: 'fre' },
]

export function localeToIso6392B(locale: string): string | undefined {
  const key = locale.toLowerCase().split(/[-_]/)[0]
  return CONTENT_LANGUAGES.find((lang) => lang.locale === key)?.code
}

export function findApiTrackByLanguage(tracks: ApiTrack[], lang?: string): ApiTrack | undefined {
  const key = normalizeLanguage(lang)
  if (!key) return undefined
  return tracks.find((t) => normalizeLanguage(t.language) === key)
}
