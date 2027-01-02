// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Full-screen now-playing sheet over the bottom bar with big art, the up-next queue, lyrics and the transport
'use client'

import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FiCheck, FiChevronDown, FiFileText, FiList, FiMoon, FiX } from 'react-icons/fi'
import Image from 'next/image'
import Link from 'next/link'
import { mediaDetailPath } from '@/lib/mediaRoutes'
import { useTranslation } from '@/lib/i18n'
import { useSheetSwipe } from '@/lib/useSheetSwipe'
import { type RepeatMode } from '@/lib/queueAdvance'
import { nextPlaybackRate } from '@/lib/playbackRate'
import AddToPlaylistButton from '@/components/media/AddToPlaylistButton'
import CoverPlaceholder from '@/components/media/CoverPlaceholder'
import FavoriteTrackButton from '@/components/media/FavoriteTrackButton'
import TrackRow from '@/components/media/TrackRow'
import { Button, IconButton } from '@/components/ui/Button'
import AnchoredMenu from '@/components/ui/AnchoredMenu'
import { MenuItem } from '@/components/ui/MenuItem'
import { useEscapeClose, useFocusTrap } from '@/components/ui/Dialog'
import { useLyrics } from '@/components/player/useLyrics'
import { holdLightSystemBarIcons } from '@/lib/native/systemBars'
import type { CoverSource } from '@/lib/usePlayerCovers'
import { activeLrcIndex } from '@/lib/lrc'
import { SeekRow, TransportCluster } from '@/components/player/PlayerControls'
import type {
  MusicTrack,
  ShuffleMode,
  SleepTimerSetting,
  SleepTimerState,
} from '@/contexts/MusicPlayerContext'

export interface NowPlayingViewProps {
  track: MusicTrack
  cover: CoverSource
  isPlaying: boolean
  currentTime: number
  duration: number
  shuffleMode: ShuffleMode
  repeatMode: RepeatMode
  bookMode: boolean
  queue: MusicTrack[]
  queueIndex: number
  expanded: boolean
  onTogglePlay: () => void
  onNext: () => void
  onPrevious: () => void
  onCycleShuffle: () => void
  onCycleRepeat: () => void
  onSeek: (time: number) => void
  onMinimize: () => void
  onClose: () => void
  onPlayQueueIndex: (index: number) => void
  playbackRate: number
  onChangePlaybackRate: (rate: number) => void
  sleepTimer: SleepTimerState | null
  onSetSleepTimer: (setting: SleepTimerSetting) => void
}

const SLEEP_MINUTE_OPTIONS = [15, 30, 45, 60]

export default function NowPlayingView({
  track,
  cover,
  isPlaying,
  currentTime,
  duration,
  shuffleMode,
  repeatMode,
  bookMode,
  queue,
  queueIndex,
  expanded,
  onTogglePlay,
  onNext,
  onPrevious,
  onCycleShuffle,
  onCycleRepeat,
  onSeek,
  onMinimize,
  onClose,
  onPlayQueueIndex,
  playbackRate,
  onChangePlaybackRate,
  sleepTimer,
  onSetSleepTimer,
}: NowPlayingViewProps) {
  const { t } = useTranslation()
  const [view, setView] = useState<'cover' | 'queue' | 'lyrics'>('cover')
  const [sleepMenuOpen, setSleepMenuOpen] = useState(false)
  const sleepButtonRef = useRef<HTMLButtonElement | null>(null)
  const swipe = useSheetSwipe(onMinimize)
  const lyrics = useLyrics(track.mediaFileId, expanded)
  const lyricsMissing = lyrics?.fileId === track.mediaFileId && lyrics.status === 'none'
  const lyricsReady = lyrics?.fileId === track.mediaFileId && lyrics.status === 'ready'

  // The lyrics button only exists for a track with lyrics, so the pane falls back to the cover when the next track has none
  useEffect(() => {
    if (lyricsMissing) setView((current) => (current === 'lyrics' ? 'cover' : current))
  }, [lyricsMissing])

  // Two-phase shown state, since the sheet must render once at translate-y-full for the first expand to animate
  const [shown, setShown] = useState(false)
  const panelRef = useRef<HTMLDivElement | null>(null)
  useFocusTrap(shown, panelRef)
  useEffect(() => {
    if (!expanded) {
      setShown(false)
      setView('cover')
      setSleepMenuOpen(false)
      return
    }
    const raf = requestAnimationFrame(() => setShown(true))
    return () => cancelAnimationFrame(raf)
  }, [expanded])

  useEscapeClose(expanded, onMinimize)
  useEffect(() => (expanded ? holdLightSystemBarIcons() : undefined), [expanded])
  const closeSleepMenu = useCallback(() => setSleepMenuOpen(false), [])

  const title = bookMode ? track.albumTitle : track.trackTitle
  const subtitle = bookMode ? track.trackTitle : track.artist
  const [sleepRemainingMinutes, setSleepRemainingMinutes] = useState<number | null>(null)
  useEffect(() => {
    if (sleepTimer?.kind !== 'minutes') {
      setSleepRemainingMinutes(null)
      return
    }
    const update = () =>
      setSleepRemainingMinutes(Math.max(1, Math.ceil((sleepTimer.endsAt - Date.now()) / 60000)))
    update()
    const id = setInterval(update, 30000)
    return () => clearInterval(id)
  }, [sleepTimer])

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal={expanded || undefined}
      aria-label={t('player.nowPlaying')}
      tabIndex={-1}
      inert={!expanded}
      aria-hidden={!shown}
      className={`theme-dark fixed inset-0 z-50 flex flex-col px-safe pt-safe pb-safe bg-background overflow-y-auto overscroll-contain ${
        shown ? 'translate-y-0' : 'translate-y-full pointer-events-none'
      }`}
      style={{
        visibility: shown ? 'visible' : 'hidden',
        transition: shown
          ? 'translate 300ms ease-out'
          : 'translate 300ms ease-out, visibility 0s linear 300ms',
      }}
    >
      {cover.src && (
        <div aria-hidden className="absolute inset-0 overflow-hidden pointer-events-none">
          <Image
            src={cover.src}
            alt=""
            fill
            onError={cover.onError}
            unoptimized
            className="object-cover scale-110 blur-2xl opacity-30"
          />
          <div className="absolute inset-0 bg-background-scrim-70" />
        </div>
      )}

      <div
        className="relative flex items-center justify-between px-6 py-3"
        onTouchStart={swipe.onTouchStart}
        onTouchMove={swipe.onTouchMove}
        onTouchEnd={swipe.onTouchEnd}
      >
        <IconButton
          variant="ghost"
          onClick={onMinimize}
          title={t('player.minimize')}
          aria-label={t('player.minimize')}
          className="-ml-2"
        >
          <FiChevronDown className="w-7 h-7" />
        </IconButton>
        <span className="caption font-medium">
          {t('player.nowPlaying')}
        </span>
        <IconButton
          variant="ghost"
          onClick={onClose}
          title={t('player.closePlayer')}
          aria-label={t('player.closePlayer')}
          className="-mr-2"
        >
          <FiX className="w-7 h-7" />
        </IconButton>
      </div>

      {view === 'queue' && (
        <div className="relative flex-1 min-h-0 flex flex-col sm:max-w-[480px] sm:mx-auto sm:w-full">
          <p className="caption font-medium px-6 pb-2">
            {t('player.upNext')}
          </p>
          <QueueList
            queue={queue}
            queueIndex={queueIndex}
            isPlaying={isPlaying}
            onPlayQueueIndex={onPlayQueueIndex}
          />
        </div>
      )}

      {view === 'lyrics' && (
        <LyricsPane
          state={lyrics}
          currentTime={currentTime}
          onSeek={onSeek}
          emptyLabel={t('player.noLyrics')}
          loadingLabel={t('common.loading')}
        />
      )}

      {view === 'cover' && (
        <div
          className="relative flex-1 min-h-32 flex items-center justify-center px-6"
          onTouchStart={swipe.onTouchStart}
          onTouchMove={swipe.onTouchMove}
          onTouchEnd={swipe.onTouchEnd}
        >
          <div className="relative h-full max-h-[min(85vw,420px)] max-w-full aspect-square rounded-card overflow-hidden shadow-2xl bg-surface-2">
            {cover.src ? (
              <Image
                src={cover.src}
                alt=""
                width={960}
                height={960}
                className="w-full h-full object-cover"
                onError={cover.onError}
                unoptimized
              />
            ) : (
              <CoverPlaceholder />
            )}
          </div>
        </div>
      )}

      <div className="relative shrink-0 px-6 pt-6 min-h-[8.125rem] sm:max-w-[480px] sm:mx-auto sm:w-full">
        <p className="text-xl leading-7 font-semibold line-clamp-2">{title}</p>
        <p className="body-secondary truncate mt-1">{subtitle}</p>
        <Link
          href={mediaDetailPath(track.mediaType ?? 'music', track.albumId)}
          onClick={onMinimize}
          className="block body-secondary truncate hover:text-primary-300 transition"
        >
          {bookMode ? (track.artist ?? track.albumTitle) : track.albumTitle}
        </Link>
      </div>

      <div className="relative shrink-0 px-6 pt-4 sm:max-w-[480px] sm:mx-auto sm:w-full">
        <SeekRow currentTime={currentTime} duration={duration} onSeek={onSeek} />
      </div>

      <TransportCluster
        variant="sheet"
        isPlaying={isPlaying}
        shuffleMode={shuffleMode}
        repeatMode={repeatMode}
        showModes={!bookMode}
        onTogglePlay={onTogglePlay}
        onNext={onNext}
        onPrevious={onPrevious}
        onCycleShuffle={onCycleShuffle}
        onCycleRepeat={onCycleRepeat}
        className="relative shrink-0 px-3 pt-3 sm:max-w-[480px] sm:mx-auto sm:w-full"
      />

      <div className="relative shrink-0 grid grid-cols-[1fr_auto_1fr] items-center px-6 py-4 sm:max-w-[480px] sm:mx-auto sm:w-full">
        <div className="-ml-2 flex items-center gap-1 justify-self-start">
          <IconButton
            variant="ghost"
            onClick={() => setView((v) => (v === 'queue' ? 'cover' : 'queue'))}
            title={t('player.upNext')}
            aria-label={t('player.upNext')}
            aria-pressed={view === 'queue'}
            className={view === 'queue' ? 'text-primary-300' : 'text-ink-60! hover:text-white!'}
          >
            <FiList className="w-5 h-5" />
          </IconButton>
        </div>

        <div className="flex items-center gap-1 justify-self-center">
          {lyricsReady && (
            <IconButton
              variant="ghost"
              onClick={() => setView((v) => (v === 'lyrics' ? 'cover' : 'lyrics'))}
              title={t('player.lyrics')}
              aria-label={t('player.lyrics')}
              aria-pressed={view === 'lyrics'}
              className={view === 'lyrics' ? 'text-primary-300' : 'text-ink-60! hover:text-white!'}
            >
              <FiFileText className="w-5 h-5" />
            </IconButton>
          )}
          {bookMode && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onChangePlaybackRate(nextPlaybackRate(playbackRate))}
              title={t('player.playbackSpeed')}
              className="border border-line-strong tabular-nums"
            >
              {playbackRate}x
            </Button>
          )}
          <div className="relative">
            <IconButton
              ref={sleepButtonRef}
              onClick={() => setSleepMenuOpen((v) => !v)}
              title={t('player.sleepTimer')}
              aria-label={t('player.sleepTimer')}
              aria-expanded={sleepMenuOpen}
              className={sleepTimer ? 'text-primary-300' : 'text-ink-60! hover:text-white!'}
            >
              <FiMoon className="w-5 h-5" />
            </IconButton>
            {sleepRemainingMinutes !== null && (
              <span className="pointer-events-none absolute -top-0.5 -right-0.5 text-[9px] font-bold text-primary-300 tabular-nums">
                {sleepRemainingMinutes}
              </span>
            )}
            <AnchoredMenu
              open={sleepMenuOpen}
              onClose={closeSleepMenu}
              anchorRef={sleepButtonRef}
              width={192}
              align="center"
              className="theme-dark"
              trapFocus
            >
              <SleepOption
                label={t('player.sleepTimerOff')}
                active={sleepTimer === null}
                onSelect={() => {
                  onSetSleepTimer(null)
                  setSleepMenuOpen(false)
                }}
              />
              {SLEEP_MINUTE_OPTIONS.map((minutes) => (
                <SleepOption
                  key={minutes}
                  label={t('player.sleepTimerMinutes', { minutes: String(minutes) })}
                  active={false}
                  onSelect={() => {
                    onSetSleepTimer(minutes)
                    setSleepMenuOpen(false)
                  }}
                />
              ))}
              <SleepOption
                label={t('player.sleepTimerEndOfTrack')}
                active={sleepTimer?.kind === 'track'}
                onSelect={() => {
                  onSetSleepTimer('track')
                  setSleepMenuOpen(false)
                }}
              />
            </AnchoredMenu>
          </div>
        </div>

        <div className="-mr-2 flex items-center gap-1 justify-self-end">
          {!bookMode && (
            <AddToPlaylistButton
              mediaFileId={track.mediaFileId}
              title={t('player.addToPlaylist')}
              trapFocus
              className="text-ink-60! hover:text-white!"
            />
          )}
          {!bookMode && (
            <FavoriteTrackButton
              mediaFileId={track.mediaFileId}
              className="text-ink-60! hover:text-white!"
              iconClassName="w-5 h-5"
            />
          )}
        </div>
      </div>
    </div>
  )
}

const QueueList = memo(function QueueList({
  queue,
  queueIndex,
  isPlaying,
  onPlayQueueIndex,
}: {
  queue: MusicTrack[]
  queueIndex: number
  isPlaying: boolean
  onPlayQueueIndex: (index: number) => void
}) {
  const listRef = useRef<HTMLOListElement | null>(null)

  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'center' })
  }, [])

  return (
    <ol
      ref={listRef}
      className="flex-1 min-h-0 overflow-y-auto divide-y divide-line-subtle"
    >
      {queue.map((item, idx) => (
        <TrackRow
          key={`${item.mediaFileId}-${idx}`}
          index={idx + 1}
          title={item.trackTitle}
          current={idx === queueIndex}
          playing={isPlaying}
          onSelect={() => onPlayQueueIndex(idx)}
          artist={item.artist || item.albumTitle}
          durationSeconds={item.durationSeconds}
        />
      ))}
    </ol>
  )
})

function SleepOption({
  label,
  active,
  onSelect,
}: {
  label: string
  active: boolean
  onSelect: () => void
}) {
  return (
    <MenuItem active={active} aria-pressed={active} onClick={onSelect} className="flex items-center justify-between">
      {label}
      {active && <FiCheck className="w-4 h-4" />}
    </MenuItem>
  )
}

function LyricsPane({
  state,
  currentTime,
  onSeek,
  emptyLabel,
  loadingLabel,
}: {
  state: ReturnType<typeof useLyrics>
  currentTime: number
  onSeek: (time: number) => void
  emptyLabel: string
  loadingLabel: string
}) {
  const lineRefs = useRef<Array<HTMLButtonElement | null>>([])
  const autoScrollingRef = useRef(false)
  const manualScrollUntilRef = useRef(0)

  const synced = state?.status === 'ready' && state.parsed?.synced ? state.parsed : null
  const activeIndex = useMemo(() => (synced ? activeLrcIndex(synced.lines, currentTime) : -1), [synced, currentTime])

  useEffect(() => {
    if (activeIndex < 0) return
    if (Date.now() < manualScrollUntilRef.current) return
    const el = lineRefs.current[activeIndex]
    if (el) {
      autoScrollingRef.current = true
      el.scrollIntoView({ block: 'center', behavior: 'smooth' })
      const id = setTimeout(() => {
        autoScrollingRef.current = false
      }, 400)
      return () => clearTimeout(id)
    }
  }, [activeIndex])

  const onScroll = () => {
    if (!autoScrollingRef.current) {
      manualScrollUntilRef.current = Date.now() + 3000
    }
  }

  if (!state || state.status === 'loading') {
    return (
      <div className="relative flex-1 min-h-0 flex items-center justify-center body-secondary">
        {loadingLabel}
      </div>
    )
  }
  if (state.status === 'none' || !state.parsed) {
    return (
      <div className="relative flex-1 min-h-0 flex items-center justify-center body-secondary px-8 text-center">
        {emptyLabel}
      </div>
    )
  }
  if (!state.parsed.synced) {
    return (
      <div className="relative flex-1 min-h-0 overflow-y-auto px-8 py-6 sm:max-w-[480px] sm:mx-auto sm:w-full">
        <pre className="whitespace-pre-wrap font-sans text-sm text-ink-80">
          {state.parsed.text}
        </pre>
      </div>
    )
  }
  return (
    <div
      className="relative flex-1 min-h-0 overflow-y-auto px-6 py-8 sm:max-w-[480px] sm:mx-auto sm:w-full"
      onScroll={onScroll}
    >
      <div className="space-y-3 text-center">
        {state.parsed.lines.map((line, idx) => (
          <button
            key={`${line.time}-${idx}`}
            ref={(el) => {
              lineRefs.current[idx] = el
            }}
            type="button"
            onClick={() => onSeek(line.time)}
            className={`block w-full transition ${
              idx === activeIndex
                ? 'text-white text-lg font-semibold'
                : 'text-ink-40 hover:text-ink-70'
            }`}
          >
            {line.text || '\u00A0'}
          </button>
        ))}
      </div>
    </div>
  )
}
