// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Persistent bottom music player bar. On phones it is one compact row that expands the now-playing view, from sm up the cover links to the album
'use client'

import { useEffect, useRef } from 'react'
import { FiChevronUp, FiX } from 'react-icons/fi'
import Image from 'next/image'
import Link from 'next/link'
import { mediaDetailPath } from '@/lib/mediaRoutes'
import { useTranslation } from '@/lib/i18n'
import { type RepeatMode } from '@/lib/queueAdvance'
import type { CoverSource } from '@/lib/usePlayerCovers'
import AddToPlaylistButton from '@/components/media/AddToPlaylistButton'
import CoverPlaceholder from '@/components/media/CoverPlaceholder'
import FavoriteTrackButton from '@/components/media/FavoriteTrackButton'
import { PlayPauseButton, SeekRow, SkipButton, TransportCluster, VolumeBlock } from '@/components/player/PlayerControls'
import { IconButton } from '@/components/ui/Button'
import type { MusicTrack, ShuffleMode } from '@/contexts/MusicPlayerContext'

export interface MusicPlayerBarProps {
  track: MusicTrack
  cover: CoverSource
  isPlaying: boolean
  currentTime: number
  duration: number
  volume: number
  isMuted: boolean
  shuffleMode: ShuffleMode
  repeatMode: RepeatMode
  bookMode: boolean
  onTogglePlay: () => void
  onNext: () => void
  onPrevious: () => void
  onCycleShuffle: () => void
  onCycleRepeat: () => void
  onSeek: (time: number) => void
  onToggleMute: () => void
  onVolumeChange: (volume: number) => void
  onExpand: () => void
  onClose: () => void
}

export default function MusicPlayerBar({
  track,
  cover,
  isPlaying,
  currentTime,
  duration,
  volume,
  isMuted,
  shuffleMode,
  repeatMode,
  bookMode,
  onTogglePlay,
  onNext,
  onPrevious,
  onCycleShuffle,
  onCycleRepeat,
  onSeek,
  onToggleMute,
  onVolumeChange,
  onExpand,
  onClose,
}: MusicPlayerBarProps) {
  const { t } = useTranslation()
  const barRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const el = barRef.current
    if (!el) return
    const apply = () =>
      document.documentElement.style.setProperty('--player-bar-height', `${el.offsetHeight}px`)
    apply()
    const observer = new ResizeObserver(apply)
    observer.observe(el)
    return () => {
      observer.disconnect()
      document.documentElement.style.removeProperty('--player-bar-height')
    }
  }, [])

  const title = bookMode ? track.albumTitle : track.trackTitle
  const subtitle = bookMode ? track.trackTitle : track.albumTitle
  const progress = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0

  return (
    <div
      ref={barRef}
      className="fixed bottom-0 left-0 right-0 z-40 px-safe pb-safe border-t border-line bg-background-scrim-95 backdrop-blur-md"
    >
      <div className="sm:hidden relative">
        <div aria-hidden className="absolute inset-x-0 top-0 h-0.5 bg-fill-2">
          <div className="h-full bg-primary-500" style={{ width: `${progress}%` }} />
        </div>
        <div className="flex h-18 items-center gap-2 pl-3 pr-2">
          <button
            type="button"
            onClick={onExpand}
            className="flex flex-1 items-center gap-3 min-w-0 text-left"
            title={t('player.expand')}
          >
            <span className="relative w-12 h-12 rounded-md overflow-hidden bg-surface-2 shrink-0">
              <BarCover cover={cover} />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-medium truncate">{title}</span>
              <span className="block caption truncate">{subtitle}</span>
            </span>
          </button>
          <PlayPauseButton isPlaying={isPlaying} onTogglePlay={onTogglePlay} />
          <SkipButton direction="next" onClick={onNext} />
        </div>
      </div>
      <div className="hidden sm:block mx-auto px-4 pt-2">
        <SeekRow currentTime={currentTime} duration={duration} onSeek={onSeek} />
      </div>
      <div className="hidden sm:grid grid-cols-[1fr_auto_1fr] items-center gap-4 px-4 py-3 mx-auto">
        <div className="flex items-center gap-1 min-w-0">
          <Link
            href={mediaDetailPath(track.mediaType ?? 'music', track.albumId)}
            className="group flex items-center gap-3 min-w-0"
          >
            <div className="relative w-12 h-12 rounded-md overflow-hidden bg-surface-2 shrink-0">
              <BarCover cover={cover} />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium truncate">{title}</p>
              <p className="caption truncate group-hover:text-primary-300 transition">
                {subtitle}
              </p>
            </div>
          </Link>
        </div>

        <TransportCluster
          variant="bar"
          isPlaying={isPlaying}
          shuffleMode={shuffleMode}
          repeatMode={repeatMode}
          showModes={!bookMode}
          onTogglePlay={onTogglePlay}
          onNext={onNext}
          onPrevious={onPrevious}
          onCycleShuffle={onCycleShuffle}
          onCycleRepeat={onCycleRepeat}
        />

        <div className="flex items-center gap-1 justify-end">
          {!bookMode && (
            <FavoriteTrackButton mediaFileId={track.mediaFileId} className="text-ink-60! hover:text-white!" />
          )}
          {!bookMode && (
            <AddToPlaylistButton
              mediaFileId={track.mediaFileId}
              title={t('player.addToPlaylist')}
              className="text-ink-60! hover:text-white!"
            />
          )}
          <VolumeBlock
            variant="bar"
            volume={volume}
            isMuted={isMuted}
            onToggleMute={onToggleMute}
            onVolumeChange={onVolumeChange}
          />
          <IconButton
            variant="ghost"
            onClick={onExpand}
            title={t('player.expand')}
            className="shrink-0 text-ink-50! hover:text-white!"
          >
            <FiChevronUp className="w-4 h-4" />
          </IconButton>
          <IconButton
            variant="ghost"
            onClick={onClose}
            title={t('player.closePlayer')}
            className="shrink-0 text-ink-50! hover:text-white!"
          >
            <FiX className="w-4 h-4" />
          </IconButton>
        </div>
      </div>
    </div>
  )
}

function BarCover({ cover }: { cover: CoverSource }) {
  if (!cover.src) return <CoverPlaceholder />
  return (
    <Image
      src={cover.src}
      alt=""
      width={48}
      height={48}
      className="w-full h-full object-cover"
      onError={cover.onError}
      unoptimized
    />
  )
}
