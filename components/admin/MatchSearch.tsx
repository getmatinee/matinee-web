// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Searches the metadata services for a title while the admin types and applies the picked match

'use client'

import { useEffect, useRef, useState } from 'react'
import { FiCheck } from 'react-icons/fi'
import { api } from '@/lib/api'
import { getApiErrorMessage } from '@/lib/apiError'
import { cn } from '@/lib/cn'
import { releaseYear } from '@/lib/format'
import { useTranslation } from '@/lib/i18n'
import { matchProviders, providerName } from '@/lib/matchProviders'
import { isAudioType } from '@/lib/mediaTypes'
import { useToast } from '@/lib/useToast'
import { useConfirm } from '@/contexts/ConfirmContext'
import MediaCover from '@/components/media/MediaCover'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Input, Select } from '@/components/ui/Input'

interface Match {
  id: string
  title: string
  artist?: string
  overview?: string
  release_date?: string
  poster_url?: string
  series?: string
  series_sequence?: string
}

const TYPING_PAUSE_MS = 400

export interface MatchTarget {
  mediaId: string
  mediaType: string
  title: string
  year: string
  artist: string
  locked: boolean
}

// The fields start from target once, so a new target needs a new key
export function MatchSearch({ target, lock = true, onApplied }: { target: MatchTarget; lock?: boolean; onApplied: (warnings: string[]) => void }) {
  const { t } = useTranslation()
  const confirm = useConfirm()
  const toast = useToast()
  const { mediaId, mediaType } = target
  const audio = isAudioType(mediaType)
  const [plugins, setPlugins] = useState<string[]>([])
  const [query, setQuery] = useState(target.title)
  const [year, setYear] = useState(target.year)
  const [artist, setArtist] = useState(target.artist)
  const providers = matchProviders(mediaType, plugins)
  const [provider, setProvider] = useState(providers[0])
  const [found, setFound] = useState<{ provider: string; matches: Match[] } | null>(null)
  const [searching, setSearching] = useState(true)
  const [error, setError] = useState('')
  const [applying, setApplying] = useState<string | null>(null)
  const typing = useRef(false)

  useEffect(() => {
    if (audio) return
    let alive = true
    api.get('/admin/plugins/extensions').then(({ data }) => alive && setPlugins(data.metadata_providers || [])).catch(() => {})
    return () => { alive = false }
  }, [audio])

  useEffect(() => {
    const controller = new AbortController()
    setError('')
    if (!query.trim()) {
      setFound({ provider, matches: [] })
      setSearching(false)
      return
    }
    setSearching(true)
    const search = async () => {
      try {
        const { data } = await api.get(`/admin/media/${mediaId}/search`, {
          params: { q: query, artist: audio ? artist || undefined : undefined, year: year || undefined, provider },
          signal: controller.signal,
        })
        if (!controller.signal.aborted) setFound({ provider, matches: data.results || [] })
      } catch (err) {
        if (controller.signal.aborted) return
        setFound({ provider, matches: [] })
        setError(getApiErrorMessage(err, t('metadataEditor.searchFailed')))
      } finally {
        if (!controller.signal.aborted) setSearching(false)
      }
    }
    const timer = setTimeout(() => void search(), typing.current ? TYPING_PAUSE_MS : 0)
    typing.current = true
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [mediaId, audio, query, artist, year, provider, t])

  // An id only means something to the service that returned it, so the match keeps the one it came from
  const apply = async (match: Match, from: string) => {
    if (target.locked && !(await confirm({ title: t('mediaMetadata.lockedConfirm'), message: t('mediaMetadata.lockedConfirmHint'), tone: 'danger' }))) return
    setApplying(match.id)
    try {
      const { data } = await api.post(`/admin/media/${mediaId}/identify`, { provider: from, external_id: match.id, lockdata: lock })
      const warnings: string[] = data?.warnings || []
      if (warnings.length > 0) toast.warningMessage(t('mediaMetadata.metadataWarningMsg', { warning: warnings[0] }))
      else toast.success('metadataEditor.matchApplied')
      onApplied(warnings)
    } catch (err) {
      toast.errorMessage(getApiErrorMessage(err, t('metadataEditor.matchFailed')))
    } finally {
      setApplying(null)
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {audio && (
          <Input
            value={artist}
            onChange={(e) => setArtist(e.target.value)}
            placeholder={t('mediaMetadata.artistPlaceholder')}
            aria-label={t('mediaMetadata.artistPlaceholder')}
            fullWidth={false}
            className="min-w-32 flex-1"
          />
        )}
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t(audio ? 'mediaMetadata.albumPlaceholder' : 'metadataEditor.fieldTitle')}
          aria-label={t(audio ? 'mediaMetadata.albumPlaceholder' : 'metadataEditor.fieldTitle')}
          fullWidth={false}
          className="min-w-40 flex-[2]"
        />
        <Input
          value={year}
          onChange={(e) => setYear(e.target.value)}
          inputMode="numeric"
          placeholder={t('metadataEditor.yearPlaceholder')}
          aria-label={t('metadataEditor.yearPlaceholder')}
          fullWidth={false}
          className="w-20"
        />
        <Select value={provider} onChange={(e) => setProvider(e.target.value)} aria-label={t('common.metadataProviders')} fullWidth={false}>
          {providers.map((id) => <option key={id} value={id}>{plugins.includes(id) ? `${id} (Plugin)` : providerName(id)}</option>)}
        </Select>
      </div>
      {error && <Alert tone="danger">{error}</Alert>}
      {found === null && <div className="h-28 rounded-control bg-fill animate-pulse" />}
      {found?.matches.length === 0 && !error && !searching && <p className="body-secondary">{t('metadataEditor.noResults')}</p>}
      <ul className={cn('-mx-3 transition-opacity', searching && 'opacity-50')}>
        {found?.matches.map((match, i) => (
          <li key={match.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-control px-3 py-3 hover:bg-fill">
            <MediaCover
              src={match.poster_url}
              alt=""
              aspect={audio ? 'square' : 'poster'}
              width={64}
              height={audio ? 64 : 96}
              className="shrink-0 self-start rounded"
            />
            <div className="min-w-0 flex-1 self-start">
              <p className="break-words font-semibold">
                {match.title}
                {match.release_date && <span className="font-normal text-ink-60"> {releaseYear(match.release_date)}</span>}
              </p>
              {match.artist && <p className="body-secondary">{match.artist}</p>}
              {match.series && <p className="caption">{[match.series_sequence && `#${match.series_sequence}`, match.series].filter(Boolean).join(' ')}</p>}
              {match.overview && <p className="caption mt-1 line-clamp-3">{match.overview}</p>}
            </div>
            <Button
              size="sm"
              variant={i === 0 ? 'primary' : 'secondary'}
              className="max-sm:w-full"
              onClick={() => void apply(match, found.provider)}
              disabled={applying !== null}
              loading={applying === match.id}
            >
              <FiCheck />
              {t('metadataEditor.applyMatch')}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  )
}
