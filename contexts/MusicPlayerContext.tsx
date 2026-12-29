// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Global audio queue with its shuffle, repeat and sleep-timer policy, and the UI state of the mini bar and the full-screen view
'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { fetchAllPages, getSessionScope } from '@/lib/api'
import { usePlayerCovers } from '@/lib/usePlayerCovers'
import { createAudioEngine } from '@/lib/audio'
import {
  queueAround,
  repeatModeForTrack,
  replayGainDb,
  replayGainFactor,
  shouldShuffleIncoming,
  shuffleArray,
  shuffleModeForTrack,
  sleepTimerFromSetting,
  isAudiobookTrack,
} from '@/lib/audio/queuePolicy'
import type {
  AudioEngine,
  AudioEngineError,
  MusicTrack,
  ShuffleMode,
  SleepTimerSetting,
  SleepTimerState,
} from '@/lib/audio/engine'
import { setMediaActionHandler } from '@/lib/native/mediaSession'
import { useFavoriteTrackIds } from '@/lib/useFavoriteTracks'
import { logNative } from '@/lib/native/debugLog'
import { ensureCarSessionContext } from '@/lib/native/carSession'
import ErrorBoundary from '@/components/ErrorBoundary'
import MusicPlayerBar from '@/components/player/MusicPlayerBar'
import NowPlayingView from '@/components/player/NowPlayingView'
import { clampVolume, readPlaybackVolume, writePlaybackVolume } from '@/lib/playbackVolume'
import { readRepeatMode, writeRepeatMode } from '@/lib/repeatMode'
import { nextRepeatMode, type RepeatMode } from '@/lib/queueAdvance'
import { persistsQueue, readPersistedQueue, shouldAdoptSavedOrder, writePersistedQueue } from '@/lib/queuePersistence'
import { createRequestSequence } from '@/lib/requestSequence'
import { fetchResumeState } from '@/lib/playbackProgress'
import { clampPlaybackRate, readAudiobookRate, writeAudiobookRate } from '@/lib/playbackRate'
import { useAudioPreferences } from '@/lib/audioPreferences'
import {
  albumQueue,
  playableTracksOf,
  rawTrackToMusicTrack,
  type AlbumStart,
  type QueuedAlbum,
  type RawMusicTrack,
} from '@/lib/musicTracks'
import { useBackHandler } from '@/lib/native/backHandler'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/lib/useToast'
import { AUDIOBOOK_SEEK_STEP_SECONDS, clampToDuration } from '@/lib/playerSeek'
import { isPhoneViewport } from '@/lib/viewport'

export type { RepeatMode }
export type { MusicTrack, ShuffleMode, SleepTimerSetting, SleepTimerState }

// Only what pages outside the player read, so a volume drag or a queue edit does not re-render them
interface MusicPlayerContextValue {
  currentTrack: MusicTrack | null
  isPlaying: boolean
  playAlbum: (album: QueuedAlbum, start?: AlbumStart) => void
  playTracks: (tracks: MusicTrack[], startIndex?: number, startTime?: number) => void
  stop: () => void
  onTrackFinished: (listener: (mediaFileId: string) => void) => () => void
}

const MusicPlayerContext = createContext<MusicPlayerContextValue | null>(null)

export function MusicPlayerProvider({ children }: { children: ReactNode }) {
  const { token, user, loading: authLoading } = useAuth()
  const toast = useToast()
  const engineRef = useRef<AudioEngine | null>(null)
  if (!engineRef.current) engineRef.current = createAudioEngine()
  const engine = engineRef.current
  const [queue, setQueue] = useState<MusicTrack[]>([])
  const [queueIndex, setQueueIndex] = useState(0)
  const [orderedQueue, setOrderedQueue] = useState<MusicTrack[]>([])
  const [shuffleMode, setShuffleMode] = useState<ShuffleMode>('off')
  const [repeatMode, setRepeatMode] = useState<RepeatMode>(() => readRepeatMode())
  const [expanded, setExpanded] = useState(false)
  const [isPlaying, setIsPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [volume, setVolume] = useState(() => readPlaybackVolume().volume)
  const [isMuted, setIsMuted] = useState(() => readPlaybackVolume().muted)
  const [playbackRate, setPlaybackRateState] = useState(1)
  const [sleepTimer, setSleepTimerState] = useState<SleepTimerState | null>(null)
  const [prefs] = useAudioPreferences()
  const libraryIdRef = useRef<string | undefined>(undefined)
  const shuffleSequenceRef = useRef(createRequestSequence())
  const currentTrack = queue[queueIndex] ?? null
  const bookMode = isAudiobookTrack(currentTrack)
  const effectiveShuffleMode = shuffleModeForTrack(shuffleMode, currentTrack)
  const effectiveRepeatMode = repeatModeForTrack(repeatMode, currentTrack)
  const queueRef = useRef(queue)
  queueRef.current = queue
  const queueIndexRef = useRef(queueIndex)
  queueIndexRef.current = queueIndex
  const currentTimeRef = useRef(currentTime)
  currentTimeRef.current = currentTime
  const durationRef = useRef(duration)
  durationRef.current = duration
  const volumeRef = useRef(volume)
  volumeRef.current = volume
  const isMutedRef = useRef(isMuted)
  isMutedRef.current = isMuted
  const isPlayingRef = useRef(isPlaying)
  isPlayingRef.current = isPlaying
  const toastRef = useRef(toast)
  toastRef.current = toast

  const gainFactor = useMemo(
    () => replayGainFactor(replayGainDb(queue, currentTrack, prefs.volumeLeveling)),
    [prefs.volumeLeveling, currentTrack, queue],
  )

  const pushedModesRef = useRef<{ shuffle: ShuffleMode; repeat: RepeatMode } | null>(null)
  const reportedModesRef = useRef<{ shuffle: ShuffleMode; repeat: RepeatMode } | null>(null)
  const adoptReportedModes = useCallback((repeat: RepeatMode, shuffle: ShuffleMode) => {
    const previous = reportedModesRef.current
    reportedModesRef.current = { shuffle, repeat }
    const pushed = pushedModesRef.current
    if (!previous || !pushed) return
    if (shuffle !== previous.shuffle && shuffle !== pushed.shuffle) {
      mediaActionsRef.current.applyShuffle(shuffle)
    }
    if (repeat !== previous.repeat && repeat !== pushed.repeat) {
      mediaActionsRef.current.applyRepeat(repeat)
    }
  }, [])

  useEffect(() => {
    let lastError: AudioEngineError | null = null
    const offState = engine.onState((state) => {
      setIsPlaying(state.isPlaying)
      setQueueIndex(state.index)
      setCurrentTime(state.positionSeconds)
      setDuration(state.durationSeconds)
      adoptReportedModes(state.repeatMode, state.shuffleMode)
      if (state.error === lastError) return
      lastError = state.error
      if (state.error?.kind === 'limit') {
        toastRef.current.error('player.streamLimitReached', { limit: state.error.limit })
      } else if (state.error?.kind === 'stream') {
        toastRef.current.error('player.streamError')
      } else if (state.error?.kind === 'expired' && state.error.reason !== 'superseded' && state.error.reason !== 'ended') {
        toastRef.current.error(state.error.reason === 'stopped' ? 'player.stoppedByAdmin' : 'player.pausedExpired')
      } else if (state.error?.kind === 'blocked') {
        toastRef.current.error('player.tapToResume')
      }
    })
    const offQueue = engine.onQueue((tracks, index) => {
      setQueue(tracks)
      setQueueIndex(index)
      setOrderedQueue((previous) => (previous.length === 0 ? tracks : previous))
    })
    return () => {
      offState()
      offQueue()
    }
  }, [engine, adoptReportedModes])

  useEffect(() => () => engine.release(), [engine])

  const restoredRef = useRef<string | null>(null)
  const [playbackOwner, setPlaybackOwner] = useState<string | null>(null)
  useEffect(() => {
    if (!playbackOwner || playbackOwner !== getSessionScope() || restoredRef.current === playbackOwner) return
    restoredRef.current = playbackOwner
    const saved = readPersistedQueue(playbackOwner)
    if (!saved) return
    const live = queueRef.current
    if (shouldAdoptSavedOrder(saved, live[queueIndexRef.current], engine)) {
      setOrderedQueue(saved.orderedQueue)
      setShuffleMode(saved.shuffleMode)
    }
    if (live.length > 0 || !persistsQueue(engine)) return
    const current = saved.queue[saved.index]
    let cancelled = false
    void fetchResumeState(current.mediaFileId)
      .catch(() => null)
      .then((resume) => {
        if (cancelled || playbackOwner !== getSessionScope() || queueRef.current.length > 0) return
        engine.restoreQueue?.(saved.queue, saved.index, resume?.currentTime ?? 0)
      })
    return () => { cancelled = true }
  }, [engine, playbackOwner])

  // The boot render has an empty queue before the restore ran, so only stop may clear the entry
  useEffect(() => {
    if (!persistsQueue(engine) || queue.length === 0 || !playbackOwner || playbackOwner !== getSessionScope()) return
    writePersistedQueue({ queue, orderedQueue, index: queueIndex, shuffleMode }, playbackOwner)
  }, [engine, queue, queueIndex, orderedQueue, shuffleMode, playbackOwner])

  useEffect(() => {
    engine.setVolume(volume, isMuted)
  }, [engine, volume, isMuted])

  useEffect(() => {
    engine.setGain(gainFactor)
  }, [engine, gainFactor])

  useEffect(() => {
    pushedModesRef.current = { shuffle: effectiveShuffleMode, repeat: effectiveRepeatMode }
    engine.setShuffleMode(effectiveShuffleMode)
    engine.setRepeatMode(effectiveRepeatMode)
  }, [engine, effectiveShuffleMode, effectiveRepeatMode])

  const playTracks = useCallback(
    (tracks: MusicTrack[], startIndex = 0, startTime = 0) => {
      if (tracks.length === 0) return
      startIndex = Math.min(Math.max(startIndex, 0), tracks.length - 1)
      const incoming = tracks[startIndex]
      shuffleSequenceRef.current.next()
      if (queueRef.current.length === 0 && isPhoneViewport()) {
        setExpanded(true)
      }
      setOrderedQueue(tracks)
      libraryIdRef.current = tracks[0]?.libraryId
      const built = shouldShuffleIncoming(shuffleMode, incoming)
        ? queueAround(shuffleArray(tracks), incoming, true)
        : { queue: tracks, index: startIndex }
      engine.setQueue(built.queue, built.index, startTime)
      engine.play()
    },
    [engine, shuffleMode],
  )

  const playAlbum = useCallback(
    (album: QueuedAlbum, start?: AlbumStart) => {
      const { tracks, index, startTime } = albumQueue(album, start)
      if (tracks.length === 0) {
        toast.error('detailCommon.fileMissing')
        return
      }
      playTracks(tracks, index, startTime)
    },
    [playTracks, toast],
  )

  const fetchAllTracks = useCallback(async (libraryId?: string): Promise<MusicTrack[]> => {
    const params = libraryId ? { library_id: libraryId } : {}
    const tracks = await fetchAllPages<RawMusicTrack>('/music/tracks', params)
    return playableTracksOf(tracks).map((t) => rawTrackToMusicTrack(t))
  }, [])

  // All-shuffle pool comes from the server, and a skip meanwhile takes a newer ticket so the pool cannot land on top of it
  const applyShuffleMode = useCallback(
    async (mode: ShuffleMode, current: MusicTrack | null) => {
      if (!current) return
      const ticket = shuffleSequenceRef.current.next()
      let rebuilt: { queue: MusicTrack[]; index: number }
      if (mode === 'off') {
        rebuilt = queueAround(orderedQueue, current, false)
      } else if (mode === 'album') {
        const albumTracks = orderedQueue.filter((t) => t.albumId === current.albumId)
        rebuilt = queueAround(shuffleArray(albumTracks), current, true)
      } else {
        let all: MusicTrack[]
        try {
          all = await fetchAllTracks(libraryIdRef.current || current.libraryId)
        } catch (err) {
          console.error('Failed to load the shuffle pool', err)
          return
        }
        if (all.length === 0) return
        rebuilt = queueAround(shuffleArray(all), current, true)
      }
      if (!shuffleSequenceRef.current.isCurrent(ticket)) return
      engine.setQueue(rebuilt.queue, rebuilt.index)
    },
    [engine, orderedQueue, fetchAllTracks],
  )

  const cycleShuffle = useCallback(() => {
    if (bookMode) return
    const next: ShuffleMode =
      shuffleMode === 'off' ? 'album' : shuffleMode === 'album' ? 'all' : 'off'
    setShuffleMode(next)
    void applyShuffleMode(next, currentTrack)
  }, [applyShuffleMode, bookMode, currentTrack, shuffleMode])

  const applyShuffle = useCallback(
    (mode: ShuffleMode) => {
      if (bookMode || mode === shuffleMode) return
      setShuffleMode(mode)
      void applyShuffleMode(mode, currentTrack)
    },
    [applyShuffleMode, bookMode, currentTrack, shuffleMode],
  )

  const applyRepeat = useCallback(
    (mode: RepeatMode) => {
      if (bookMode) return
      writeRepeatMode(mode)
      setRepeatMode(mode)
    },
    [bookMode],
  )

  const next = useCallback(() => {
    const length = queueRef.current.length
    if (length === 0) return
    shuffleSequenceRef.current.next()
    if (length === 1) {
      engine.skipTo(queueIndexRef.current, true)
      return
    }
    engine.skipTo((queueIndexRef.current + 1) % length)
  }, [engine])

  const playQueueIndex = useCallback((index: number) => {
    shuffleSequenceRef.current.next()
    engine.skipTo(index)
  }, [engine])

  const cycleRepeat = useCallback(() => {
    if (bookMode) return
    setRepeatMode((prev) => {
      const nextMode = nextRepeatMode(prev)
      writeRepeatMode(nextMode)
      return nextMode
    })
  }, [bookMode])

  const previous = useCallback(() => {
    const length = queueRef.current.length
    if (length === 0) return
    shuffleSequenceRef.current.next()
    if (currentTimeRef.current > 3 || length === 1) {
      engine.skipTo(queueIndexRef.current, true)
      return
    }
    engine.skipTo((queueIndexRef.current - 1 + length) % length)
  }, [engine])

  const togglePlay = useCallback(() => {
    if (isPlayingRef.current) engine.pause()
    else engine.play()
  }, [engine])
  const play = useCallback(() => engine.play(), [engine])
  const pause = useCallback(() => engine.pause(), [engine])
  const seek = useCallback((time: number) => engine.seek(time), [engine])
  const onTrackFinished = useCallback(
    (listener: (mediaFileId: string) => void) => engine.onTrackFinished?.(listener) ?? (() => {}),
    [engine],
  )

  const clearSleepTimer = useCallback(() => {
    setSleepTimerState(null)
    engine.setSleepTimer(null)
  }, [engine])

  const stop = useCallback(async () => {
    setExpanded(false)
    clearSleepTimer()
    shuffleSequenceRef.current.next()
    setOrderedQueue([])
    writePersistedQueue(null, nativeOwnerRef.current ?? null)
    await engine.stop()
  }, [engine, clearSleepTimer])

  const toggleMute = useCallback(() => {
    const nextMuted = !isMutedRef.current
    setIsMuted(nextMuted)
    writePlaybackVolume({ volume: volumeRef.current, muted: nextMuted })
  }, [])

  const changeVolume = useCallback((nextVolume: number) => {
    const clamped = clampVolume(nextVolume)
    const nextMuted = clamped > 0 ? false : isMutedRef.current
    setVolume(clamped)
    setIsMuted(nextMuted)
    writePlaybackVolume({ volume: clamped, muted: nextMuted })
  }, [])

  const changePlaybackRate = useCallback((rate: number) => {
    const clamped = clampPlaybackRate(rate)
    setPlaybackRateState(clamped)
    const track = queueRef.current[queueIndexRef.current]
    if (track?.mediaType === 'audiobook') {
      writeAudiobookRate(clamped)
    }
    engine.setPlaybackRate(clamped)
  }, [engine])

  const onSleepTimerElapsed = useCallback(() => {
    setSleepTimerState(null)
  }, [])

  // Minutes form is a wall-clock deadline that runs on while paused, owned by the engine
  const setSleepTimer = useCallback(
    (setting: SleepTimerSetting) => {
      const timer = sleepTimerFromSetting(setting, Date.now())
      setSleepTimerState(timer)
      engine.setSleepTimer(timer, onSleepTimerElapsed)
    },
    [engine, onSleepTimerElapsed],
  )

  useEffect(() => {
    const target = currentTrack?.mediaType === 'audiobook' ? readAudiobookRate() : 1
    setPlaybackRateState(target)
    engine.setPlaybackRate(target)
  }, [currentTrack?.mediaType, engine])

  const covers = usePlayerCovers(currentTrack?.albumId, currentTrack?.posterUrl)

  useBackHandler(expanded, () => {
    setExpanded(false)
    return true
  })

  const mediaActionsRef = useRef({ play, pause, next, previous, seek, applyShuffle, applyRepeat })
  mediaActionsRef.current = { play, pause, next, previous, seek, applyShuffle, applyRepeat }
  useEffect(() => {
    void setMediaActionHandler('play', () => mediaActionsRef.current.play())
    void setMediaActionHandler('pause', () => mediaActionsRef.current.pause())
    void setMediaActionHandler('nexttrack', () => mediaActionsRef.current.next())
    void setMediaActionHandler('previoustrack', () => mediaActionsRef.current.previous())
    void setMediaActionHandler('seekto', ({ seekTime }) => {
      if (typeof seekTime === 'number') mediaActionsRef.current.seek(seekTime)
    })
    return () => {
      for (const action of ['play', 'pause', 'nexttrack', 'previoustrack', 'seekto'] as const) {
        void setMediaActionHandler(action, null)
      }
    }
  }, [])

  useEffect(() => {
    if (bookMode) {
      void setMediaActionHandler('seekbackward', () => {
        mediaActionsRef.current.seek(
          clampToDuration(currentTimeRef.current - AUDIOBOOK_SEEK_STEP_SECONDS, durationRef.current),
        )
      })
      void setMediaActionHandler('seekforward', () => {
        mediaActionsRef.current.seek(
          clampToDuration(currentTimeRef.current + AUDIOBOOK_SEEK_STEP_SECONDS, durationRef.current),
        )
      })
      return
    }
    void setMediaActionHandler('seekbackward', null)
    void setMediaActionHandler('seekforward', null)
  }, [bookMode])

  const nativeOwnerRef = useRef<string | null | undefined>(undefined)
  useEffect(() => {
    if (authLoading) return
    const owner = getSessionScope()
    const changed = nativeOwnerRef.current !== undefined && nativeOwnerRef.current !== owner
    let cancelled = false
    const sync = async () => {
      try {
        if (changed) {
          setPlaybackOwner(null)
          restoredRef.current = null
          await stop()
        }
      } finally {
        if (!cancelled) {
          await ensureCarSessionContext(token)
          if (!cancelled && owner === getSessionScope()) {
            nativeOwnerRef.current = owner
            setPlaybackOwner(owner)
          }
        }
      }
    }
    void sync().catch((error) => logNative(`native session sync failed: ${error}`))
    return () => { cancelled = true }
  }, [token, user?.id, authLoading, stop])

  const contextValue = useMemo(
    () => ({ currentTrack, isPlaying, playAlbum, playTracks, stop, onTrackFinished }),
    [currentTrack, isPlaying, playAlbum, playTracks, stop, onTrackFinished],
  )

  return (
    <MusicPlayerContext.Provider value={contextValue}>
      {children}
      {currentTrack && (
        <ErrorBoundary fallback={null}>
          <CarFavoriteSync engine={engine} track={currentTrack} />
          <MusicPlayerBar
            track={currentTrack}
            cover={covers.small}
            isPlaying={isPlaying}
            currentTime={currentTime}
            duration={duration}
            volume={volume}
            isMuted={isMuted}
            shuffleMode={effectiveShuffleMode}
            repeatMode={effectiveRepeatMode}
            bookMode={bookMode}
            onTogglePlay={togglePlay}
            onNext={next}
            onPrevious={previous}
            onCycleShuffle={cycleShuffle}
            onCycleRepeat={cycleRepeat}
            onSeek={seek}
            onToggleMute={toggleMute}
            onVolumeChange={changeVolume}
            onExpand={() => setExpanded(true)}
            onClose={stop}
          />
          <NowPlayingView
            track={currentTrack}
            cover={covers.large}
            isPlaying={isPlaying}
            currentTime={currentTime}
            duration={duration}
            shuffleMode={effectiveShuffleMode}
            repeatMode={effectiveRepeatMode}
            bookMode={bookMode}
            queue={queue}
            queueIndex={queueIndex}
            expanded={expanded}
            onTogglePlay={togglePlay}
            onNext={next}
            onPrevious={previous}
            onCycleShuffle={cycleShuffle}
            onCycleRepeat={cycleRepeat}
            onSeek={seek}
            onMinimize={() => setExpanded(false)}
            onClose={stop}
            onPlayQueueIndex={playQueueIndex}
            playbackRate={playbackRate}
            onChangePlaybackRate={changePlaybackRate}
            sleepTimer={sleepTimer}
            onSetSleepTimer={setSleepTimer}
          />
        </ErrorBoundary>
      )}
    </MusicPlayerContext.Provider>
  )
}

function CarFavoriteSync({ engine, track }: { engine: AudioEngine; track: MusicTrack }) {
  const { isFavorite } = useFavoriteTrackIds()
  const favorite = track.mediaType !== 'audiobook' ? isFavorite(track.mediaFileId) : null
  useEffect(() => {
    engine.setFavorite(favorite)
  }, [engine, favorite])
  useEffect(() => () => engine.setFavorite(null), [engine])
  return null
}

export function useMusicPlayer() {
  const ctx = useContext(MusicPlayerContext)
  if (!ctx) {
    throw new Error('useMusicPlayer must be used within MusicPlayerProvider')
  }
  return ctx
}

export function useMusicPlayerOptional() {
  return useContext(MusicPlayerContext)
}
