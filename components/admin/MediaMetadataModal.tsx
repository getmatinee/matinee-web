// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Admin editor of one title on a single page, with its match, its pictures, its fields and its files
'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { FiImage, FiLock, FiSearch, FiUnlock } from 'react-icons/fi'
import { api, resolveAssetUrl } from '@/lib/api'
import { getApiErrorMessage } from '@/lib/apiError'
import { useTranslation } from '@/lib/i18n'
import { knownIds, searchArtist, searchTerms } from '@/lib/matchProviders'
import { isSeriesType } from '@/lib/mediaRoutes'
import { isAudioType } from '@/lib/mediaTypes'
import { useToast } from '@/lib/useToast'
import { useConfirm } from '@/contexts/ConfirmContext'
import GenreEditor from '@/components/admin/GenreEditor'
import { IntroSeasons } from '@/components/admin/IntroSeasons'
import { MatchSearch } from '@/components/admin/MatchSearch'
import { MediaFiles, type MediaFileInfo } from '@/components/admin/MediaFiles'
import { PictureDialog, type PictureType } from '@/components/admin/PictureDialog'
import { useGenreOptions } from '@/components/libraries/GenreSelect'
import MediaCover from '@/components/media/MediaCover'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { CheckboxField } from '@/components/ui/CheckboxField'
import { Dialog } from '@/components/ui/Dialog'
import { Input, Textarea } from '@/components/ui/Input'
import { Field } from '@/components/ui/Typography'

interface MediaMetadataModalProps {
  open: boolean
  onClose: () => void
  mediaId: string
  mediaType: string
  sourceTitle?: string
  sourceYear?: number
  onUpdated?: () => void
}

interface EditedMedia {
  library_id?: string
  title?: string
  overview?: string
  release_date?: string
  duration_minutes?: number
  rating_average?: number
  album_artist?: string
  book_series?: string
  narrator?: string
  book_number?: number
  certification?: string
  poster_url?: string
  backdrop_url?: string
  updated_at?: string
  metadata_locked?: boolean
  tmdb_id?: number
  tvdb_id?: number
  imdb_id?: string
}

interface MetadataPayload {
  media: EditedMedia
  genres?: { name: string }[]
  genre_choices?: string[] | null
  matched_provider?: string
  provider_ids?: Record<string, unknown>
  from_plugin?: boolean
  newest_first?: boolean
  root_path?: string
  files?: MediaFileInfo[]
  seasons?: { episodes?: { media_file_id?: string; file?: unknown }[] }[]
}

const EMPTY_FORM = { title: '', overview: '', date: '', minutes: '', rating: '', artist: '', bookSeries: '', narrator: '', bookNumber: '' }
type Form = typeof EMPTY_FORM

const asText = (value: number | null | undefined) => (value == null ? '' : String(value))

function formOf(media: EditedMedia): Form {
  return {
    title: media.title ?? '',
    overview: media.overview ?? '',
    date: (media.release_date ?? '').slice(0, 10),
    minutes: media.duration_minutes ? String(media.duration_minutes) : '',
    rating: asText(media.rating_average),
    artist: media.album_artist ?? '',
    bookSeries: media.book_series ?? '',
    narrator: media.narrator ?? '',
    bookNumber: asText(media.book_number),
  }
}

function lockLabel(lock: boolean, stored: boolean): string {
  if (lock === stored) return lock ? 'mediaMetadata.lockedNow' : 'mediaMetadata.openNow'
  return lock ? 'mediaMetadata.lockOnSave' : 'mediaMetadata.unlockOnSave'
}

function Picture({ label, onChange, children }: { label: string; onChange: () => void; children: ReactNode }) {
  const { t } = useTranslation()
  return (
    <div className="min-w-0">
      {children}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2">
        <span className="caption">{label}</span>
        <Button size="sm" variant="ghost" className="-mr-3" aria-label={`${label}: ${t('common.change')}`} onClick={onChange}>
          <FiImage />
          {t('common.change')}
        </Button>
      </div>
    </div>
  )
}

export default function MediaMetadataModal({ open, onClose, mediaId, mediaType, sourceTitle, sourceYear, onUpdated }: MediaMetadataModalProps) {
  const { t } = useTranslation()
  const confirm = useConfirm()
  const toast = useToast()
  const audio = isAudioType(mediaType)
  const audiobook = mediaType === 'audiobook'
  const documentary = mediaType === 'documentary' || mediaType === 'documentary_series'

  const [data, setData] = useState<MetadataPayload | null>(null)
  const [loadError, setLoadError] = useState('')
  const [form, setForm] = useState<Form>(EMPTY_FORM)
  const [genres, setGenres] = useState<string[]>([])
  const [lock, setLock] = useState(true)
  const [saving, setSaving] = useState(false)
  const [matching, setMatching] = useState(false)
  const [reclassifying, setReclassifying] = useState(false)
  const [picture, setPicture] = useState<PictureType | null>(null)
  const [warnings, setWarnings] = useState<string[]>([])
  const requestNumber = useRef(0)
  const media = data?.media
  const genreSuggestions = useGenreOptions(media?.library_id ? { library_id: media.library_id } : null)

  // Pictures and lyrics are saved on their own, so reading them back must not touch what is typed but not saved yet
  const reload = useCallback(async (): Promise<MetadataPayload | null> => {
    const request = ++requestNumber.current
    setLoadError('')
    try {
      const { data: payload } = await api.get<MetadataPayload>(`/admin/media/${mediaId}/metadata`)
      if (request !== requestNumber.current) return null
      setData(payload)
      return payload
    } catch (err) {
      if (request === requestNumber.current) setLoadError(getApiErrorMessage(err, t('metadataEditor.loadFailed')))
      return null
    }
  }, [mediaId, t])

  const reloadForm = useCallback(async () => {
    const payload = await reload()
    if (!payload) return null
    setForm(formOf(payload.media))
    setGenres((payload.genres ?? []).map((genre) => genre.name))
    return payload
  }, [reload])

  useEffect(() => {
    if (!open) return
    setData(null)
    setWarnings([])
    setPicture(null)
    setLock(true)
    setMatching(false)
    void reloadForm().then((payload) => {
      if (payload) setMatching(Boolean(sourceTitle) || knownIds(payload.media, payload.provider_ids, undefined).length === 0)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- invalidate the request still in flight when the modal closes
    return () => { requestNumber.current++ }
  }, [open, reloadForm, sourceTitle])

  const applied = async (messages: string[]) => {
    setWarnings(messages)
    await reloadForm()
    setMatching(false)
    onUpdated?.()
  }

  const pictureChanged = async (messages: string[]) => {
    setPicture(null)
    setWarnings(messages)
    await reload()
    onUpdated?.()
  }

  const reclassify = async () => {
    setReclassifying(true)
    try {
      await api.post(`/admin/media/${mediaId}/reclassify`, { kind: mediaType === 'documentary_series' ? 'movie' : 'series' })
      toast.successMessage(t('metadataReview.reclassified'))
      onUpdated?.()
      onClose()
    } catch (err) {
      toast.errorMessage(getApiErrorMessage(err, t('metadataReview.reclassifyFailed')))
    } finally {
      setReclassifying(false)
    }
  }

  const save = async () => {
    if (media?.metadata_locked && !(await confirm({ title: t('mediaMetadata.lockedConfirm'), message: t('mediaMetadata.lockedConfirmHint'), tone: 'danger' }))) return
    setSaving(true)
    setWarnings([])
    try {
      await api.patch(`/admin/media/${mediaId}/metadata`, {
        title: form.title,
        overview: form.overview,
        release_date: form.date,
        duration_minutes: form.minutes ? Number(form.minutes) : undefined,
        rating_average: form.rating ? Number(form.rating) : undefined,
        album_artist: audio ? form.artist : undefined,
        book_series: audiobook ? form.bookSeries : undefined,
        narrator: audiobook ? form.narrator : undefined,
        book_number: audiobook ? Number(form.bookNumber || 0) : undefined,
        genres,
        lockdata: lock,
      })
      toast.successMessage(t('mediaMetadata.metadataSaved'))
      await reloadForm()
      onUpdated?.()
    } catch (err) {
      toast.errorMessage(getApiErrorMessage(err, t('common.saveFailed')))
    } finally {
      setSaving(false)
    }
  }

  const bind = (key: keyof Form) => ({
    value: form[key],
    onChange: (event: { target: { value: string } }) => setForm((now) => ({ ...now, [key]: event.target.value })),
  })

  const ids = media ? knownIds(media, data?.provider_ids, data?.matched_provider) : []
  const episodeFiles = (data?.seasons ?? []).reduce((sum, season) => sum + (season.episodes ?? []).filter((episode) => episode.media_file_id || episode.file).length, 0)
  const LockIcon = lock ? FiLock : FiUnlock

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('metadataEditor.title')}
      size="xl"
      footer={
        media && (
          <div className="flex w-full flex-wrap items-center justify-end gap-x-4 gap-y-3">
            <CheckboxField
              control="switch"
              className="mr-auto max-sm:w-full"
              checked={lock}
              onChange={(e) => setLock(e.target.checked)}
              label={<span className="flex items-center gap-2"><LockIcon className="h-4 w-4 shrink-0 text-ink-60" />{t(lockLabel(lock, Boolean(media.metadata_locked)))}</span>}
            />
            <Button variant="ghost" onClick={onClose}>{t('common.cancel')}</Button>
            <Button variant="primary" onClick={() => void save()} loading={saving} disabled={!form.title.trim()}>{t('common.save')}</Button>
          </div>
        )
      }
    >
      {loadError && <Alert tone="danger">{loadError}</Alert>}
      {!media && !loadError && <div className="h-80 rounded-control bg-fill animate-pulse" />}
      {media && (
        <div className="grid grid-cols-1 gap-8 md:grid-cols-[13rem_minmax(0,1fr)]">
          <div className="grid grid-cols-[2fr_3fr] content-start gap-5 max-md:order-1 md:grid-cols-1">
            <Picture label={t('metadataEditor.poster')} onChange={() => setPicture('poster')}>
              <MediaCover src={media.poster_url} updatedAt={media.updated_at} alt="" aspect={audio ? 'square' : 'poster'} className="w-full rounded-control" />
            </Picture>
            <Picture label={t('metadataEditor.backdrop')} onChange={() => setPicture('backdrop')}>
              {media.backdrop_url ? (
                // eslint-disable-next-line @next/next/no-img-element -- token-authed asset URL
                <img src={resolveAssetUrl(media.backdrop_url, undefined, media.updated_at, 480)} alt="" className="aspect-video w-full rounded-control bg-surface-2 object-cover" />
              ) : (
                <div className="aspect-video w-full rounded-control bg-surface-2" />
              )}
            </Picture>
          </div>

          <div className="min-w-0 space-y-6 max-md:contents">
            {warnings.length > 0 && (
              <Alert tone="warning" className="space-y-1">
                <p className="font-semibold">{t('mediaMetadata.updatedWithWarnings')}</p>
                {warnings.map((warning) => <p key={warning}>{warning}</p>)}
              </Alert>
            )}

            {!data.from_plugin && (
              <div className="rounded-control bg-fill px-4 py-3">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <div className="min-w-40 flex-1">
                    <p className="text-sm font-medium">{ids.length > 0 ? t('mediaMetadata.matchedTo', { id: ids[0] }) : t('metadataReview.statusUnmatched')}</p>
                    {(ids.length > 1 || media.certification) && (
                      <p className="caption">{[...ids.slice(1), media.certification].filter(Boolean).join(', ')}</p>
                    )}
                  </div>
                  {documentary && (
                    <Button size="sm" variant="ghost" onClick={() => void reclassify()} loading={reclassifying}>
                      {t(mediaType === 'documentary_series' ? 'metadataReview.treatAsMovie' : 'metadataReview.treatAsSeries')}
                    </Button>
                  )}
                  <Button size="sm" aria-expanded={matching} onClick={() => setMatching((now) => !now)}>
                    <FiSearch />
                    {t(matching ? 'mediaMetadata.closeSearch' : 'mediaMetadata.searchOther')}
                  </Button>
                </div>
                {matching && (
                  <div className="mt-4">
                    <MatchSearch
                      target={{
                        mediaId,
                        mediaType,
                        ...(sourceTitle ? { title: sourceTitle, year: asText(sourceYear) } : searchTerms(media.title ?? '', media.release_date)),
                        artist: searchArtist(media.album_artist),
                        locked: Boolean(media.metadata_locked),
                      }}
                      lock={lock}
                      onApplied={(messages) => void applied(messages)}
                    />
                  </div>
                )}
              </div>
            )}

            <div className="space-y-4">
              <Field label={t('metadataEditor.fieldTitle')}><Input {...bind('title')} /></Field>
              <Field label={t('metadataEditor.fieldOverview')}><Textarea {...bind('overview')} rows={5} /></Field>
              <Field as="div" label={t('metadataEditor.fieldGenres')}>
                <GenreEditor value={genres} onChange={setGenres} choices={data.genre_choices ?? null} suggestions={genreSuggestions} />
              </Field>
              {audio && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={t('metadataEditor.fieldArtist')}><Input {...bind('artist')} /></Field>
                  {audiobook && (
                    <>
                      <Field label={t('audiobooks.series')}><Input {...bind('bookSeries')} /></Field>
                      <Field label={t('metadataEditor.fieldNarrator')}><Input {...bind('narrator')} /></Field>
                      <Field label={t('mediaMetadata.bookNumber')}><Input type="number" step="0.5" min="0" {...bind('bookNumber')} /></Field>
                    </>
                  )}
                </div>
              )}
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label={t('common.releaseDate')}><Input type="date" {...bind('date')} /></Field>
                <Field label={t(audio ? 'mediaMetadata.durationMin' : 'mediaMetadata.runtimeMin')}><Input type="number" {...bind('minutes')} /></Field>
                <Field label={t('mediaMetadata.rating')}><Input type="number" step="0.1" min="0" max="10" {...bind('rating')} /></Field>
              </div>
            </div>

            <div className="min-w-0 space-y-6 max-md:order-2">
              {isSeriesType(mediaType) && <IntroSeasons mediaId={mediaId} newestFirst={data.newest_first} />}
              <MediaFiles files={data.files ?? []} rootPath={data.root_path} episodeFiles={episodeFiles} lyrics={mediaType === 'music'} onChanged={async () => void (await reload())} />
            </div>
          </div>
        </div>
      )}

      {picture && media && (
        <PictureDialog
          mediaId={mediaId}
          type={picture}
          square={audio}
          removable={Boolean(picture === 'poster' ? media.poster_url : media.backdrop_url)}
          needsMatch={!audio && !data.from_plugin && !media.tmdb_id}
          onClose={() => setPicture(null)}
          onChanged={(messages) => void pictureChanged(messages)}
        />
      )}
    </Dialog>
  )
}
