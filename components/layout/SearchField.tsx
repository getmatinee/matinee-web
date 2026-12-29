// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Top-bar search input with a debounced suggestion dropdown

'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { SearchBox } from '@/components/ui/SearchBox'
import { RetryAlert } from '@/components/ui/Alert'
import MediaCover from '@/components/media/MediaCover'
import { popoverFooterClass, popoverPanelClass, popoverRowClass } from '@/components/ui/Popover'
import { EMPTY_SEARCH, searchLibrary } from '@/lib/search'
import { useDebouncedSearch } from '@/lib/useDebouncedSearch'
import { cn } from '@/lib/cn'
import { useTranslation } from '@/lib/i18n'
import { artistPath, episodePath, mediaDetailPath, personDetailPath } from '@/lib/mediaRoutes'
import { mediaTypeLabelKey } from '@/lib/mediaTypes'
import { episodeName } from '@/lib/episodeTitle'
import { coverAspect } from '@/lib/posterLayout'

const SUGGEST_MIN_CHARS = 3
const SUGGEST_DEBOUNCE_MS = 300
const SUGGEST_LIMIT = 8
const SUGGEST_EXTRA_LIMIT = 3

const COVER_SIZES = {
  poster: { width: 40, height: 60 },
  square: { width: 44, height: 44 },
  circle: { width: 44, height: 44 },
  wide: { width: 64, height: 36 },
}

interface SearchFieldProps {
  onActiveChange?: (active: boolean) => void
}

export default function SearchField({ onActiveChange }: SearchFieldProps) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const { results: found, loading: suggestLoading, failed, retry } = useDebouncedSearch(query, {
    search: async (term) => {
      const next = await searchLibrary(term, { limit: SUGGEST_LIMIT })
      return {
        media: next.media,
        episodes: next.episodes.slice(0, SUGGEST_EXTRA_LIMIT),
        people: next.people.slice(0, SUGGEST_EXTRA_LIMIT),
        artists: next.artists.slice(0, SUGGEST_EXTRA_LIMIT),
        tracks: next.tracks.slice(0, SUGGEST_EXTRA_LIMIT),
      }
    },
    empty: EMPTY_SEARCH,
    minChars: SUGGEST_MIN_CHARS,
    debounceMs: SUGGEST_DEBOUNCE_MS,
  })
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (pathname === '/search') {
      setQuery(searchParams.get('q') ?? '')
    }
  }, [pathname, searchParams])

  // The field takes the focus first, since a focused suggestion is gone once the list closes
  const closeDropdown = () => {
    inputRef.current?.focus()
    setDropdownOpen(false)
  }

  const navigateToSearch = (term: string) => {
    const trimmed = term.trim()
    if (!trimmed) return
    closeDropdown()
    router.push(`/search?q=${encodeURIComponent(trimmed)}`)
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    navigateToSearch(query)
  }

  const handleFocus = () => {
    if (blurTimer.current) clearTimeout(blurTimer.current)
    onActiveChange?.(true)
    if (query.trim().length >= SUGGEST_MIN_CHARS) {
      setDropdownOpen(true)
    }
  }

  const handleBlur = (e: React.FocusEvent<HTMLDivElement>) => {
    if (e.currentTarget.contains(e.relatedTarget)) return
    blurTimer.current = setTimeout(() => {
      setDropdownOpen(false)
      onActiveChange?.(false)
    }, 150)
  }

  const handleChange = (value: string) => {
    setQuery(value)
    setDropdownOpen(value.trim().length >= SUGGEST_MIN_CHARS)
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') closeDropdown()
  }

  const showDropdown =
    dropdownOpen && query.trim().length >= SUGGEST_MIN_CHARS

  const extraRows = [
    ...found.episodes.map((episode) => ({
      key: `episode-${episode.id}`,
      href: episodePath(episode.media_type, episode.media_id, episode.id),
      image: episode.still_url || episode.poster_url,
      title: episodeName(episode.episode_title) ?? episode.title,
      caption: episode.title,
      shape: 'wide' as const,
    })),
    ...found.people.map((p) => ({
      key: `person-${p.id}`,
      href: personDetailPath(p.id),
      image: p.profile_url,
      title: p.name,
      caption: t('search.sectionActors'),
      shape: 'circle' as const,
    })),
    ...found.artists.map((a) => ({
      key: `artist-${a.name}`,
      href: artistPath(a.name),
      image: a.poster_url,
      title: a.name,
      caption: t('mediaType.artists'),
      shape: 'circle' as const,
    })),
    ...found.tracks.map((track) => ({
      key: `track-${track.media_file_id}`,
      href: mediaDetailPath('music', track.album_id),
      image: track.poster_url,
      title: track.track_title,
      caption: t('mediaType.tracks'),
      shape: 'square' as const,
    })),
  ]

  const rows = [
    ...found.media.map((item) => ({
      key: item.id,
      href: mediaDetailPath(item.media_type, item.id),
      image: item.poster_url,
      title: item.title,
      caption: t(mediaTypeLabelKey(item.media_type)),
      shape: coverAspect(item),
    })),
    ...extraRows,
  ]

  return (
    <div className="flex h-full max-w-2xl min-w-0 flex-1 items-center sm:relative" onFocus={handleFocus} onBlur={handleBlur} onKeyDown={handleKeyDown}>
      <form onSubmit={handleSubmit} className="w-full">
        <SearchBox
          ref={inputRef}
          name="q"
          value={query}
          onChange={(e) => handleChange(e.target.value)}
          placeholder={t('topbar.searchPlaceholder')}
          aria-label={t('search.suggestions')}
          aria-autocomplete="list"
          clearLabel={t('common.clear')}
          onClear={() => {
            handleChange('')
            inputRef.current?.focus()
          }}
        />
      </form>

      {showDropdown && (
        <div role="listbox" aria-label={t('search.suggestions')} className={popoverPanelClass}>
          {suggestLoading ? (
            <div className="px-4 py-4 body-secondary">{t('search.searching')}</div>
          ) : failed ? (
            <div className="p-4" onMouseDown={(event) => event.preventDefault()}>
              <RetryAlert retryLabel={t('common.retry')} onRetry={retry}>{t('search.loadFailed')}</RetryAlert>
            </div>
          ) : rows.length > 0 ? (
            <>
              <ul className="max-h-[27rem] min-h-0 overflow-y-auto py-1.5">
                {rows.map((row) => (
                  <li key={row.key}>
                    <Link href={row.href} onMouseDown={(e) => e.preventDefault()} onClick={closeDropdown} className={popoverRowClass}>
                      <span className="flex w-16 shrink-0 justify-center">
                        <MediaCover
                          src={row.image}
                          alt={row.title}
                          aspect={row.shape === 'wide' ? 'square' : row.shape}
                          width={COVER_SIZES[row.shape].width}
                          height={COVER_SIZES[row.shape].height}
                          className={row.shape === 'circle' ? '' : 'rounded-control'}
                        />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{row.title}</span>
                        <span className="caption block truncate">{row.caption}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => navigateToSearch(query)} className={cn(popoverFooterClass, 'text-left text-sm font-medium text-ink-80')}>
                {t('search.viewAll')}
              </button>
            </>
          ) : (
            <div className="px-4 py-4 body-secondary">
              {t('search.noResults', { query: query.trim() })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
