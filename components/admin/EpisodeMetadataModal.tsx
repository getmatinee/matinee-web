// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Admin modal for fixing one episode's metadata by hand or with a provider refresh, stepping through the season in place

'use client'

import { useCallback, useEffect, useState } from 'react'
import Image from 'next/image'
import { api, resolveAssetUrl } from '@/lib/api'
import { cn } from '@/lib/cn'
import { apiErrorStatus, getApiErrorMessage } from '@/lib/apiError'
import { useTranslation } from '@/lib/i18n'
import { useToast } from '@/lib/useToast'
import { ImageCandidatePicker, type ImageCandidate } from '@/components/admin/ImageCandidatePicker'
import { Button } from '@/components/ui/Button'
import { Input, Textarea } from '@/components/ui/Input'
import { Dialog } from '@/components/ui/Dialog'
import { Field } from '@/components/ui/Typography'

interface EpisodeMetadataModalProps {
  open: boolean
  onClose: () => void
  mediaId: string
  episodeId: string
  onUpdated?: () => void
}

export default function EpisodeMetadataModal({ open, onClose, mediaId, episodeId, onUpdated }: EpisodeMetadataModalProps) {
  const { t } = useTranslation()
  const toast = useToast()

  const [seasons, setSeasons] = useState<any[]>([])
  const [selectedId, setSelectedId] = useState(episodeId)
  const [episode, setEpisode] = useState<any>(null)
  const [title, setTitle] = useState('')
  const [overview, setOverview] = useState('')
  const [airDate, setAirDate] = useState('')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [stills, setStills] = useState<ImageCandidate[]>([])
  const [stillsLoading, setStillsLoading] = useState(false)
  const [applyingStillUrl, setApplyingStillUrl] = useState<string | null>(null)
  const [stillVersion, setStillVersion] = useState(0)

  const loadSeasons = useCallback(async () => {
    try {
      const { data } = await api.get(`/admin/media/${mediaId}/metadata`)
      setSeasons(data?.seasons || [])
    } catch {
      setSeasons([])
    }
  }, [mediaId])

  const loadEpisode = useCallback(
    async (epId: string) => {
      setLoading(true)
      try {
        const { data } = await api.get(`/admin/media/${mediaId}/episodes/${epId}/metadata`)
        const ep = data?.episode
        setEpisode(ep || null)
        setTitle(ep?.title || '')
        setOverview(ep?.overview || '')
        setAirDate(ep?.air_date ? String(ep.air_date).slice(0, 10) : '')
      } catch (err) {
        setEpisode(null)
        toast.errorMessage(getApiErrorMessage(err, t('metadataEditor.loadFailed')))
      } finally {
        setLoading(false)
      }
    },
    [mediaId, toast, t],
  )

  useEffect(() => {
    if (!open) return
    setSelectedId(episodeId)
    loadSeasons()
  }, [open, episodeId, loadSeasons])

  useEffect(() => {
    if (!open || !selectedId) return
    loadEpisode(selectedId)
  }, [open, selectedId, loadEpisode])

  useEffect(() => {
    if (!open || !selectedId) return
    let cancelled = false
    setStills([])
    setStillsLoading(true)
    const loadStills = async () => {
      try {
        const { data } = await api.get(`/admin/media/${mediaId}/episodes/${selectedId}/images`)
        if (!cancelled) setStills(data?.images || [])
      } catch (err) {
        // 400 means the series has no TMDB id, which the empty grid already explains
        if (!cancelled && apiErrorStatus(err) !== 400) {
          toast.errorMessage(getApiErrorMessage(err, t('metadataEditor.imagesLoadFailed')))
        }
      } finally {
        if (!cancelled) setStillsLoading(false)
      }
    }
    void loadStills()
    return () => {
      cancelled = true
    }
  }, [open, selectedId, mediaId, toast, t])

  const handleSave = async () => {
    if (!title.trim()) return
    setSaving(true)
    try {
      await api.patch(`/admin/media/${mediaId}/episodes/${selectedId}/metadata`, {
        title: title.trim(),
        overview,
        air_date: airDate,
      })
      toast.successMessage(t('mediaMetadata.metadataSaved'))
      await loadEpisode(selectedId)
      await loadSeasons()
      onUpdated?.()
    } catch (err) {
      toast.errorMessage(getApiErrorMessage(err, t('common.saveFailed')))
    } finally {
      setSaving(false)
    }
  }

  const handleRefresh = async () => {
    setRefreshing(true)
    try {
      await api.post(`/admin/media/${mediaId}/episodes/${selectedId}/identify`)
      toast.successMessage(t('metadataEditor.episodeUpdated'))
      await loadEpisode(selectedId)
      await loadSeasons()
      onUpdated?.()
    } catch (err) {
      toast.errorMessage(getApiErrorMessage(err, t('metadataEditor.episodeFailed')))
    } finally {
      setRefreshing(false)
    }
  }

  const handleApplyStill = async (url: string) => {
    const imageUrl = url.trim()
    if (!imageUrl) return
    setApplyingStillUrl(imageUrl)
    try {
      await api.post(`/admin/media/${mediaId}/episodes/${selectedId}/images`, { image_url: imageUrl })
      toast.success('metadataEditor.imageApplied')
      setStillVersion((v) => v + 1)
      await loadEpisode(selectedId)
      onUpdated?.()
    } catch (err) {
      toast.errorMessage(getApiErrorMessage(err, t('metadataEditor.imageFailed')))
    } finally {
      setApplyingStillUrl(null)
    }
  }

  const stillUrl = episode?.still_url ? resolveAssetUrl(episode.still_url, undefined, stillVersion, 480) : null

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('episodeEditor.title')}
      size="xl"
      flush
      className="sm:h-[min(46rem,86vh)]"
      headerActions={
        episode && (
          <Button variant="ghost" size="sm" onClick={handleRefresh} loading={refreshing}>
            {t('episodeEditor.refreshFromProvider')}
          </Button>
        )
      }
      footer={
        <>
          {episode?.file?.absolute_path && <span className="caption mr-auto min-w-0 truncate">{episode.file.absolute_path}</span>}
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" onClick={handleSave} loading={saving} disabled={!title.trim()}>
            {t('common.save')}
          </Button>
        </>
      }
    >
      <div className="h-full md:grid md:grid-cols-[18rem_minmax(0,1fr)]">
        <div className="overflow-y-auto border-line px-3 pb-3 max-md:max-h-52 max-md:border-b md:border-r">
          {seasons.map((season: any) => (
            <section key={season.id} className="mt-4 first:mt-1">
              <h3 className="group-label px-3 pb-1">{t('seriesDetail.seasonNumber', { number: String(season.season_number) })}</h3>
              <ul className="space-y-0.5">
                {season.episodes?.map((ep: any) => (
                  <li key={ep.id}>
                    <button
                      type="button"
                      aria-pressed={selectedId === ep.id}
                      onClick={() => setSelectedId(ep.id)}
                      className={cn(
                        'flex w-full gap-3 rounded-control px-3 py-2 text-left text-sm font-medium transition-colors',
                        selectedId === ep.id ? 'bg-fill-2 text-white' : 'text-ink-70 hover:bg-fill hover:text-white',
                      )}
                    >
                      <span className="w-5 shrink-0 text-right tabular-nums text-ink-50">{ep.episode_number}</span>
                      <span className="min-w-0 truncate">{ep.title || t('metadataEditor.untitled')}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <div className="overflow-y-auto px-4 pb-6 pt-1 sm:px-6">
          {loading && <p className="body-secondary">{t('common.loading')}</p>}
          {!loading && episode && (
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_16rem]">
              <div className="space-y-4">
                <Field label={t('metadataEditor.fieldTitle')}>
                  <Input value={title} onChange={(e) => setTitle(e.target.value)} />
                </Field>
                <Field label={t('metadataEditor.fieldOverview')}>
                  <Textarea value={overview} onChange={(e) => setOverview(e.target.value)} rows={8} />
                </Field>
                <Field label={t('episodeEditor.airDate')} className="max-w-[220px]">
                  <Input type="date" value={airDate} onChange={(e) => setAirDate(e.target.value)} />
                </Field>
              </div>
              <div className="space-y-3">
                <h3 className="text-sm font-medium">{t('episodeEditor.still')}</h3>
                <div className="relative aspect-video w-full overflow-hidden rounded-control bg-fill">
                  {stillUrl && <Image src={stillUrl} alt="" fill className="object-cover" unoptimized />}
                </div>
                <ImageCandidatePicker
                  key={selectedId}
                  images={stills}
                  aspect="video"
                  applying={applyingStillUrl}
                  loading={stillsLoading}
                  emptyText={t('episodeEditor.noStills')}
                  onApply={(url) => void handleApplyStill(url)}
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </Dialog>
  )
}
