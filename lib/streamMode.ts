// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Says in one line how a running stream reaches its device and why the server converts it

import type { StreamMode } from '@/lib/insightsFeed'

type Translate = (key: string, vars?: Record<string, string>) => string

const FORMAT_NAMES: Record<string, string> = {
  h264: 'H.264',
  hevc: 'HEVC',
  mpeg2video: 'MPEG-2',
  mpeg4: 'MPEG-4',
  vc1: 'VC-1',
  aac: 'AAC',
  ac3: 'AC-3',
  eac3: 'E-AC-3',
  truehd: 'TrueHD',
  opus: 'Opus',
  vorbis: 'Vorbis',
  mpegts: 'MPEG-TS',
  webm: 'WebM',
}

export function formatName(token: string | undefined): string {
  return token ? FORMAT_NAMES[token] ?? token.toUpperCase() : ''
}

const REASON_KEYS: Record<string, string> = {
  quality: 'activity.streamReasonQuality',
  height_limit: 'activity.streamReasonHeightLimit',
  bitrate_limit: 'activity.streamReasonBitrateLimit',
  audio_track: 'activity.streamReasonAudioTrack',
  subtitle: 'activity.streamReasonSubtitle',
  device_failed: 'activity.streamReasonDeviceFailed',
  video_codec: 'activity.streamReasonVideoCodec',
  audio_codec: 'activity.streamReasonAudioCodec',
  container: 'activity.streamReasonContainer',
  no_audio: 'activity.streamReasonNoAudio',
}

const NAMES_A_FORMAT = new Set(['video_codec', 'audio_codec', 'container'])

// Named by the longer side as well, since a wide film keeps the width of its class and loses only height
export function pictureClass(width = 0, height = 0): string {
  const long = Math.max(width, height)
  const short = Math.min(width, height)
  if (short <= 0) return ''
  if (long >= 3200 || short >= 1800) return '4K'
  if (long >= 2200 || short >= 1300) return '1440p'
  if (long >= 1700 || short >= 900) return '1080p'
  if (long >= 1200 || short >= 700) return '720p'
  return `${short}p`
}

export function bitrateText(kbps: number | undefined, locale: string): string {
  if (!kbps || kbps <= 0) return ''
  const mbit = kbps >= 1500
  const digits = mbit && kbps < 10_000 ? 1 : 0
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(mbit ? kbps / 1000 : kbps)} ${mbit ? 'Mbit/s' : 'kbit/s'}`
}

export function streamModeText(mode: StreamMode, t: Translate, locale: string): string {
  const picture = [pictureClass(mode.width, mode.height), formatName(mode.video_codec)].filter(Boolean).join(' ')
  const format = picture || formatName(mode.audio_codec)
  const rate = bitrateText(mode.bitrate_kbps, locale)
  if (mode.kind === 'original') return [t('quality.original'), format, rate].filter(Boolean).join(', ')

  const stream =
    mode.kind === 'container' ? t('activity.streamContainer')
    : mode.kind === 'audio' && picture ? t('activity.streamSound')
    : t('activity.streamConverted', { format: [format, picture ? '' : rate].filter(Boolean).join(' ') })
  const reason = REASON_KEYS[mode.reason ?? '']
  if (!reason || (NAMES_A_FORMAT.has(mode.reason ?? '') && !mode.reason_codec)) return stream
  return t(reason, { stream, format: formatName(mode.reason_codec) })
}
