// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Global search results in a MediaGrid per type, plus episode, people, artist and track sections

'use client'

import { Suspense, useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { FiPlay } from 'react-icons/fi'
import MediaGrid from '@/components/MediaGrid'
import ArtistCard from '@/components/music/ArtistCard'
import AddToPlaylistButton from '@/components/media/AddToPlaylistButton'
import EpisodeCard from '@/components/media/EpisodeCard'
import FavoriteTrackButton from '@/components/media/FavoriteTrackButton'
import TrackRow from '@/components/media/TrackRow'
import { resolveAssetUrl } from '@/lib/api'
import { EMPTY_SEARCH, hasMoreSearchResults, searchLibrary, type SearchEpisode, type SearchTitle } from '@/lib/search'
import { mediaDetailPath, personDetailPath } from '@/lib/mediaRoutes'
import { mediaTypeLabelKey } from '@/lib/mediaTypes'
import { formatEpisodeTitle } from '@/lib/episodeTitle'
import { coverAspect } from '@/lib/posterLayout'
import { rawTrackToMusicTrack } from '@/lib/musicTracks'
import { withPlaybackSummaries } from '@/lib/playbackSummary'
import { DisplayTitle, SectionHeading } from '@/components/ui/Typography'
import { RetryAlert } from '@/components/ui/Alert'
import { EmptyState } from '@/components/ui/EmptyState'
import { Spinner } from '@/components/ui/Spinner'
import { useDebouncedSearch } from '@/lib/useDebouncedSearch'
import { useMusicPlayerOptional } from '@/contexts/MusicPlayerContext'
import { useTranslation } from '@/lib/i18n'
import { usePageTitle } from '@/lib/usePageTitle'

const VideoPlayerModal = dynamic(() => import('@/components/player/VideoPlayerModal'), { ssr: false })

const SEARCH_GROUPS = ['movie', 'tv_series', 'documentary', 'music', 'audiobook']

function SearchPageContent() {
  const searchParams = useSearchParams()
  const { t } = useTranslation()
  const musicPlayer = useMusicPlayerOptional()
  const query = searchParams.get('q')?.trim() || ''
  usePageTitle(query && t('search.resultsFor', { query }))
  const router = useRouter()
  const [playing, setPlaying] = useState<SearchEpisode | null>(null)
  const { results: found, loading, failed, searched, retry } = useDebouncedSearch(query, {
    search: async (term) => {
      const results = await searchLibrary(term, { limit: 100 })
      return { ...results, media: await withPlaybackSummaries(results.media) }
    },
    empty: EMPTY_SEARCH,
    minChars: 1,
    debounceMs: 0,
  })

  const groupedResults = useMemo(() => {
    const byType = new Map<string, SearchTitle[]>()
    for (const item of found.media) {
      let type = item.media_type
      if (type === 'documentary_series') type = 'documentary'
      const list = byType.get(type) || []
      list.push(item)
      byType.set(type, list)
    }
    return SEARCH_GROUPS.map((type) => ({ type, items: byType.get(type) || [] })).filter((group) => group.items.length > 0)
  }, [found.media])

  const hasResults =
    groupedResults.length > 0 ||
    found.episodes.length > 0 ||
    found.artists.length > 0 ||
    found.tracks.length > 0 ||
    found.people.length > 0

  if (!query) {
    return (
      <EmptyState>{t('search.prompt')}</EmptyState>
    )
  }

  return (
    <div className="space-y-8 pb-24">
      <header>
        <DisplayTitle className="max-w-full break-words">{t(!loading && searched && !failed && !hasResults ? 'search.noResults' : 'search.resultsFor', { query })}</DisplayTitle>
        {!loading && searched && !failed && hasResults && hasMoreSearchResults(found) && (
          <p className="body-secondary mt-1" role="status">{t('search.limitedResults')}</p>
        )}
      </header>

      {loading || !searched ? (
        <EmptyState icon={<Spinner size="md" />}>{t('search.searching')}</EmptyState>
      ) : failed ? (
        <RetryAlert retryLabel={t('common.retry')} onRetry={retry}>
          {t('search.loadFailed')}
        </RetryAlert>
      ) : hasResults ? (
        <div className="space-y-8">
          {groupedResults.map((group) => (
            <section key={group.type}>
              <SectionHeading className="mb-4">{t(mediaTypeLabelKey(group.type))}</SectionHeading>
              <MediaGrid media={group.items} aspectRatio={group.items.every((item) => coverAspect(item) === 'square') ? 'square' : 'poster'} />
            </section>
          ))}

          {found.episodes.length > 0 && (
            <section>
              <SectionHeading className="mb-4">{t('mediaType.episodes')}</SectionHeading>
              <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-[repeat(auto-fill,minmax(15rem,1fr))]">
                {found.episodes.map((episode) => (
                  <EpisodeCard key={episode.id} episode={episode} onPlay={() => setPlaying(episode)} />
                ))}
              </div>
            </section>
          )}

          {found.people.length > 0 && (
            <section>
              <SectionHeading className="mb-4">{t('search.sectionActors')}</SectionHeading>
              <div className="flex flex-wrap gap-6">
                {found.people.map((person) => {
                  const photo = person.profile_url
                    ? resolveAssetUrl(person.profile_url, undefined, undefined, 160)
                    : undefined
                  return (
                    <Link
                      key={person.id}
                      href={personDetailPath(person.id)}
                      className="w-24 text-center group"
                    >
                      <span className="block w-24 h-24 rounded-full overflow-hidden bg-surface-2 mx-auto">
                        {photo ? (
                          <Image
                            src={photo}
                            alt={person.name}
                            width={96}
                            height={96}
                            className="w-full h-full object-cover group-hover:scale-105 transition"
                            unoptimized
                          />
                        ) : (
                          <span className="w-full h-full flex items-center justify-center text-ink-30 text-2xl">
                            {person.name.slice(0, 1)}
                          </span>
                        )}
                      </span>
                      <span className="mt-2 block text-sm text-ink-80 truncate group-hover:text-primary-300 transition">
                        {person.name}
                      </span>
                    </Link>
                  )
                })}
              </div>
            </section>
          )}

          {found.artists.length > 0 && (
            <section>
              <SectionHeading className="mb-4">{t('mediaType.artists')}</SectionHeading>
              <div className="flex flex-wrap gap-6">
                {found.artists.map((a) => (
                  <ArtistCard
                    key={a.name}
                    name={a.name}
                    posterUrl={a.poster_url}
                    albumCount={a.album_count}
                  />
                ))}
              </div>
            </section>
          )}

          {found.tracks.length > 0 && (
            <section>
              <SectionHeading className="mb-4">{t('mediaType.tracks')}</SectionHeading>
              <ol className="divide-y divide-line-subtle">
                {found.tracks.map((raw) => (
                  <TrackRow
                    key={raw.media_file_id}
                    index={<FiPlay className="w-3.5 h-3.5" />}
                    title={raw.track_title}
                    current={musicPlayer?.currentTrack?.mediaFileId === raw.media_file_id}
                    playing={musicPlayer?.isPlaying}
                    onSelect={() => musicPlayer?.playTracks([rawTrackToMusicTrack(raw)])}
                    cover={{ src: raw.poster_url }}
                    artist={raw.artist}
                    album={raw.album_title}
                    albumHref={raw.album_id ? mediaDetailPath('music', raw.album_id) : undefined}
                    durationSeconds={raw.duration_seconds}
                    actions={
                      <>
                        <FavoriteTrackButton mediaFileId={raw.media_file_id} />
                        <AddToPlaylistButton mediaFileId={raw.media_file_id} />
                      </>
                    }
                  />
                ))}
              </ol>
            </section>
          )}
        </div>
      ) : null}

      <VideoPlayerModal
        open={playing !== null}
        onClose={() => setPlaying(null)}
        title={playing ? formatEpisodeTitle(playing.title, playing.season_number, playing.episode_number, playing.episode_title) : ''}
        seriesTitle={playing?.title}
        seriesMediaId={playing?.media_id}
        posterUrl={playing?.poster_url}
        mediaFileId={playing?.media_file_id}
        onGoToSeries={(seriesId) => router.push(mediaDetailPath('tv_series', seriesId))}
      />
    </div>
  )
}

export default function SearchPage() {
  const { t } = useTranslation()
  return (
    <Suspense fallback={<EmptyState icon={<Spinner size="md" />}>{t('common.loading')}</EmptyState>}>
      <SearchPageContent />
    </Suspense>
  )
}
