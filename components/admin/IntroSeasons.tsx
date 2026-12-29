// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Intro and credits detection of a series, season by season, with a button to run it again

'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '@/lib/api'
import { getApiErrorMessage } from '@/lib/apiError'
import { countText } from '@/lib/countText'
import { useDateTimeFormat, useTranslation } from '@/lib/i18n'
import { seasonLabel } from '@/lib/seasons'
import { useToast } from '@/lib/useToast'
import { Badge, type BadgeTone } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { SubHeading } from '@/components/ui/Typography'

interface IntroSeason {
  season_number: number
  episodes: number
  status: string
  intros_found: number
  outros_found: number
  detecting?: boolean
  failures?: { media_file_id: string; file_path: string; error: string; retry_after: string }[]
}

export function IntroSeasons({ mediaId, newestFirst }: { mediaId: string; newestFirst?: boolean }) {
  const { t } = useTranslation()
  const { formatDateTime } = useDateTimeFormat()
  const toast = useToast()
  const [introSeasons, setIntroSeasons] = useState<IntroSeason[]>([])
  const [introRunning, setIntroRunning] = useState(false)
  const [detectingSeason, setDetectingSeason] = useState<number | null>(null)
  const introRequest = useRef(0)

  const loadIntroStatus = useCallback(async () => {
    const request = ++introRequest.current
    try {
      const { data: status } = await api.get(`/admin/media/${mediaId}/intro-status`)
      if (request !== introRequest.current) return
      const seasons: IntroSeason[] = status?.seasons || []
      // Keeping the previous array reference when the 5s poll returns identical data skips a re-render
      setIntroSeasons((prev) => (JSON.stringify(prev) === JSON.stringify(seasons) ? prev : seasons))
      setIntroRunning(Boolean(status?.running))
      setDetectingSeason((prev) =>
        prev !== null && seasons.some((s) => s.season_number === prev && s.detecting) ? prev : null,
      )
    } catch {
      if (request !== introRequest.current) return
      setIntroSeasons([])
    }
  }, [mediaId])

  useEffect(() => {
    void loadIntroStatus()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- invalidate requests still in flight when the modal closes
    return () => { introRequest.current++ }
  }, [loadIntroStatus])

  const anySeasonDetecting = detectingSeason !== null || introSeasons.some((s) => s.detecting)

  useEffect(() => {
    if (!introRunning && !anySeasonDetecting) return
    const timer = setInterval(() => void loadIntroStatus(), 5000)
    return () => clearInterval(timer)
  }, [introRunning, anySeasonDetecting, loadIntroStatus])

  const detectIntros = async (seasonNumber: number) => {
    setDetectingSeason(seasonNumber)
    try {
      await api.post(`/admin/media/${mediaId}/seasons/${seasonNumber}/detect-intros`)
      toast.successMessage(t('mediaMetadata.introDetectStarted'))
    } catch (err) {
      setDetectingSeason(null)
      const msg = getApiErrorMessage(err, '')
      toast.errorMessage(
        msg === 'intro_detection_running' ? t('mediaMetadata.introDetectBusy') : msg || t('mediaMetadata.introDetectFailed'),
      )
    }
  }

  const introStatusLabel = (season: IntroSeason) => {
    if (season.status === 'pending') return t('mediaMetadata.introStatusPending')
    if (season.status === 'partial') return t('mediaMetadata.introStatusPartial')
    if (season.intros_found === 0 && season.outros_found === 0) return t('mediaMetadata.introStatusNone')
    return t('mediaMetadata.introStatusFound', {
      intros: String(season.intros_found),
      outros: String(season.outros_found),
    })
  }

  const introStatusTone = (season: IntroSeason): BadgeTone => {
    if (season.status === 'pending') return 'neutral'
    if (season.status === 'partial') return 'warning'
    if (season.intros_found === 0 && season.outros_found === 0) return 'neutral'
    return 'success'
  }

  if (introSeasons.length === 0) return null
  return (
    <section className="space-y-3 border-t border-line pt-5">
      <SubHeading>{t('common.introDetection')}</SubHeading>
      {introRunning && <p className="caption">{t('mediaMetadata.introSweepActive')}</p>}
      <div className="divide-y divide-line-subtle">
        {introSeasons.map((season) => {
          const seasonBusy = Boolean(season.detecting) || detectingSeason === season.season_number
          return (
            <div
              key={season.season_number}
              className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
            >
              <span className="text-ink-80">
                {seasonLabel(t, season.season_number, newestFirst)}
                <span className="caption ml-2">{countText(t, 'episodes', season.episodes)}</span>
              </span>
              <span className="flex items-center gap-2">
                <Badge tone={introStatusTone(season)}>{introStatusLabel(season)}</Badge>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => detectIntros(season.season_number)}
                  disabled={seasonBusy}
                  title={seasonBusy ? t('mediaMetadata.introDetectBusySeason') : undefined}
                >
                  {seasonBusy ? t('mediaMetadata.introDetectRunning') : t('mediaMetadata.introDetect')}
                </Button>
              </span>
              {season.failures && season.failures.length > 0 && (
                <ul className="w-full space-y-2 text-sm">
                  {season.failures.map((failure) => (
                    <li key={failure.media_file_id} className="break-words text-ink-60">
                      <p>{failure.file_path}: {failure.error}</p>
                      <p>{t('mediaMetadata.introRetryAfter', { time: formatDateTime(failure.retry_after) })}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}
