// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Which services can identify a title, how they are called and what a title is known as

import { releaseYear } from '@/lib/format'

const NAMES: Record<string, string> = {
  tmdb: 'TMDB',
  tvdb: 'TVDB',
  omdb: 'OMDb',
  imdb: 'IMDb',
  musicbrainz: 'MusicBrainz',
  audiodb: 'TheAudioDB',
  discogs: 'Discogs',
  audible: 'Audible',
  storytel: 'Storytel',
}

export function providerName(token: string): string {
  return NAMES[token] ?? token
}

// The first one is the default of the search
export function matchProviders(mediaType: string, plugins: string[]): string[] {
  if (mediaType === 'audiobook') return ['audible', 'storytel', 'musicbrainz']
  if (mediaType === 'music') return ['musicbrainz', 'audiodb', 'discogs']
  return ['tmdb', mediaType === 'tv_series' || mediaType === 'documentary_series' ? 'tvdb' : 'omdb', ...plugins]
}

interface KnownIds {
  tmdb_id?: number | null
  tvdb_id?: number | null
  imdb_id?: string | null
}

// The service that matched the title leads, as "TMDB 45745"
export function knownIds(media: KnownIds, others: Record<string, unknown> | undefined, matchedBy: string | undefined): string[] {
  const ids = Object.entries({ tmdb: media.tmdb_id, tvdb: media.tvdb_id, imdb: media.imdb_id, ...others }).filter(([, id]) => id)
  return ids
    .sort(([a], [b]) => Number(b === matchedBy) - Number(a === matchedBy))
    .map(([token, id]) => `${providerName(token)} ${id}`)
}

// An unmatched title is still the name of its file, whose year finds nothing as a part of the title
export function searchTerms(title: string, releaseDate: string | null | undefined): { title: string; year: string } {
  const named = title.match(/^(.+?)\s*\(((?:19|20)\d{2})\)$/)
  const year = releaseYear(releaseDate)
  return named ? { title: named[1], year: year || named[2] } : { title, year }
}

// Compilations list every singer, while the services file them under one name
export function searchArtist(albumArtist: string | null | undefined): string {
  const artist = albumArtist ?? ''
  return artist.split(', ').length >= 4 ? 'Various Artists' : artist
}
