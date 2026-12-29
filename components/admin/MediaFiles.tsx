// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Files behind a title with their technical details, their folder and the lyrics of a song

'use client'

import { useState, type ReactNode } from 'react'
import { FiFolder, FiInfo, FiMusic } from 'react-icons/fi'
import { api } from '@/lib/api'
import { getApiErrorMessage } from '@/lib/apiError'
import { formatBytes, formatDuration } from '@/lib/format'
import { useTranslation } from '@/lib/i18n'
import { formatName } from '@/lib/streamMode'
import { useToast } from '@/lib/useToast'
import FileBrowser from '@/components/settings/FileBrowser'
import { Button, IconButton } from '@/components/ui/Button'
import { Spinner } from '@/components/ui/Spinner'
import { SubHeading } from '@/components/ui/Typography'

const FIRST_ROWS = 20

export interface MediaFileInfo {
  id: string
  file_path: string
  absolute_path?: string
  file_size?: number
  video_codec?: string
  audio_codec?: string
  audio_tracks?: { language?: string; codec?: string; channels?: number }[]
  width?: number
  height?: number
  duration_seconds?: number
  lyrics?: { present?: boolean; timed?: boolean; source?: string }
}

interface ProbeStream {
  index: number
  codec_type: string
  codec_name: string
  profile?: string
  width?: number
  height?: number
  channels?: number
  channel_layout?: string
  language?: string
  title?: string
  default: boolean
  forced: boolean
  frame_rate?: number
  bitrate?: number
}

interface ProbeDetails {
  format_name?: string
  duration?: number
  format_bitrate?: number
  video_profile?: string
  frame_rate?: number
  video_bitrate?: number
  streams?: ProbeStream[]
}

interface ProbeState {
  loading: boolean
  error?: string
  data?: ProbeDetails
}

function formatKbps(bitsPerSecond?: number): string {
  return bitsPerSecond && bitsPerSecond > 0 ? `${Math.round(bitsPerSecond / 1000)} kbps` : ''
}

function formatFrameRate(fps?: number): string {
  return fps && fps > 0 ? `${Number(fps.toFixed(3))} fps` : ''
}

// Tells an admin hunting a wrong lyric whether it is timed and where it came from
function lyricsLabel(t: (key: string) => string, state?: { present?: boolean; timed?: boolean; source?: string }): string {
  if (!state?.present) return t('metadataEditor.lyricsNone')
  const kind = state.timed ? t('metadataEditor.lyricsTimed') : t('metadataEditor.lyricsPlain')
  return state.source === 'local' ? `${kind}, ${t('metadataEditor.lyricsFromFile')}` : kind
}

// One file has room for buttons with a text, and a list of songs only for their icons
function RowAction({ short, icon, label, loading, onClick }: { short: boolean; icon: ReactNode; label: string; loading?: boolean; onClick: () => void }) {
  if (short) return <IconButton size="sm" title={label} aria-label={label} loading={loading} onClick={onClick}>{icon}</IconButton>
  return <Button size="sm" loading={loading} onClick={onClick}>{icon}{label}</Button>
}

export function MediaFiles({
  files,
  rootPath,
  episodeFiles,
  lyrics,
  onChanged,
}: {
  files: MediaFileInfo[]
  rootPath?: string
  episodeFiles: number
  lyrics: boolean
  onChanged: () => Promise<void>
}) {
  const { t, languageTag } = useTranslation()
  const toast = useToast()
  const [probes, setProbes] = useState<Record<string, ProbeState>>({})
  const [openProbes, setOpenProbes] = useState<Record<string, boolean>>({})
  const [browsePath, setBrowsePath] = useState<string | null>(null)
  const [lyricsBusy, setLyricsBusy] = useState<Record<string, boolean>>({})
  const [allShown, setAllShown] = useState(false)

  const refetchLyrics = async (fileId: string) => {
    setLyricsBusy((prev) => ({ ...prev, [fileId]: true }))
    try {
      await api.post(`/admin/media/files/${fileId}/lyrics`)
      await onChanged()
      toast.success('metadataEditor.lyricsFetched')
    } catch (error) {
      toast.errorMessage(getApiErrorMessage(error, t('metadataEditor.lyricsFetchFailed')))
    } finally {
      setLyricsBusy((prev) => ({ ...prev, [fileId]: false }))
    }
  }

  const toggleProbe = async (fileId: string) => {
    const wasOpen = Boolean(openProbes[fileId])
    setOpenProbes((prev) => ({ ...prev, [fileId]: !wasOpen }))
    const current = probes[fileId]
    if (wasOpen || current?.loading || current?.data) return
    setProbes((prev) => ({ ...prev, [fileId]: { loading: true } }))
    try {
      const { data: details } = await api.get<ProbeDetails>(`/admin/media/files/${fileId}/probe`)
      setProbes((prev) => ({ ...prev, [fileId]: { loading: false, data: details } }))
    } catch (err) {
      const error = getApiErrorMessage(err, t('metadataEditor.fileDetailsFailed'))
      setProbes((prev) => ({ ...prev, [fileId]: { loading: false, error } }))
    }
  }

  const facts = (file: MediaFileInfo) =>
    [
      file.file_size ? formatBytes(file.file_size, { locale: languageTag }) : '',
      file.width && file.height ? `${file.width}x${file.height}` : '',
      formatName(file.video_codec),
      formatName(file.audio_codec || file.audio_tracks?.[0]?.codec),
      file.duration_seconds ? formatDuration(file.duration_seconds) : '',
      lyrics ? `${t('player.lyrics')}: ${lyricsLabel(t, file.lyrics)}` : '',
    ].filter(Boolean).join(', ')

  const tracks = (file: MediaFileInfo) =>
    (file.audio_tracks ?? [])
      .map((track) => [track.language?.toUpperCase(), formatName(track.codec), track.channels ? `${track.channels}ch` : ''].filter(Boolean).join(' '))
      .join(', ')

  if (files.length === 0 && !rootPath) return null
  const short = files.length > 1
  return (
    <section className="border-t border-line pt-5">
      <SubHeading className="mb-2">{t('librarySettings.statsFiles')}</SubHeading>
      {rootPath && (
        <div className="flex flex-wrap items-start gap-x-4 gap-y-2 py-2">
          <div className="min-w-48 flex-1">
            <p className="break-words text-sm">{rootPath}</p>
            {episodeFiles > 0 && <p className="caption mt-0.5">{t('metadataEditor.episodesWithFiles', { count: String(episodeFiles) })}</p>}
          </div>
          <RowAction short={false} icon={<FiFolder />} label={t('fileBrowser.openFolder')} onClick={() => setBrowsePath(rootPath)} />
        </div>
      )}
      <ul className="divide-y divide-line-subtle">
        {(allShown ? files : files.slice(0, FIRST_ROWS)).map((file) => (
          <li key={file.id} className="py-2">
            <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
              <div className="min-w-48 flex-1">
                <p className="break-words text-sm">{file.absolute_path || file.file_path}</p>
                <p className="caption mt-0.5">{facts(file)}</p>
                {(file.audio_tracks?.length ?? 0) > 1 && <p className="caption">{t('metadataEditor.audioTracks')}: {tracks(file)}</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                {lyrics && (
                  <RowAction short={short} icon={<FiMusic />} label={t('metadataEditor.fetchLyrics')} loading={Boolean(lyricsBusy[file.id])} onClick={() => void refetchLyrics(file.id)} />
                )}
                <RowAction
                  short={short}
                  icon={<FiInfo />}
                  label={t(openProbes[file.id] ? 'metadataEditor.hideFileDetails' : 'metadataEditor.showFileDetails')}
                  onClick={() => void toggleProbe(file.id)}
                />
                <RowAction short={short} icon={<FiFolder />} label={t('fileBrowser.openFolder')} onClick={() => setBrowsePath(file.absolute_path || file.file_path)} />
              </div>
            </div>
            {openProbes[file.id] && (
              <div className="mt-3">
                <FileProbe probe={probes[file.id]} />
              </div>
            )}
          </li>
        ))}
      </ul>
      {!allShown && files.length > FIRST_ROWS && (
        <Button size="sm" variant="ghost" className="mt-2 -ml-3" onClick={() => setAllShown(true)}>
          {t('common.showMore')} ({files.length - FIRST_ROWS})
        </Button>
      )}
      {browsePath !== null && <FileBrowser open locate={browsePath} onClose={() => setBrowsePath(null)} />}
    </section>
  )
}

const FLAG_TONES = {
  accent: 'text-primary-300',
  warning: 'text-warning-300',
}

function TrackFlag({ tone, children }: { tone: keyof typeof FLAG_TONES; children: ReactNode }) {
  return <span className={FLAG_TONES[tone]}>{children}</span>
}

function streamDetails(stream: ProbeStream): string {
  const parts =
    stream.codec_type === 'video'
      ? [stream.width && stream.height ? `${stream.width}x${stream.height}` : '', formatFrameRate(stream.frame_rate)]
      : stream.codec_type === 'audio'
        ? [stream.channels ? `${stream.channels}ch` : '', stream.channel_layout]
        : []
  return parts.filter(Boolean).join(', ')
}

function FileProbe({ probe }: { probe?: ProbeState }) {
  const { t } = useTranslation()
  if (!probe || probe.loading) {
    return (
      <p className="flex items-center gap-2 caption">
        <Spinner size="sm" />
        {t('common.loading')}
      </p>
    )
  }
  if (probe.error) {
    return <p className="text-sm text-danger-300">{probe.error}</p>
  }
  const details = probe.data
  if (!details) return null
  const streamType = (codecType: string) => {
    if (codecType === 'video') return t('metadataEditor.video')
    if (codecType === 'audio') return t('common.audio')
    if (codecType === 'subtitle') return t('metadataEditor.streamSubtitle')
    return codecType
  }
  const summary = [
    details.format_name,
    details.duration && details.duration > 0 ? formatDuration(details.duration) : '',
    formatKbps(details.format_bitrate),
    details.video_profile,
    formatFrameRate(details.frame_rate),
    formatKbps(details.video_bitrate),
  ].filter(Boolean)
  const columns = [
    '#',
    t('common.type'),
    t('metadataEditor.colCodec'),
    t('metadataEditor.colDetails'),
    t('common.language'),
    t('metadataEditor.colFlags'),
  ]
  const cell = 'py-1.5 pr-3 align-top'
  return (
    <div className="space-y-2">
      {summary.length > 0 && <p className="caption">{summary.join(', ')}</p>}
      {details.streams && details.streams.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr>
                {columns.map((label) => (
                  <th key={label} className="caption font-medium text-left pb-1 pr-3">
                    {label}
                  </th>
                ))}
                <th className="caption font-medium text-right pb-1 pr-3">{t('metadataEditor.colBitrate')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-subtle">
              {details.streams.map((stream) => (
                <tr key={stream.index}>
                  <td className={`${cell} tabular-nums caption`}>{stream.index}</td>
                  <td className={cell}>{streamType(stream.codec_type)}</td>
                  <td className={cell}>{[stream.codec_name, stream.profile].filter(Boolean).join(' ')}</td>
                  <td className={cell}>{streamDetails(stream)}</td>
                  <td className={cell}>
                    {stream.language?.toUpperCase()}
                    {stream.title && <p className="caption">{stream.title}</p>}
                  </td>
                  <td className={`${cell} space-x-1.5`}>
                    {stream.default && <TrackFlag tone="accent">{t('metadataEditor.defaultTrack')}</TrackFlag>}
                    {stream.forced && <TrackFlag tone="warning">{t('metadataEditor.forced')}</TrackFlag>}
                  </td>
                  <td className={`${cell} tabular-nums text-right`}>{formatKbps(stream.bitrate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
