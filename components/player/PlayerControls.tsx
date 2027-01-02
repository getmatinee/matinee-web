// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Audio player controls shared by the bottom bar and the now-playing sheet
'use client'

import { useScrubCommit } from '@/components/player/useScrubCommit'
import {
  FiPause,
  FiPlay,
  FiRepeat,
  FiShuffle,
  FiSkipBack,
  FiSkipForward,
  FiVolume2,
  FiVolumeX,
} from 'react-icons/fi'
import { IconButton } from '@/components/ui/Button'
import { Slider } from '@/components/ui/Slider'
import { cn } from '@/lib/cn'
import { formatDuration } from '@/lib/format'
import { useTranslation } from '@/lib/i18n'
import { type RepeatMode } from '@/lib/queueAdvance'
import type { ShuffleMode } from '@/contexts/MusicPlayerContext'

function ShuffleIcon({ mode, className }: { mode: ShuffleMode; className?: string }) {
  return (
    <span className={cn('relative inline-flex', className)}>
      <FiShuffle className={cn('w-4 h-4', mode === 'off' && 'opacity-40')} />
      {mode === 'album' && (
        <span className="absolute -top-1 -right-1 w-1.5 h-1.5 rounded-full bg-primary-400" />
      )}
    </span>
  )
}

function RepeatIcon({ mode, className }: { mode: RepeatMode; className?: string }) {
  return (
    <span className={cn('relative inline-flex', className)}>
      <FiRepeat className={cn('w-4 h-4', mode === 'off' && 'opacity-40')} />
      {mode === 'one' && (
        <span className="absolute -top-1.5 -right-1 text-[9px] font-bold leading-none">1</span>
      )}
    </span>
  )
}

export function SeekRow({
  currentTime,
  duration,
  onSeek,
}: {
  currentTime: number
  duration: number
  onSeek: (time: number) => void
}) {
  const { t } = useTranslation()
  const { scrubValue, handlers } = useScrubCommit({ onCommit: onSeek })
  const shownTime = scrubValue ?? currentTime
  return (
    <div className="flex items-center gap-3">
      <span className="caption tabular-nums min-w-10 text-right shrink-0">
        {formatDuration(shownTime)}
      </span>
      <Slider
        min={0}
        max={duration || 100}
        step={0.1}
        value={shownTime}
        {...handlers}
        aria-label={t('player.seek')}
        aria-valuetext={formatDuration(shownTime)}
      />
      <span className="caption tabular-nums min-w-10 shrink-0">
        {formatDuration(duration)}
      </span>
    </div>
  )
}

export function VolumeBlock({
  variant,
  volume,
  isMuted,
  onToggleMute,
  onVolumeChange,
}: {
  variant: 'bar' | 'video'
  volume: number
  isMuted: boolean
  onToggleMute: () => void
  onVolumeChange: (volume: number) => void
}) {
  const { t } = useTranslation()
  const muteLabel = isMuted ? t('player.unmute') : t('player.mute')
  const slider = (
    <Slider
      variant="volume"
      min={0}
      max={1}
      step={0.01}
      value={isMuted ? 0 : volume}
      onChange={(e) => onVolumeChange(Number(e.target.value))}
      className={variant === 'video' ? 'hidden sm:block' : undefined}
      aria-label={t('player.volume')}
      aria-valuetext={`${Math.round((isMuted ? 0 : volume) * 100)}%`}
    />
  )
  if (variant === 'video') {
    return (
      <>
        <IconButton
          variant="on-art"
          onClick={onToggleMute}
          className="w-11 h-11 sm:w-10 sm:h-10"
          aria-label={muteLabel}
          title={muteLabel}
        >
          {isMuted ? <FiVolumeX className="w-5 h-5" /> : <FiVolume2 className="w-5 h-5" />}
        </IconButton>
        {slider}
      </>
    )
  }
  return (
    <span className="flex items-center gap-1">
      <IconButton
        variant="ghost"
        onClick={onToggleMute}
        title={muteLabel}
        aria-label={muteLabel}
        className="text-ink-60! hover:text-white!"
      >
        {isMuted ? <FiVolumeX className="w-4 h-4" /> : <FiVolume2 className="w-4 h-4" />}
      </IconButton>
      {slider}
    </span>
  )
}

export function PlayPauseButton({
  isPlaying,
  onTogglePlay,
  large = false,
}: {
  isPlaying: boolean
  onTogglePlay: () => void
  large?: boolean
}) {
  const { t } = useTranslation()
  const icon = large ? 'w-7 h-7' : 'w-5 h-5'
  return (
    <IconButton
      variant="primary"
      shape="circle"
      onClick={onTogglePlay}
      className={large ? 'w-16 h-16 text-white shadow-lg' : 'w-10 h-10 shadow-lg'}
      aria-label={isPlaying ? t('common.pause') : t('common.play')}
    >
      {isPlaying ? <FiPause className={icon} /> : <FiPlay className={cn(icon, large ? 'ml-1' : 'ml-0.5')} />}
    </IconButton>
  )
}

export function SkipButton({
  direction,
  onClick,
  large = false,
}: {
  direction: 'previous' | 'next'
  onClick: () => void
  large?: boolean
}) {
  const { t } = useTranslation()
  const Icon = direction === 'next' ? FiSkipForward : FiSkipBack
  return (
    <IconButton
      variant="ghost"
      size={large ? 'xl' : 'md'}
      onClick={onClick}
      className="text-ink-80"
      aria-label={direction === 'next' ? t('player.nextTrack') : t('player.previousTrack')}
    >
      <Icon className={large ? 'w-7 h-7' : 'w-5 h-5'} />
    </IconButton>
  )
}

export interface TransportClusterProps {
  variant: 'bar' | 'sheet'
  isPlaying: boolean
  shuffleMode: ShuffleMode
  repeatMode: RepeatMode
  showModes: boolean
  onTogglePlay: () => void
  onNext: () => void
  onPrevious: () => void
  onCycleShuffle: () => void
  onCycleRepeat: () => void
  className?: string
}

export function TransportCluster({
  variant,
  isPlaying,
  shuffleMode,
  repeatMode,
  showModes,
  onTogglePlay,
  onNext,
  onPrevious,
  onCycleShuffle,
  onCycleRepeat,
  className,
}: TransportClusterProps) {
  const { t } = useTranslation()
  const sheet = variant === 'sheet'
  const shuffleLabel =
    shuffleMode === 'off'
      ? t('player.shuffleOff')
      : shuffleMode === 'album'
        ? t('player.shuffleAlbum')
        : t('player.shuffleAll')
  const repeatLabel =
    repeatMode === 'off'
      ? t('player.repeatOff')
      : repeatMode === 'all'
        ? t('player.repeatAll')
        : t('player.repeatOne')
  const buttonSize = sheet ? 'xl' : 'md'

  return (
    <div className={cn('flex items-center', sheet ? 'justify-between gap-1' : 'justify-center gap-2', className)}>
      {showModes && (
        <IconButton
          variant="ghost"
          shape="circle"
          size={buttonSize}
          onClick={onCycleShuffle}
          title={shuffleLabel}
          aria-label={shuffleLabel}
          className={shuffleMode !== 'off' ? 'text-primary-300' : 'text-ink-60! hover:text-white!'}
        >
          <ShuffleIcon mode={shuffleMode} />
        </IconButton>
      )}
      <SkipButton direction="previous" onClick={onPrevious} large={sheet} />
      <PlayPauseButton isPlaying={isPlaying} onTogglePlay={onTogglePlay} large={sheet} />
      <SkipButton direction="next" onClick={onNext} large={sheet} />
      {showModes && (
        <IconButton
          variant="ghost"
          shape="circle"
          size={buttonSize}
          onClick={onCycleRepeat}
          title={repeatLabel}
          aria-label={repeatLabel}
          className={repeatMode !== 'off' ? 'text-primary-300' : 'text-ink-60! hover:text-white!'}
        >
          <RepeatIcon mode={repeatMode} />
        </IconButton>
      )}
    </div>
  )
}
