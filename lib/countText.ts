// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Counts of titles, episodes, tracks and the like, singular at exactly one

type Translate = (key: string, vars?: Record<string, string>) => string

const texts = {
  movies: ['mediaType.moviesCountOne', 'mediaType.moviesCount'],
  series: ['mediaType.seriesCountOne', 'mediaType.seriesCount'],
  documentaries: ['mediaType.documentariesCountOne', 'mediaType.documentariesCount'],
  videos: ['mediaType.videosCountOne', 'mediaType.videosCount'],
  episodes: ['seriesDetail.episodesCountOne', 'seriesDetail.episodesCount'],
  seasons: ['seriesDetail.seasonsCountOne', 'seriesDetail.seasonsCount'],
  years: ['seriesDetail.yearsCountOne', 'seriesDetail.yearsCount'],
  tracks: ['playlists.trackCountOne', 'playlists.trackCount'],
  titles: ['personDetail.titlesCountOne', 'personDetail.titlesCount'],
  albums: ['artists.albumsCountOne', 'artists.albumsCount'],
  artists: ['artists.countOne', 'artists.count'],
  items: ['watchlist.itemCountOne', 'watchlist.itemCount'],
  chapters: ['audiobook.chaptersCountOne', 'audiobook.chaptersCount'],
  books: ['audiobooks.bookCountOne', 'audiobooks.bookCount'],
} as const

export type CountedNoun = keyof typeof texts

// With a locale the number gets the thousands separator of the language
export function countText(t: Translate, noun: CountedNoun, count: number, locale?: string): string {
  const [one, many] = texts[noun]
  return count === 1 ? t(one) : t(many, { count: locale ? new Intl.NumberFormat(locale).format(count) : String(count) })
}
