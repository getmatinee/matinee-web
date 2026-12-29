// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Metadata provider names and the order each library type consults them in, one table so a provider never reads like two

export type ProviderGroup = 'universal' | 'video' | 'music' | 'audiobooks' | 'plugins'

export interface MetadataProvider {
  id: string
  label: string
  group: ProviderGroup
}

export const METADATA_PROVIDERS: MetadataProvider[] = [
  { id: 'local', label: 'Local files', group: 'universal' },
  { id: 'tmdb', label: 'TMDB', group: 'video' },
  { id: 'tvdb', label: 'TVDB', group: 'video' },
  { id: 'omdb', label: 'OMDb', group: 'video' },
  { id: 'musicbrainz', label: 'MusicBrainz', group: 'music' },
  { id: 'audiodb', label: 'TheAudioDB', group: 'music' },
  { id: 'discogs', label: 'Discogs', group: 'music' },
  { id: 'audible', label: 'Audible', group: 'audiobooks' },
  { id: 'storytel', label: 'Storytel', group: 'audiobooks' },
]

// Rendered in this order, and plugin providers land in the last group, which has no static entries
export const PROVIDER_GROUPS: ProviderGroup[] = ['universal', 'video', 'music', 'audiobooks', 'plugins']

export const PROVIDER_GROUP_LABEL_KEYS: Record<ProviderGroup, string> = {
  universal: 'metadataSettings.groupUniversal',
  video: 'metadataSettings.groupMoviesTv',
  music: 'mediaType.music',
  audiobooks: 'mediaType.audiobooks',
  plugins: 'common.plugins',
}

// Also decides which providers the library's override list offers at all
export function defaultProviderPriority(libraryType: string): string[] {
  switch (libraryType) {
    case 'audiobooks':
      return ['local', 'audible', 'storytel', 'musicbrainz']
    case 'music':
      return ['local', 'audiodb', 'musicbrainz', 'discogs']
    case 'tv':
      return ['local', 'tvdb', 'tmdb']
    default:
      return ['local', 'tmdb', 'omdb']
  }
}

// Enabled providers of one group in the order they are asked
export function groupPriority(priority: string[], providers: MetadataProvider[], id: string): string[] {
  const group = providers.find((known) => known.id === id)?.group
  return priority.filter((other) => providers.some((known) => known.id === other && known.group === group))
}

// Puts the providers of one group in their new order into the places the group already had, so the other groups keep theirs
export function orderGroup(priority: string[], ordered: string[]): string[] {
  let next = 0
  return priority.map((id) => (ordered.includes(id) ? ordered[next++] : id))
}

export interface ProviderKeyStatus {
  requires_key: boolean
  optional?: boolean
  configured: boolean
  default_key?: boolean
}

export type KeyStatusKind = 'shared' | 'stored' | 'configured' | 'missing' | 'none'

// Optional keys are ones a provider works without but uses when present. Without the flag requires_key decides alone
export function keyStatusKind(status: ProviderKeyStatus | undefined): KeyStatusKind {
  if (!status) return 'none'
  if (status.default_key) return 'shared'
  if (status.optional) return status.configured ? 'stored' : 'none'
  if (!status.requires_key) return 'none'
  return status.configured ? 'configured' : 'missing'
}
