// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// What this runtime can decode and demux, in the server's ffprobe spelling, so the server can send the original file instead of transcoding

export type MimeProbe = (mime: string) => boolean

const HEVC_MIMES = ['video/mp4; codecs="hvc1.1.6.L93.B0"', 'video/mp4; codecs="hev1.1.6.L93.B0"']
const AUDIO_MIMES: Record<string, string[]> = {
  ac3: ['video/mp4; codecs="ac-3"', 'audio/mp4; codecs="ac-3"'],
  eac3: ['video/mp4; codecs="ec-3"', 'audio/mp4; codecs="ec-3"'],
  mp3: ['video/mp4; codecs="mp4a.40.34"', 'audio/mpeg'],
  alac: ['audio/mp4; codecs="alac"'],
  flac: ['video/mp4; codecs="flac"', 'audio/flac'],
  opus: ['video/mp4; codecs="opus"', 'audio/webm; codecs="opus"'],
  vorbis: ['audio/webm; codecs="vorbis"'],
}

export function videoCodecsFrom(probe: MimeProbe): string[] {
  const codecs = ['h264']
  if (HEVC_MIMES.some(probe)) codecs.push('hevc')
  return codecs
}

export function audioCodecsFrom(probe: MimeProbe): string[] {
  const codecs = ['aac']
  for (const [codec, mimes] of Object.entries(AUDIO_MIMES)) {
    if (mimes.some(probe)) codecs.push(codec)
  }
  return codecs
}

// hls.js decodes AC-3 but fails on E-AC-3. A browser that plays HLS itself takes both
export function hlsAudioCodecsFrom(mediaSource: MimeProbe | null, native: MimeProbe): string[] {
  if (mediaSource) return mediaSource('audio/mp4; codecs="ac-3"') ? ['ac3'] : []
  return ['ac3', 'eac3'].filter((codec) => AUDIO_MIMES[codec].some(native))
}

export function containersFrom(probe: MimeProbe): string[] {
  const containers = ['mp4']
  if (probe('video/webm; codecs="vp9,opus"')) containers.push('webm')
  return containers
}

type DecodingQuery = { type: 'file'; video: { contentType: string; width: number; height: number; bitrate: number; framerate: number } }
type DecodingAnswer = { supported: boolean; smooth: boolean; powerEfficient: boolean }

const LIMITED_CODECS: Record<string, Partial<Record<8 | 10, string>>> = {
  h264: { 8: 'avc1.640033' },
  hevc: { 8: 'hvc1.1.6.L153.B0', 10: 'hvc1.2.4.L153.B0' },
  av1: { 8: 'av01.0.13M.08', 10: 'av01.0.13M.10' },
  vp9: { 8: 'vp09.00.51.08', 10: 'vp09.02.51.10' },
}
const LIMIT_SIZES = [
  { width: 1920, height: 1080, bitrate: 8_000_000 },
  { width: 2560, height: 1440, bitrate: 16_000_000 },
  { width: 3840, height: 2160, bitrate: 30_000_000 },
]

// Browsers call software decoding smooth until it fails, so above full HD only a hardware decoder counts
export async function videoLimitsFrom(decodingInfo: (query: DecodingQuery) => Promise<DecodingAnswer>, hdrScreen: boolean): Promise<string[]> {
  const plays = async (contentType: string, { width, height, bitrate }: (typeof LIMIT_SIZES)[number], framerate: number) => {
    try {
      const answer = await decodingInfo({ type: 'file', video: { contentType, width, height, bitrate, framerate } })
      return answer.supported && answer.smooth && (answer.powerEfficient || height <= 1080)
    } catch {
      return false
    }
  }
  const entries = Object.entries(LIMITED_CODECS).flatMap(([codec, strings]) =>
    ([8, 10] as const).flatMap((depth) =>
      LIMIT_SIZES.map(async (size) => {
        if (!strings[depth]) return []
        const contentType = `video/mp4; codecs="${strings[depth]}"`
        const [at60, at30] = await Promise.all([60, 30].map((framerate) => plays(contentType, size, framerate)))
        if (!at60 && !at30) return []
        const rest = `${at60 ? 60 : 30}:${depth}${hdrScreen && depth === 10 ? ':hdr' : ''}`
        return [`${codec}:${size.width}x${size.height}:${rest}`, `${codec}:${size.height}x${size.width}:${rest}`]
      }),
    ),
  )
  return (await Promise.all(entries)).flat()
}

export interface ClientCapabilities {
  video_codecs: string[]
  audio_codecs: string[]
  containers: string[]
  hls_audio_codecs: string[]
}

function runtimeProbe(): MimeProbe {
  const video = document.createElement('video')
  return (mime) => {
    try {
      if (video.canPlayType(mime) !== '') return true
    } catch {
    }
    try {
      return typeof MediaSource !== 'undefined' && MediaSource.isTypeSupported(mime)
    } catch {
      return false
    }
  }
}

type MediaSourceType = { isTypeSupported(mime: string): boolean }

// The media source hls.js would build on, which is the managed one on an iPhone, or null where the browser plays HLS itself
function mediaSourceProbe(): MimeProbe | null {
  const scope = globalThis as { ManagedMediaSource?: MediaSourceType; MediaSource?: MediaSourceType; WebKitMediaSource?: MediaSourceType }
  const source = scope.ManagedMediaSource ?? scope.MediaSource ?? scope.WebKitMediaSource
  if (!source) return null
  const probe: MimeProbe = (mime) => {
    try {
      return source.isTypeSupported(mime)
    } catch {
      return false
    }
  }
  return probe('video/mp4; codecs="avc1.42E01E,mp4a.40.2"') ? probe : null
}

function elementProbe(): MimeProbe {
  const video = document.createElement('video')
  return (mime) => {
    try {
      return video.canPlayType(mime) !== ''
    } catch {
      return false
    }
  }
}

let cached: ClientCapabilities | null = null

export function getClientCapabilities(): ClientCapabilities {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { video_codecs: ['h264'], audio_codecs: ['aac'], containers: ['mp4'], hls_audio_codecs: [] }
  }
  if (!cached) {
    const probe = runtimeProbe()
    cached = {
      video_codecs: videoCodecsFrom(probe),
      audio_codecs: audioCodecsFrom(probe),
      containers: containersFrom(probe),
      hls_audio_codecs: hlsAudioCodecsFrom(mediaSourceProbe(), elementProbe()),
    }
  }
  return cached
}

const LIMITS_TIMEOUT_MS = 1000
let limits: Promise<string[]> | null = null

// For playback only. A browser that does not answer in time gets the conversion, and the query of a download has to stay the same on every call
export async function getPlaybackCapabilities(): Promise<ClientCapabilities & { video_limits: string[] }> {
  if (!limits) {
    const media = typeof navigator === 'undefined' ? undefined : navigator.mediaCapabilities
    limits = media
      ? Promise.race([
          videoLimitsFrom((query) => media.decodingInfo(query), window.matchMedia('(dynamic-range: high)').matches),
          new Promise<string[]>((resolve) => setTimeout(() => resolve([]), LIMITS_TIMEOUT_MS)),
        ])
      : Promise.resolve([])
  }
  return { ...getClientCapabilities(), video_limits: await limits }
}
