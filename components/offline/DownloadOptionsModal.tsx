// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Pre-download dialog for video with quality, audio language and, for series, the seasons and episodes to fetch
'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { FiCheckCircle, FiChevronDown, FiChevronRight, FiDownload } from 'react-icons/fi'
import { Dialog } from '@/components/ui/Dialog'
import { Select } from '@/components/ui/Input'
import { Button } from '@/components/ui/Button'
import { Checkbox } from '@/components/ui/Checkbox'
import { useTranslation } from '@/lib/i18n'
import { audioTrackLabel } from '@/lib/trackLabels'
import { sameLanguage } from '@/lib/languageNames'
import { formatEpisodeNumber } from '@/lib/episodeTitle'
import type { DownloadRequestFile } from '@/lib/offline/downloadManager'
import { Field, SubHeading } from '@/components/ui/Typography'

interface DownloadEpisodeOption {
  mediaFileId: string
  episodeId?: string
  episodeNumber?: number
  title?: string
  durationSeconds?: number
  stillUrl?: string
  watched?: boolean
  downloaded?: boolean
}

export interface DownloadSeasonOption {
  seasonNumber: number
  label: string
  episodes: DownloadEpisodeOption[]
}

interface DownloadSelection {
  maxHeight: number
  audioLang?: string
  files: DownloadRequestFile[]
}

interface DownloadOptionsModalProps {
  open: boolean
  onClose: () => void
  kind: 'movie' | 'series'
  title: string
  audioLanguages: string[]
  defaultAudioLang?: string | null
  fileDefaultAudioLang?: string | null
  movieFiles?: DownloadRequestFile[] | null
  seasons?: DownloadSeasonOption[]
  initialSeason?: number | null
  onConfirm: (selection: DownloadSelection) => void
}

const QUALITY_HEIGHTS = [0, 1080, 720, 480]

export default function DownloadOptionsModal({
  open,
  onClose,
  kind,
  title,
  audioLanguages,
  defaultAudioLang,
  fileDefaultAudioLang,
  movieFiles,
  seasons,
  initialSeason,
  onConfirm,
}: DownloadOptionsModalProps) {
  const { t } = useTranslation()
  const [maxHeight, setMaxHeight] = useState(0)
  const [audioLang, setAudioLang] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [expanded, setExpanded] = useState<Set<number>>(new Set())

  const languages = useMemo(
    () => Array.from(new Set(audioLanguages.filter(Boolean).map((l) => l.toLowerCase()))),
    [audioLanguages],
  )

  const seededRef = useRef(false)
  useEffect(() => {
    if (!open) {
      seededRef.current = false
      return
    }
    if (seededRef.current) return
    seededRef.current = true
    setMaxHeight(0)
    const wanted = [defaultAudioLang, fileDefaultAudioLang].find((lang) =>
      languages.some((available) => sameLanguage(available, lang)),
    )
    setAudioLang(languages.find((available) => sameLanguage(available, wanted)) ?? languages[0] ?? '')
    if (kind === 'series') {
      const initial = seasons?.find((s) => s.seasonNumber === initialSeason) ?? seasons?.[0]
      setSelected(
        new Set(initial?.episodes.filter((e) => !e.downloaded).map((e) => e.mediaFileId) ?? []),
      )
      setExpanded(new Set())
    }
  }, [open, kind, defaultAudioLang, fileDefaultAudioLang, languages, seasons, initialSeason])

  if (!open) return null

  const toggleEpisode = (mediaFileId: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(mediaFileId)) next.delete(mediaFileId)
      else next.add(mediaFileId)
      return next
    })
  }

  const setSeasonSelected = (season: DownloadSeasonOption, on: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev)
      for (const e of season.episodes) {
        if (e.downloaded) continue
        if (on) next.add(e.mediaFileId)
        else next.delete(e.mediaFileId)
      }
      return next
    })
  }

  const selectUnwatched = (season: DownloadSeasonOption) => {
    setSelected((prev) => {
      const next = new Set(prev)
      for (const e of season.episodes) {
        if (e.downloaded) continue
        if (e.watched) next.delete(e.mediaFileId)
        else next.add(e.mediaFileId)
      }
      return next
    })
  }

  const selectedFiles = (): DownloadRequestFile[] => {
    if (kind === 'movie') {
      return movieFiles ?? []
    }
    const files: DownloadRequestFile[] = []
    for (const season of seasons ?? []) {
      for (const e of season.episodes) {
        if (!selected.has(e.mediaFileId)) continue
        files.push({
          mediaFileId: e.mediaFileId,
          title: e.title,
          episodeId: e.episodeId,
          seasonNumber: season.seasonNumber,
          episodeNumber: e.episodeNumber,
          durationSeconds: e.durationSeconds,
          stillUrl: e.stillUrl,
        })
      }
    }
    return files
  }

  const count = kind === 'movie' ? (movieFiles?.length ?? 0) : selected.size
  const qualityLabel = (h: number) => (h === 0 ? t('quality.original') : `${h}p`)

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('offline.optionsTitle')}
      subtitle={title}
      size="md"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="primary"
            disabled={count === 0}
            onClick={() => {
              const files = selectedFiles()
              if (files.length === 0) return
              onConfirm({ maxHeight, audioLang: audioLang || undefined, files })
              onClose()
            }}
          >
            <FiDownload />
            {kind === 'series'
              ? t('offline.startDownloadCount', { count: String(count) })
              : t('common.download')}
          </Button>
        </>
      }
    >
      <div className="space-y-6">
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label={t('common.quality')}>
            <Select
              value={String(maxHeight)}
              onChange={(e) => setMaxHeight(Number(e.target.value))}
            >
              {QUALITY_HEIGHTS.map((h) => (
                <option key={h} value={String(h)}>
                  {qualityLabel(h)}
                </option>
              ))}
            </Select>
          </Field>
          {languages.length > 0 && (
            <Field label={t('common.audioLanguage')}>
              <Select
                value={audioLang}
                onChange={(e) => setAudioLang(e.target.value)}
              >
                {languages.map((lang, idx) => (
                  <option key={lang} value={lang}>
                    {audioTrackLabel(idx, undefined, { language: lang }, t)}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </div>

        {kind === 'series' && (
          <div className="space-y-2">
            <SubHeading>{t('offline.seasonsHeading')}</SubHeading>
            <div className="divide-y divide-line-subtle">
              {(seasons ?? []).map((season) => {
                const selectable = season.episodes.filter((e) => !e.downloaded)
                const selectedCount = selectable.filter((e) => selected.has(e.mediaFileId)).length
                const allSelected = selectable.length > 0 && selectedCount === selectable.length
                const isExpanded = expanded.has(season.seasonNumber)
                return (
                  <div key={season.seasonNumber}>
                    <div className="flex items-center gap-3 py-2">
                      <Checkbox
                        aria-label={season.label}
                        checked={allSelected}
                        disabled={selectable.length === 0}
                        onChange={(e) => setSeasonSelected(season, e.target.checked)}
                        className="shrink-0"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setExpanded((prev) => {
                            const next = new Set(prev)
                            if (next.has(season.seasonNumber)) next.delete(season.seasonNumber)
                            else next.add(season.seasonNumber)
                            return next
                          })
                        }
                        className="flex-1 min-w-0 flex items-center gap-2 text-left"
                      >
                        {isExpanded ? (
                          <FiChevronDown className="shrink-0 text-ink-50" />
                        ) : (
                          <FiChevronRight className="shrink-0 text-ink-50" />
                        )}
                        <span className="font-semibold truncate">
                          {season.label}
                        </span>
                        <span className="caption shrink-0">
                          {t('offline.episodesSelected', {
                            selected: String(selectedCount),
                            total: String(season.episodes.length),
                          })}
                        </span>
                      </button>
                      {selectable.some((e) => e.watched) && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => selectUnwatched(season)}
                          className="shrink-0"
                        >
                          {t('offline.selectUnwatched')}
                        </Button>
                      )}
                    </div>
                    {/* Episode rows render only while expanded, since long-running shows can have 1000+ episodes */}
                    {isExpanded && (
                      <ul className="mb-2 ml-7 max-h-64 divide-y divide-line-subtle overflow-y-auto">
                        {season.episodes.map((episode) => (
                          <li key={episode.mediaFileId}>
                            <label className="flex items-center gap-3 rounded-control px-2 py-2 text-sm cursor-pointer hover:bg-fill">
                              <Checkbox
                                checked={episode.downloaded || selected.has(episode.mediaFileId)}
                                disabled={episode.downloaded}
                                onChange={() => toggleEpisode(episode.mediaFileId)}
                                className="shrink-0"
                              />
                              <span className="text-ink-60 shrink-0">
                                {formatEpisodeNumber(episode.episodeNumber)}
                              </span>
                              <span className="flex-1 min-w-0 truncate">{episode.title}</span>
                              {episode.watched && (
                                <FiCheckCircle className="w-4 h-4 text-primary-300 shrink-0" />
                              )}
                              {episode.downloaded && (
                                <span className="text-xs text-primary-300 shrink-0">
                                  {t('offline.downloaded')}
                                </span>
                              )}
                            </label>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </Dialog>
  )
}
