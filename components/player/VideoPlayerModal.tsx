// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// The video player, with HLS and direct streams, resume, track selection, trickplay previews and episode auto-advance
'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { api, resolveAssetUrl, resolveStreamUrl, streamTokenFromUrl } from '@/lib/api'
import { isNativeApp } from '@/lib/runtimeConfig'
import { createProgressReporter, expiredReason, fetchLocalResumeState, fetchResumeState, watchedFlag, type ExpiredReason } from '@/lib/playbackProgress'
import {
  hasLocalFile,
  openStreamSession,
  releaseStreamSession,
  retireStreamSession,
  resolveLocalSource,
  streamLimitFromError,
  StreamSessionCache,
  type StreamSession,
} from '@/lib/streamSession'
import { buildPartTimeline, type MediaPart } from '@/lib/partTimeline'
import { formatSubtitleOffset, stepSubtitleOffset } from '@/lib/subtitleCues'
import { chapterIndexAt, chapterTitle, nextChapterStart, previousChapterStart, timelineChapters, type Chapter } from '@/lib/chapters'
import { renderableSubtitles } from '@/lib/trackLabels'
import { burnIndex, carrySubtitleChoice, directSubtitleSource, type DirectSubtitle, type SubtitleChoice } from '@/lib/playerSubtitles'
import { ORIGINAL_QUALITY } from '@/lib/playerQuality'
import { pictureQuality } from '@/lib/qualityRungs'
import { sameLanguage } from '@/lib/languageNames'
import { NativeFetchLoader } from '@/lib/native/hlsNativeLoader'
import { getPlaybackCapabilities } from '@/lib/codecSupport'
import { useBackHandler } from '@/lib/native/backHandler'
import { pictureInPictureMode, type PictureInPictureMode, type WebkitVideo } from '@/lib/pictureInPicture'
import { fullscreenMode } from '@/lib/fullscreen'
import {
  androidPictureInPictureSupported,
  enterAndroidPictureInPicture,
  onAndroidPictureInPicture,
  setAndroidPictureInPictureAutoEnter,
} from '@/lib/native/pictureInPicture'
import { hideSystemBars, showSystemBars } from '@/lib/native/systemBars'
import { releaseScreenPinning, requestScreenPinning } from '@/lib/native/screenPinning'
import SubtitleOverlay from '@/components/player/SubtitleOverlay'
import { lockLandscape, lockPortrait } from '@/lib/native/orientation'
import {
  setMediaMetadata,
  setMediaActionHandler,
  setMediaPlaybackState,
  setMediaPositionState,
  type MediaActionDetails,
} from '@/lib/native/mediaSession'
import { formatEpisodeSubtitle, formatEpisodeTitle } from '@/lib/episodeTitle'
import { playerHeading } from '@/lib/playerHeading'
import { DEFAULT_SUBTITLE_APPEARANCE, getUserPreferences, updateUserPreferences, type SubtitleAppearance } from '@/lib/userPreferences'
import { applyPlaybackVolume, readPlaybackVolume, updatePlaybackVolume, writePlaybackVolume } from '@/lib/playbackVolume'
import { useTranslation } from '@/lib/i18n'
import { useMusicPlayerOptional } from '@/contexts/MusicPlayerContext'
import { useAuth } from '@/contexts/AuthContext'
import { fetchMediaFileTracks, loadMediaFileTracks, localPlaybackTracks, type MediaFileTracks, type PlayerTrack, type TrackDefaults } from '@/lib/mediaFileTracks'
import {
  FiMaximize,
  FiMinimize,
  FiX,
  FiFastForward,
  FiRewind,
  FiPlay,
  FiPause,
  FiSkipBack,
  FiSkipForward,
  FiMoreVertical,
  FiMonitor,
  FiList,
  FiLock,
  FiBookmark,
  FiMinus,
  FiPlus,
} from 'react-icons/fi'
import screenfull from 'screenfull'
import type Hls from 'hls.js'
import ErrorBoundary from '@/components/ErrorBoundary'
import { useTrickplay } from '@/components/player/useTrickplay'
import TrickplayThumbnail from '@/components/player/TrickplayThumbnail'
import ChapterList from '@/components/player/ChapterList'
import { clampToDuration, mouseClick, outroSkipTarget, SEEK_STEP_SECONDS } from '@/lib/playerSeek'
import { controlKeepsKey, endsInDamage, failureReason, FILE_DAMAGED, FIRST_PICTURE_MS, isBrowserShortcut, isSlowWait, loaderError, mediaErrorStep, networkErrorStep, newPlaybackWait, positionBeforeDamage, retriesLeft, sessionFailure, stoppedByAdminError, streamLimitFromLoaderResponse, STOPPED_BY_ADMIN, waitStep } from '@/lib/playerRecovery'
import { startLevelFor } from '@/lib/playerStartLevel'
import { logNative } from '@/lib/native/debugLog'
import { useTapSeek } from '@/lib/useTapSeek'
import { useOffline } from '@/lib/offline/OfflineProvider'
import { getLocalFileSnapshot } from '@/lib/offline/catalog'
import { useLocalArtwork } from '@/lib/offline/useOfflineItem'
import ControlsLockHint from '@/components/player/ControlsLockHint'
import { usePlayerTracks, type SelectOption } from '@/components/player/usePlayerTracks'
import { formatDuration } from '@/lib/format'
import { CheckboxField } from '@/components/ui/CheckboxField'
import { Button, IconButton } from '@/components/ui/Button'
import { useEscapeClose, useFocusTrap } from '@/components/ui/Dialog'
import { Select } from '@/components/ui/Input'
import { EntityTitle } from '@/components/ui/Typography'
import { VolumeBlock } from '@/components/player/PlayerControls'
import { useScrubCommit } from '@/components/player/useScrubCommit'

interface VideoPlayerModalProps {
  open: boolean
  onClose: () => void
  onPlaybackEnd?: () => void | Promise<void>
  title: string
  seriesTitle?: string
  seriesMediaId?: string
  posterUrl?: string
  onGoToSeries?: (seriesMediaId: string) => void
  mediaFileId?: string
  parts?: MediaPart[]
  trackDefaults?: TrackDefaults
  startTime?: number
}

interface CarryOver {
  audioTrackIndex?: number
  subtitleChoice?: SubtitleChoice
  tracks?: MediaFileTracks
}

interface PrewarmState {
  fileId: string
  carry: Promise<CarryOver>
  resolved?: CarryOver
  session?: Promise<StreamSession | null>
}

interface AdjacentEpisode {
  media_file_id: string
  episode_id: string
  series_media_id: string
  season_number: number
  episode_number: number
  title?: string | null
}

interface SegmentMarker {
  start: number
  end: number
}

const noTracks: PlayerTrack[] = []
const noParts: MediaPart[] = []
const noCarryOver: CarryOver = {}
const PREWARM_LEAD_SECONDS = 25
const FEEDBACK_MS = 650
const CONTROLS_HIDE_MS = 3000
const LOCK_HINT_MS = 3000
const PART_SWAP_MARGIN_SECONDS = 0.25
const CHAPTER_NOTICE_MS = 2000
const SUBTITLE_OFFSET_SAVE_MS = 600

export default function VideoPlayerModal({
  open,
  onClose,
  onPlaybackEnd,
  title,
  seriesTitle,
  seriesMediaId,
  posterUrl,
  onGoToSeries,
  mediaFileId,
  parts = noParts,
  trackDefaults,
  startTime: initialStartTime,
}: VideoPlayerModalProps) {
  const { t } = useTranslation()
  const videoRef = useRef<HTMLVideoElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const hlsRef = useRef<Hls | null>(null)
  const sessionIdRef = useRef<string | null>(null)
  const attemptIdRef = useRef<string | undefined>(undefined)
  const pendingSessionRef = useRef<Promise<StreamSession | null> | null>(null)
  const stoppedReportRef = useRef<Promise<void>>(Promise.resolve())
  const handleExpiredRef = useRef<(reason: ExpiredReason) => void>(() => {})
  const progressRef = useRef(createProgressReporter((_fileId, reason) => handleExpiredRef.current(reason)))
  const resumeRef = useRef(0)
  const pendingStartRef = useRef<{ fileId: string; time: number; paused?: boolean } | null>(null)
  const resumePausedRef = useRef(false)
  const selectedAudioIndexRef = useRef<() => number | undefined>(() => undefined)
  const attachedFileIdRef = useRef<string | undefined>(undefined)
  const controlsTimeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const feedbackTimeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const networkErrorCountRef = useRef(0)
  const directFailuresRef = useRef(0)
  const recoveryPositionRef = useRef(0)
  const mediaErrorCountRef = useRef(0)
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const waitRef = useRef(newPlaybackWait(0))
  const failureKeyRef = useRef<string | null>(null)
  // The stream stops here, and what is already loaded still plays up to it
  const damagedAtRef = useRef<number | null>(null)
  const convertingRef = useRef(false)
  const keyboardFocusRef = useRef(false)
  const startStreamRef = useRef<() => void>(() => {})
  const streamGenerationRef = useRef(0)

  const [activeFileId, setActiveFileId] = useState<string | undefined>(mediaFileId)
  const [activeTitle, setActiveTitle] = useState(title)
  const heading = playerHeading(activeTitle, seriesTitle)
  const activeFileIdRef = useRef(activeFileId)
  const switchingToRef = useRef<string | null>(null)
  const fileSwitchGenerationRef = useRef(0)
  useEffect(() => {
    activeFileIdRef.current = activeFileId
    if (switchingToRef.current === activeFileId) switchingToRef.current = null
  }, [activeFileId])

  const timeline = useMemo(() => buildPartTimeline(parts), [parts])
  const partIndex = timeline.indexOf(activeFileId)
  const partOffset = timeline.offsetOf(partIndex)
  const nextPartIndex =
    timeline.multiPart && partIndex >= 0 && partIndex + 1 < timeline.parts.length ? partIndex + 1 : -1
  const isLastPart = nextPartIndex < 0
  const partOffsetRef = useRef(0)
  useEffect(() => {
    partOffsetRef.current = partOffset
  }, [partOffset])

  const [buffering, setBuffering] = useState(false)
  const [slowConversion, setSlowConversion] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [bufferedEnd, setBufferedEnd] = useState(0)
  const [isPlaying, setIsPlaying] = useState(false)
  const [isMuted, setIsMuted] = useState(() => readPlaybackVolume().muted)
  const [volume, setVolume] = useState(() => readPlaybackVolume().volume)
  const [showControls, setShowControls] = useState(true)
  const { account } = useAuth()
  // Kids mode can lock the controls, and the ref lets the shared callbacks read the lock without a fresh closure
  const [controlsLocked, setControlsLocked] = useState(false)
  const lockedRef = useRef(false)
  const [lockHintVisible, setLockHintVisible] = useState(false)
  const lockHintTimeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [pipMode, setPipMode] = useState<PictureInPictureMode | null>(() =>
    pictureInPictureMode(document, document.createElement('video') as WebkitVideo, false),
  )
  const [androidPip, setAndroidPip] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [menuPanel, setMenuPanel] = useState<'settings' | 'chapters'>('settings')
  const settingsOpenRef = useRef(false)
  const settingsMenuRef = useRef<HTMLDivElement>(null)
  const pictureRef = useRef<HTMLDivElement>(null)
  const [playbackFeedback, setPlaybackFeedback] = useState<{
    type: 'play' | 'pause' | 'seek'
    seconds?: number
    fading?: boolean
    id: number
  } | null>(null)
  const [audioTrackIndex, setAudioTrackIndex] = useState<number | null>(null)
  const [sessionQuality, setSessionQuality] = useState(ORIGINAL_QUALITY)
  const sessionQualityRef = useRef(sessionQuality)
  sessionQualityRef.current = sessionQuality
  const changeSessionQualityRef = useRef<(quality: string) => void>(() => {})
  const [initialSubtitleChoice, setInitialSubtitleChoice] = useState<{ fileId: string; choice: SubtitleChoice } | null>(null)
  const prepareSessionRestart = useCallback(() => {
    const video = videoRef.current
    if (activeFileId && video && video.readyState >= 1 && attachedFileIdRef.current === activeFileId) {
      pendingStartRef.current = { fileId: activeFileId, time: video.currentTime, paused: video.paused }
    }
    const selectedAudio = selectedAudioIndexRef.current()
    setAudioTrackIndex(selectedAudio ?? null)
  }, [activeFileId])
  const changeAudioTrack = useCallback((trackIndex: number) => {
    prepareSessionRestart()
    setAudioTrackIndex(trackIndex)
  }, [prepareSessionRestart])

  const { seekPreview, setSeekPreview, loadTrickplay, refreshTrickplay, hasTrickplay, trickplayPreviewFor, stopTrickplayPolling } =
    useTrickplay()
  const [activeTracks, setActiveTracks] = useState<{ fileId: string; tracks: MediaFileTracks } | null>(null)
  const activeTracksRef = useRef(activeTracks)
  useEffect(() => {
    activeTracksRef.current = activeTracks
  }, [activeTracks])
  const ownTracks = activeTracks && activeTracks.fileId === activeFileId ? activeTracks.tracks : null
  const activeAudioTracks = ownTracks?.audioTracks ?? noTracks
  const activeSubtitleTracks = useMemo(() => renderableSubtitles(ownTracks?.subtitleTracks ?? noTracks), [ownTracks])

  const activeIsLocal = useMemo(() => Boolean(activeFileId && hasLocalFile(activeFileId)), [activeFileId])

  // The other parts of a stacked title are asked for once, so the seek bar marks the chapters of the whole film
  const [partChapters, setPartChapters] = useState<Record<string, Chapter[]>>({})
  useEffect(() => {
    if (!open || !timeline.multiPart) return
    let cancelled = false
    for (const part of timeline.parts) {
      const load = hasLocalFile(part.id) ? Promise.resolve(localPlaybackTracks(part.id)) : loadMediaFileTracks(part.id)
      void load.then((tracks) => {
        if (!cancelled) setPartChapters((current) => ({ ...current, [part.id]: tracks.chapters }))
      })
    }
    return () => { cancelled = true }
  }, [open, timeline])
  const chapters = useMemo(() => {
    if (!activeFileId) return []
    if (!timeline.multiPart) return timelineChapters([{ fileId: activeFileId, offset: 0, chapters: ownTracks?.chapters ?? [] }])
    return timelineChapters(
      timeline.parts.map((part, index) => ({
        fileId: part.id,
        offset: timeline.offsetOf(index),
        chapters: (part.id === activeFileId ? ownTracks?.chapters : undefined) ?? partChapters[part.id] ?? [],
      })),
    )
  }, [activeFileId, timeline, ownTracks, partChapters])
  const chaptersRef = useRef(chapters)
  chaptersRef.current = chapters

  // The viewer's change wins over the stored value until another file plays, and only the last step of a burst is saved
  const [subtitleOffsetChange, setSubtitleOffsetChange] = useState<{ fileId: string; ms: number } | null>(null)
  const subtitleOffsetMs =
    subtitleOffsetChange && subtitleOffsetChange.fileId === activeFileId ? subtitleOffsetChange.ms : ownTracks?.subtitleOffsetMs ?? 0
  const subtitleOffsetSaveRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(subtitleOffsetSaveRef.current), [])
  const changeSubtitleOffset = useCallback(
    (ms: number) => {
      const fileId = activeFileIdRef.current
      if (!fileId) return
      setSubtitleOffsetChange({ fileId, ms })
      clearTimeout(subtitleOffsetSaveRef.current)
      subtitleOffsetSaveRef.current = setTimeout(() => {
        void api.put(`/playback/subtitle-offset/${fileId}`, { offset_ms: ms }).catch(() => {})
      }, SUBTITLE_OFFSET_SAVE_MS)
    },
    [],
  )

  useEffect(() => {
    if (!open || !activeFileId) return
    if (activeTracksRef.current?.fileId === activeFileId) return
    if (activeIsLocal) {
      setActiveTracks({ fileId: activeFileId, tracks: localPlaybackTracks(activeFileId) })
      return
    }
    let cancelled = false
    void loadMediaFileTracks(activeFileId).then((tracks) => {
      if (!cancelled) setActiveTracks({ fileId: activeFileId, tracks })
    })
    return () => { cancelled = true }
  }, [open, activeFileId, activeIsLocal])

  const effectiveDefaults = useMemo<TrackDefaults>(() => {
    if (activeFileId === mediaFileId && trackDefaults) return trackDefaults
    return ownTracks?.defaults ?? trackDefaults ?? { audioLanguage: '', subtitleLanguage: '' }
  }, [activeFileId, mediaFileId, trackDefaults, ownTracks])

  const {
    qualityOptions,
    quality,
    currentLevelHeight,
    setCurrentLevelHeight,
    audioOptions,
    audioTrack,
    subtitleOptions,
    subtitleTrack,
    subtitleChoice,
    burnSubtitleIndex,
    selectedAudioStreamIndex,
    syncTracksFromHls,
    syncTracksFromDirect,
    syncTracksFromLocal,
    syncTracksFromNative,
    resetTrackOptions,
    onQualityChange,
    onAudioChange,
    onSubtitleChange,
  } = usePlayerTracks({
    fileId: activeFileId,
    initialSubtitleChoice,
    onSubtitleSessionChange: prepareSessionRestart,
    hlsRef,
    videoRef,
    audioTracks: activeAudioTracks,
    subtitleTracks: activeSubtitleTracks,
    defaultAudioLanguage: effectiveDefaults.audioLanguage,
    defaultSubtitleLanguage: effectiveDefaults.subtitleLanguage,
    defaultSubtitleForced: effectiveDefaults.subtitleForced,
    audioTrackIndex,
    sessionQuality,
    onDirectAudioChange: changeAudioTrack,
    onSessionQualityChange: (quality) => changeSessionQualityRef.current(quality),
    onTrackChange: () => {
      setSettingsOpen(false)
      resetControlsTimeout()
    },
  })

  selectedAudioIndexRef.current = selectedAudioStreamIndex
  const subtitleChoiceRef = useRef(subtitleChoice)
  subtitleChoiceRef.current = subtitleChoice
  const activeAudioTracksRef = useRef(activeAudioTracks)
  activeAudioTracksRef.current = activeAudioTracks

  const [directSubtitles, setDirectSubtitles] = useState<DirectSubtitle[]>([])
  // On the iPhone a source fails to load while track elements are present, so they join after its metadata
  const attachSubtitles = useCallback((subtitles: DirectSubtitle[]) => {
    flushSync(() => setDirectSubtitles(subtitles))
  }, [])
  const [autoplayPref, setAutoplayPref] = useState(true)
  const [countdownDefault, setCountdownDefault] = useState(10)
  const [autoSkipIntro, setAutoSkipIntro] = useState(false)
  const [subtitleAppearance, setSubtitleAppearance] = useState<SubtitleAppearance>(DEFAULT_SUBTITLE_APPEARANCE)
  const [markers, setMarkers] = useState<{ recap: SegmentMarker | null; intro: SegmentMarker | null; outro: SegmentMarker | null } | null>(null)
  const [skipNotice, setSkipNotice] = useState(false)
  const [pausedExpired, setPausedExpired] = useState<ExpiredReason | null>(null)
  const pausedExpiredRef = useRef(false)
  const autoSkippedRef = useRef<Set<string>>(new Set())
  const markersRef = useRef<typeof markers>(null)
  useEffect(() => {
    markersRef.current = markers
  }, [markers])
  const skipNoticeTimeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const [nextEpisode, setNextEpisode] = useState<AdjacentEpisode | null>(null)
  const [prevEpisode, setPrevEpisode] = useState<AdjacentEpisode | null>(null)
  const nextEpisodeRef = useRef<AdjacentEpisode | null>(null)
  useEffect(() => {
    nextEpisodeRef.current = nextEpisode
  }, [nextEpisode])
  const [countdown, setCountdown] = useState<number | null>(null)

  const prewarmRef = useRef<PrewarmState | null>(null)
  const sessionCacheRef = useRef<StreamSessionCache | null>(null)
  if (!sessionCacheRef.current) {
    sessionCacheRef.current = new StreamSessionCache({
      request: async (fileId) => ({
        quality: sessionQualityRef.current,
        audio_track_index:
          prewarmRef.current?.fileId === fileId ? prewarmRef.current.resolved?.audioTrackIndex : undefined,
        subtitle_track_index: prewarmRef.current?.fileId === fileId && prewarmRef.current.resolved?.subtitleChoice
          ? burnIndex(prewarmRef.current.resolved.subtitleChoice) ?? undefined : undefined,
        ...(await getPlaybackCapabilities()),
      }),
      onError: () => {},
    })
  }

  const discardPrewarm = useCallback(() => {
    const warm = prewarmRef.current
    prewarmRef.current = null
    if (warm) sessionCacheRef.current?.release(warm.fileId)
  }, [])

  // Sessions opened ahead for the next file were asked for at the old quality, so they go before the new one takes effect
  const changeSessionQuality = useCallback((quality: string) => {
    discardPrewarm()
    prepareSessionRestart()
    setSessionQuality(quality)
  }, [discardPrewarm, prepareSessionRestart])
  changeSessionQualityRef.current = changeSessionQuality

  const resolveCarryOver = useCallback(async (fileId: string): Promise<CarryOver> => {
    const choice = subtitleChoiceRef.current
    const audioIndex = selectedAudioIndexRef.current()
    const audioLanguage = activeAudioTracksRef.current.find((track) => track.track_index === audioIndex)?.language
    let tracks: MediaFileTracks
    if (hasLocalFile(fileId)) {
      tracks = localPlaybackTracks(fileId)
    } else {
      try {
        tracks = await fetchMediaFileTracks(fileId)
      } catch {
        return noCarryOver
      }
    }
    const audio = tracks.audioTracks.find((track) => sameLanguage(track.language, audioLanguage ?? tracks.defaults.audioLanguage))
    return {
      audioTrackIndex: audio?.default_track ? undefined : audio?.track_index ?? undefined,
      tracks,
      subtitleChoice: carrySubtitleChoice(tracks.subtitleTracks, choice),
    }
  }, [])

  const prewarmPart = useCallback(
    async (index: number) => {
      const part = timeline.partAt(index)
      if (!part || prewarmRef.current?.fileId === part.id) return
      discardPrewarm()
      const state: PrewarmState = { fileId: part.id, carry: resolveCarryOver(part.id) }
      prewarmRef.current = state
      state.resolved = await state.carry
      if (prewarmRef.current !== state) return
      state.session = sessionCacheRef.current?.ensure(part.id, true)
      const session = await state.session
      if (prewarmRef.current !== state || !session) return
      loadTrickplay(part.id, streamTokenFromUrl(session.url))
    },
    [timeline, discardPrewarm, resolveCarryOver, loadTrickplay],
  )

  const prewarmSelectionFileRef = useRef(activeFileId)
  useEffect(() => {
    const sameFile = prewarmSelectionFileRef.current === activeFileId
    prewarmSelectionFileRef.current = activeFileId
    if (sameFile || prewarmRef.current?.fileId !== activeFileId) discardPrewarm()
  }, [activeFileId, audioTrack, subtitleTrack, burnSubtitleIndex, discardPrewarm])

  useEffect(() => () => discardPrewarm(), [discardPrewarm])
  const totalDuration = timeline.multiPart && timeline.duration > 0 ? timeline.duration : duration

  const applyStoredVolume = useCallback(() => {
    const video = videoRef.current
    if (!video) return
    const state = applyPlaybackVolume(video)
    setVolume(state.volume)
    setIsMuted(state.muted)
  }, [])

  useEffect(() => {
    if (!open) return
    applyStoredVolume()
  }, [open, activeFileId, applyStoredVolume])

  const loadResumePosition = useCallback(async (fileId: string) => {
    const generation = streamGenerationRef.current
    const pending = pendingStartRef.current
    if (pending && pending.fileId !== fileId) pendingStartRef.current = null
    if (pending && pending.fileId === fileId) {
      resumeRef.current = pending.time
      resumePausedRef.current = pending.paused ?? false
      setCurrentTime(partOffsetRef.current + pending.time)
      return
    }
    resumePausedRef.current = false
    const state = hasLocalFile(fileId) ? await fetchLocalResumeState(fileId) : await fetchResumeState(fileId)
    if (generation !== streamGenerationRef.current || activeFileIdRef.current !== fileId) return
    if (state?.durationSeconds) setDuration(state.durationSeconds)
    const resumeAt = state ? state.currentTime : 0
    resumeRef.current = resumeAt
    if (partOffsetRef.current + resumeAt > 0) setCurrentTime(partOffsetRef.current + resumeAt)
  }, [])

  useEffect(() => {
    fileSwitchGenerationRef.current += 1
    switchingToRef.current = null
    if (!open) {
      setActiveFileId(undefined)
      setActiveTitle('')
      pendingStartRef.current = null
      setAudioTrackIndex(null)
      setInitialSubtitleChoice(null)
      setActiveTracks(null)
      return
    }
    setActiveFileId(mediaFileId)
    setActiveTitle(title)
    setAudioTrackIndex(null)
    setInitialSubtitleChoice(null)
    setActiveTracks(null)
    pendingStartRef.current =
      mediaFileId && initialStartTime && initialStartTime > 0
        ? { fileId: mediaFileId, time: initialStartTime }
        : null
  }, [open, mediaFileId, title, initialStartTime])

  useEffect(() => {
    if (!open) return
    let cancelled = false
    getUserPreferences().then((data) => {
      if (cancelled) return
      setAutoplayPref(data.autoplay_next)
      if (data.autoplay_countdown_seconds > 0) setCountdownDefault(data.autoplay_countdown_seconds)
      setAutoSkipIntro(Boolean(data.auto_skip_intro))
      setSubtitleAppearance({
        subtitle_size: data.subtitle_size,
        subtitle_color: data.subtitle_color,
        subtitle_background: data.subtitle_background,
      })
    }).catch(() => {})
    return () => { cancelled = true }
  }, [open])

  useEffect(() => {
    setPrevEpisode(null)
    setNextEpisode(null)
    nextEpisodeRef.current = null
    setCountdown(null)
    if (!open || !activeFileId) return
    let cancelled = false
    api.get(`/playback/next/${activeFileId}`).then(({ data }) => {
      if (!cancelled) setNextEpisode(data?.next?.media_file_id ? data.next : null)
    }).catch(() => {})
    api.get(`/playback/prev/${activeFileId}`).then(({ data }) => {
      if (!cancelled) setPrevEpisode(data?.prev?.media_file_id ? data.prev : null)
    }).catch(() => {})
    return () => { cancelled = true }
  }, [open, activeFileId])

  useEffect(() => {
    setMarkers(null)
    if (!open || !activeFileId) return
    let cancelled = false
    api.get(`/playback/markers/${activeFileId}`).then(({ data }) => {
      if (!cancelled) setMarkers({ recap: data?.recap ?? null, intro: data?.intro ?? null, outro: data?.outro ?? null })
    }).catch(() => {})
    return () => { cancelled = true }
  }, [open, activeFileId])

  const destroyHls = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current)
      reconnectTimerRef.current = null
    }
    if (hlsRef.current) {
      try {
        hlsRef.current.destroy()
      } catch {

      }
      hlsRef.current = null
    }
  }, [])

  const cleanupSession = useCallback(() => {
    const id = sessionIdRef.current
    sessionIdRef.current = null
    releaseStreamSession(id, 150)
  }, [])

  const savePlaybackState = useCallback(
    (force = false, stopped = false, ended = false): Promise<void> => {
      const video = videoRef.current
      if (!video || !activeFileId || activeFileId !== attachedFileIdRef.current) return Promise.resolve()
      const position = video.readyState === 0 ? resumeRef.current : video.currentTime
      const dur = duration || video.duration
      if (!stopped && (position <= 0 || !dur || dur <= 0)) return Promise.resolve()
      const watched = watchedFlag(ended)
      return progressRef.current.save(
        {
          mediaFileId: activeFileId,
          currentTime: ended && Number.isFinite(dur) && dur > 0 ? dur : position,
          watched,
          paused: stopped || video.paused,
          stopped,
          attemptId: attemptIdRef.current,
        },
        { force, minIntervalMs: 8000 },
      )
    },
    [activeFileId, duration],
  )

  // Keeps the modal open and paused on the remembered position, so the next play press starts a fresh session there
  const handleExpired = useCallback((reason: ExpiredReason) => {
    progressRef.current.stopPausedKeepAlive()
    if (attachedFileIdRef.current) progressRef.current.retire(attachedFileIdRef.current)
    const video = videoRef.current
    if (video && video.currentTime > 0) resumeRef.current = video.currentTime
    pausedExpiredRef.current = true
    video?.pause()
    setIsPlaying(false)
    setBuffering(false)
    destroyHls()
    cleanupSession()
    setPausedExpired(reason)
  }, [destroyHls, cleanupSession])
  useEffect(() => {
    handleExpiredRef.current = handleExpired
  }, [handleExpired])

  const handleClose = useCallback(async () => {
    fileSwitchGenerationRef.current += 1
    switchingToRef.current = null
    setCountdown(null)
    // The stop report captures the position before teardown, and the UI must not wait out a slow server
    const stopReport = savePlaybackState(true, true)
    stoppedReportRef.current = stopReport
    destroyHls()
    cleanupSession()
    onClose()
    await stopReport
    await onPlaybackEnd?.()
  }, [savePlaybackState, destroyHls, cleanupSession, onClose, onPlaybackEnd])

  const failPlayback = useCallback((key?: string, vars?: Record<string, string>) => {
    const video = videoRef.current
    if (video && video.currentTime > 0) resumeRef.current = video.currentTime
    streamGenerationRef.current += 1
    destroyHls()
    cleanupSession()
    setErrorMessage(t(key ?? failureKeyRef.current ?? (convertingRef.current ? 'player.transcodeFailed' : 'player.startFailed'), vars))
    setBuffering(false)
  }, [destroyHls, cleanupSession, t])

  const failDamaged = useCallback((damagedAt: number) => {
    damagedAtRef.current = null
    failPlayback(FILE_DAMAGED, { time: formatDuration(partOffsetRef.current + damagedAt) })
    resumeRef.current = positionBeforeDamage(damagedAt)
  }, [failPlayback])

  // Reloads the running session while its picture still plays and on the first attempt, and opens a new one otherwise
  const recoverStream = useCallback(() => {
    if (reconnectTimerRef.current) return
    const video = videoRef.current
    const playable = Boolean(video && video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA)
    if (video && video.currentTime > 0) resumeRef.current = video.currentTime
    if (playable) waitRef.current.since = Date.now()
    const attempt = ++networkErrorCountRef.current
    if (!retriesLeft(waitRef.current, attempt, Date.now())) {
      failPlayback()
      return
    }
    if (!playable) setBuffering(true)
    waitRef.current.attached = false
    const generation = streamGenerationRef.current
    reconnectTimerRef.current = setTimeout(() => {
      reconnectTimerRef.current = null
      if (streamGenerationRef.current !== generation) return
      const hls = hlsRef.current
      if (hls?.levels.length && (playable || attempt === 1)) {
        waitRef.current.attached = true
        waitRef.current.attemptAt = Date.now()
        hls.startLoad(video?.currentTime || -1)
      } else {
        startStreamRef.current()
      }
    }, Math.min(8000, 500 * 2 ** Math.min(attempt - 1, 4)))
  }, [failPlayback])

  const startStream = useCallback(async () => {
    const fileId = activeFileId
    if (!fileId) return
    const resumeAt = resumeRef.current
    const resumePaused = resumePausedRef.current
    const previousAttempt = attachedFileIdRef.current === fileId && !pausedExpiredRef.current ? attemptIdRef.current : undefined
    const generation = ++streamGenerationRef.current
    setBuffering(true)
    setErrorMessage(null)
    setCountdown(null)
    pausedExpiredRef.current = false
    setPausedExpired(null)
    recoveryPositionRef.current = resumeAt
    waitRef.current.attached = false
    convertingRef.current = false
    cleanupSession()
    destroyHls()
    attachSubtitles([])
    const attached = videoRef.current
    if (attached?.src) {
      attached.pause()
      attached.removeAttribute('src')
      attached.load()
    }
    progressRef.current.reset()
    attemptIdRef.current = undefined

    if (partOffsetRef.current + resumeAt > 0) setCurrentTime(partOffsetRef.current + resumeAt)

    const local = await resolveLocalSource(fileId)
    if (streamGenerationRef.current !== generation) return
    if (local && burnSubtitleIndex === null) {
      if (local.durationSeconds) setDuration(local.durationSeconds)
      resetTrackOptions()
      const video = videoRef.current
      if (!video) return
      applyStoredVolume()
      attachedFileIdRef.current = fileId
      waitRef.current.attached = true
      waitRef.current.attemptAt = Date.now()
      video.src = local.url
      video.addEventListener(
        'error',
        () => {
          if (streamGenerationRef.current !== generation) return
          setErrorMessage(t('player.startFailed'))
          setBuffering(false)
        },
        { once: true },
      )
      video.addEventListener(
        'loadedmetadata',
        () => {
          if (streamGenerationRef.current !== generation) return
          attachSubtitles(local.subtitles)
          syncTracksFromLocal(video, local.subtitles)
          if (resumeAt > 0) {
            try {
              video.currentTime = resumeAt
              setCurrentTime(partOffsetRef.current + resumeAt)
            } catch {}
          }
          pendingStartRef.current = null
          if (!resumePaused) video.play().catch(() => {})
        },
        { once: true },
      )
      return
    }

    await pendingSessionRef.current?.catch(() => null)
    await stoppedReportRef.current
    if (streamGenerationRef.current !== generation) return
    const warm = prewarmRef.current
    const warmMatches = warm?.fileId === fileId &&
      (warm.resolved?.audioTrackIndex ?? null) === audioTrackIndex &&
      (warm.resolved?.subtitleChoice ? burnIndex(warm.resolved.subtitleChoice) : null) === burnSubtitleIndex
    if (!warmMatches) sessionCacheRef.current?.release(fileId)
    const prewarmed = warmMatches ? sessionCacheRef.current?.take(fileId) : undefined
    if (prewarmRef.current?.fileId === fileId) prewarmRef.current = null
    const pending = (async () => {
      const warmed = prewarmed ? await prewarmed : null
      return warmed ?? openStreamSession({
        media_file_id: fileId,
        previous_attempt_id: previousAttempt,
        force_hls: directFailuresRef.current >= 2 || undefined,
        quality: sessionQuality,
        ...(await getPlaybackCapabilities()),
        audio_track_index: audioTrackIndex ?? undefined,
        subtitle_track_index: burnSubtitleIndex ?? undefined,
      })
    })().then(async (opened) => {
      if (streamGenerationRef.current !== generation || activeFileIdRef.current !== fileId) {
        await retireStreamSession(fileId, opened, resumeAt)
        return null
      }
      return opened
    })
    pendingSessionRef.current = pending
    let session: StreamSession | null
    try {
      session = await pending
    } catch (err) {
      if (streamGenerationRef.current !== generation) return
      const response = (err as { response?: { status?: number; data?: { status?: string; reason?: string } } })?.response
      if (response?.status === 409 && response.data?.status === 'expired') {
        handleExpiredRef.current(expiredReason(response.data.reason ?? 'ended'))
        setBuffering(false)
        return
      }
      const limit = streamLimitFromError(err)
      if (limit !== null) {
        setErrorMessage(t('player.streamLimitReached', { limit }))
      } else if (stoppedByAdminError(err)) {
        setErrorMessage(t('player.stoppedByAdmin'))
      } else {
        const failure = sessionFailure(err)
        failureKeyRef.current = failure.key
        if (failure.final) failPlayback(failure.key ?? 'player.startFailed')
        else recoverStream()
        return
      }
      setBuffering(false)
      return
    } finally {
      if (pendingSessionRef.current === pending) pendingSessionRef.current = null
    }
    if (!session) return

    if (streamGenerationRef.current !== generation || activeFileIdRef.current !== fileId) {
      await retireStreamSession(fileId, session, resumeAt)
      return
    }

    if (session.sessionId) sessionIdRef.current = session.sessionId
    attemptIdRef.current = session.attemptId
    if (session.duration) setDuration(session.duration)
    convertingRef.current = session.format === 'hls'
    damagedAtRef.current = null
    if (session.damagedAt != null && endsInDamage(session.damagedAt, resumeAt)) {
      failDamaged(session.damagedAt)
      return
    }
    waitRef.current.attached = true
    waitRef.current.attemptAt = Date.now()

    const url = session.url
    loadTrickplay(fileId, streamTokenFromUrl(url))

    const video = videoRef.current
    if (!video) return
    applyStoredVolume()

    const seekAndPlay = () => {
      if (streamGenerationRef.current !== generation) return
      if (resumeAt > 0) {
        try {
          video.currentTime = resumeAt
          setCurrentTime(partOffsetRef.current + resumeAt)
        } catch {

        }
      }
      pendingStartRef.current = null
      if (!resumePaused) video.play().catch(() => {})
    }

    const sessionSubtitles: DirectSubtitle[] = Array.isArray(session.subtitles) ? (session.subtitles as DirectSubtitle[]) : []
    const directSubs = session.format === 'mp4' ? sessionSubtitles : []

    const HlsMod = session.format === 'hls' ? (await import('hls.js')).default : null
    if (streamGenerationRef.current !== generation) return
    if (HlsMod?.isSupported()) {
      const Hls = HlsMod
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        maxBufferLength: 30,
        backBufferLength: 90,
        startPosition: resumeAt > 0 ? resumeAt : -1,
        capLevelToPlayerSize: true,
        autoStartLoad: false,
        abrEwmaDefaultEstimate: 6_000_000,
        fragLoadPolicy: {
          default: {
            maxTimeToFirstByteMs: FIRST_PICTURE_MS,
            maxLoadTimeMs: 120_000,
            timeoutRetry: null,
            errorRetry: { maxNumRetry: 2, retryDelayMs: 1000, maxRetryDelayMs: 4000 },
          },
        },
        ...(isNativeApp() ? { loader: NativeFetchLoader as never } : {}),
      })
      hlsRef.current = hls
      hls.subtitleDisplay = false
      attachedFileIdRef.current = fileId
      hls.attachMedia(video)
      hls.on(Hls.Events.MEDIA_ATTACHED, () => hls.loadSource(url))
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        const playerHeight = (video.clientHeight || window.innerHeight) * (window.devicePixelRatio || 1)
        const level = startLevelFor(hls.levels.map((l) => l.height), playerHeight)
        // hls.js reads startLevel once, at startLoad, so the pick has to land before the first fragment request
        if (level >= 0) hls.startLevel = level
        hls.startLoad(resumeAt > 0 ? resumeAt : -1)
        syncTracksFromHls(hls)
        seekAndPlay()
      })
      hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, () => syncTracksFromHls(hls))
      hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, () => syncTracksFromHls(hls))
      hls.on(Hls.Events.LEVEL_SWITCHED, (_e, data) => {
        const quality = pictureQuality(hls.levels?.[data.level] ?? {})
        if (quality) setCurrentLevelHeight(quality)
      })
      const recoverMedia = () => {
        hls.recoverMediaError()
        // hls.js only restarts a recovery on its own once the media has a position, and autoStartLoad is off
        if (!video.currentTime) hls.startLoad(resumeAt > 0 ? resumeAt : -1)
      }
      let tracedErrors = 0
      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (!data.fatal) {
          const worthATrace =
            data.details === Hls.ErrorDetails.FRAG_PARSING_ERROR ||
            data.details === Hls.ErrorDetails.BUFFER_SEEK_OVER_HOLE
          if (worthATrace && tracedErrors < 20) {
            tracedErrors += 1
            const at = (videoRef.current?.currentTime ?? 0).toFixed(1)
            logNative(`hls ${data.details} at ${at}s level ${hls.currentLevel} ${data.reason ?? data.error?.message ?? ''}`)
          }
          return
        }
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          const step = networkErrorStep(data.response?.code)
          if (step === 'limit') {
            setBuffering(false)
            void streamLimitFromLoaderResponse(data.networkDetails).then((limit) => {
              if (hlsRef.current === hls) setErrorMessage(t('player.streamLimitReached', { limit }))
            })
            return
          }
          if (step === 'refused') {
            setBuffering(false)
            void loaderError(data.networkDetails).then(({ code }) => {
              if (hlsRef.current !== hls) return
              setErrorMessage(t(code === STOPPED_BY_ADMIN ? 'player.stoppedByAdmin' : 'player.transcodeFailed'))
            })
            return
          }
          void loaderError(data.networkDetails).then(({ code, damagedAt }) => {
            if (hlsRef.current !== hls) return
            if (code === FILE_DAMAGED) {
              damagedAtRef.current = damagedAt ?? video.currentTime
              return
            }
            const reason = failureReason(code)
            if (reason) failureKeyRef.current = reason.key
            if (reason?.final) failPlayback(reason.key)
            else recoverStream()
          })
        } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          mediaErrorCountRef.current += 1
          const step = mediaErrorStep(mediaErrorCountRef.current)
          if (step === 'recover') {
            recoverMedia()
          } else if (step === 'swap') {
            hls.swapAudioCodec()
            recoverMedia()
          } else {
            setErrorMessage(t('player.streamError'))
            setBuffering(false)
          }
        } else {
          setErrorMessage(t('player.streamError'))
          setBuffering(false)
        }
      })
    } else {
      const nativeHls = session.format === 'hls'
      attachedFileIdRef.current = fileId
      video.src = url
      // Safari sometimes fills the rendition lists a beat after metadata load, so canplay re-reads them
      const syncNative = () => {
        if (streamGenerationRef.current !== generation) return
        syncTracksFromNative(video, sessionSubtitles, session.sourceHeight)
      }
      video.addEventListener(
        'loadedmetadata',
        () => {
          if (streamGenerationRef.current !== generation) return
          if (nativeHls) syncNative()
          else {
            attachSubtitles(directSubs)
            syncTracksFromDirect(directSubs, session.sourceHeight)
          }
          seekAndPlay()
        },
        { once: true },
      )
      if (nativeHls) video.addEventListener('canplay', syncNative, { once: true })
      // Retry once before asking for HLS, and stop if the fallback fails
      video.addEventListener(
        'error',
        () => {
          if (streamGenerationRef.current !== generation) return
          if (video.currentTime > 0 || video.readyState >= 1) resumeRef.current = video.currentTime
          if (directFailuresRef.current >= 2 || (nativeHls && directFailuresRef.current > 0)) {
            setErrorMessage(t('player.startFailed'))
            setBuffering(false)
            return
          }
          // Decode and format errors need a compatible stream immediately
          const incompatible = video.error?.code === 3 || video.error?.code === 4
          directFailuresRef.current = incompatible ? 2 : directFailuresRef.current + 1
          startStreamRef.current()
        },
        { once: true },
      )
    }
  }, [activeFileId, audioTrackIndex, burnSubtitleIndex, sessionQuality, applyStoredVolume, attachSubtitles, cleanupSession, destroyHls, failDamaged, failPlayback, recoverStream, loadTrickplay, resetTrackOptions, setCurrentLevelHeight, syncTracksFromDirect, syncTracksFromHls, syncTracksFromLocal, syncTracksFromNative, t])

  useEffect(() => {
    startStreamRef.current = startStream
  }, [startStream])

  const retryPlayback = () => {
    networkErrorCountRef.current = 0
    mediaErrorCountRef.current = 0
    directFailuresRef.current = 0
    failureKeyRef.current = null
    resumePausedRef.current = false
    startStreamRef.current()
  }

  // Track lists and the stored position load first, and the picture is black until then
  useEffect(() => {
    if (open && activeFileId) setBuffering(true)
  }, [open, activeFileId])

  useEffect(() => {
    if (!open || !buffering) return
    waitRef.current = { ...newPlaybackWait(Date.now(), waitRef.current.played), attached: waitRef.current.attached }
    const timer = setInterval(() => {
      const now = Date.now()
      const wait = waitRef.current
      const damagedAt = damagedAtRef.current
      if (damagedAt !== null) {
        damagedAtRef.current = null
        if (endsInDamage(damagedAt, videoRef.current?.currentTime || resumeRef.current)) failDamaged(damagedAt)
        else recoverStream()
        return
      }
      if (resumePausedRef.current) wait.since = wait.attemptAt = now
      setSlowConversion(convertingRef.current && isSlowWait(wait, now))
      const step = waitStep(wait, now, !convertingRef.current || hlsRef.current !== null)
      if (step === 'fail') failPlayback()
      else if (step === 'reopen') recoverStream()
    }, 1000)
    return () => {
      clearInterval(timer)
      setSlowConversion(false)
    }
  }, [open, buffering, failDamaged, failPlayback, recoverStream])

  const stopMusic = useMusicPlayerOptional()?.stop
  useEffect(() => {
    if (open) stopMusic?.()
  }, [open, stopMusic])

  useEffect(() => {
    if (!open || !activeFileId || !ownTracks) return
    let cancelled = false
    directFailuresRef.current = 0
    networkErrorCountRef.current = 0
    mediaErrorCountRef.current = 0
    failureKeyRef.current = null
    waitRef.current = newPlaybackWait(Date.now())
    loadResumePosition(activeFileId).then(() => {
      if (!cancelled) startStream()
    })
    return () => {
      cancelled = true
      streamGenerationRef.current += 1
      destroyHls()
      cleanupSession()
      stopTrickplayPolling()
    }
  }, [open, activeFileId, ownTracks, cleanupSession, destroyHls, loadResumePosition, startStream, stopTrickplayPolling])

  useEffect(() => {
    if (open) return
    attemptIdRef.current = undefined
    attachedFileIdRef.current = undefined
    destroyHls()
    cleanupSession()
    discardPrewarm()
    const video = videoRef.current
    if (video) {
      video.pause()
      video.removeAttribute('src')
      video.load()
    }
    setCurrentTime(0)
    setDuration(0)
    setBufferedEnd(0)
    setBuffering(false)
    setCurrentLevelHeight(null)
    setErrorMessage(null)
    resetTrackOptions()
    setSessionQuality(ORIGINAL_QUALITY)
    pausedExpiredRef.current = false
    setPausedExpired(null)
    setNextEpisode(null)
    setPrevEpisode(null)
    setCountdown(null)
    setShowControls(true)
    setSettingsOpen(false)
    lockedRef.current = false
    setControlsLocked(false)
    setLockHintVisible(false)
  }, [open, destroyHls, cleanupSession, discardPrewarm, resetTrackOptions, setCurrentLevelHeight])

  const updateBuffered = useCallback((video: HTMLVideoElement) => {
    if (!video.duration) return
    const offset = partOffsetRef.current
    for (let i = 0; i < video.buffered.length; i++) {
      if (video.buffered.start(i) <= video.currentTime && video.currentTime <= video.buffered.end(i)) {
        setBufferedEnd(offset + video.buffered.end(i))
        return
      }
    }
    setBufferedEnd(offset + video.currentTime)
  }, [])

  const maybeAutoplayNext = useCallback(() => {
    if (!autoplayPref || !activeFileId) return
    if (nextEpisodeRef.current) setCountdown(countdownDefault)
  }, [autoplayPref, activeFileId, countdownDefault])

  const switchToFile = useCallback(
    async (
      fileId: string,
      options: { localTime: number; partDuration: number; title?: string; awaitStopped: boolean; fromStart?: boolean; paused?: boolean },
    ) => {
      const generation = ++fileSwitchGenerationRef.current
      switchingToRef.current = fileId
      setCountdown(null)
      const stoppedSave = savePlaybackState(true, true, options.fromStart)
      stoppedReportRef.current = stoppedSave
      progressRef.current.stopPausedKeepAlive()
      // Only a new server session has to wait for the stop, a downloaded file must not wait on a dead network
      if (options.awaitStopped && !hasLocalFile(fileId)) await stoppedSave
      if (generation !== fileSwitchGenerationRef.current) return
      const warm = prewarmRef.current?.fileId === fileId ? prewarmRef.current : null
      const carry = await (warm ? warm.carry : resolveCarryOver(fileId))
      if (generation !== fileSwitchGenerationRef.current) return
      const index = timeline.indexOf(fileId)
      resumeRef.current = options.localTime
      // Only a start the caller knows is pinned, so a file the viewer picked keeps its stored position
      pendingStartRef.current =
        index >= 0 || options.fromStart ? { fileId, time: options.localTime, paused: options.paused ?? false } : null
      setDuration(options.partDuration)
      setCurrentTime(timeline.globalTimeOf(index, options.localTime))
      setAudioTrackIndex(carry.audioTrackIndex ?? null)
      // Without a carried choice the next file uses its own default
      if (carry.subtitleChoice) setInitialSubtitleChoice({ fileId, choice: carry.subtitleChoice })
      else setInitialSubtitleChoice(null)
      if (carry.tracks) setActiveTracks({ fileId, tracks: carry.tracks })
      if (options.title !== undefined) setActiveTitle(options.title)
      setActiveFileId(fileId)
    },
    [savePlaybackState, resolveCarryOver, timeline],
  )

  const switchToPart = useCallback(
    (index: number, localTime: number, paused = false) => {
      const part = timeline.partAt(index)
      if (!part || switchingToRef.current === part.id) return
      void switchToFile(part.id, {
        localTime,
        paused,
        partDuration: part.durationSeconds ?? 0,
        awaitStopped: false,
      })
    },
    [timeline, switchToFile],
  )

  // Episodes reached by finishing the previous one start at zero, a picked one resumes as it would from the series page
  const switchEpisode = useCallback(
    (ep: AdjacentEpisode, fromStart = false) => {
      const composed = formatEpisodeTitle(seriesTitle ?? '', ep.season_number, ep.episode_number, ep.title)
      void switchToFile(ep.media_file_id, {
        localTime: 0,
        partDuration: 0,
        title: composed || t('player.episodeFallback'),
        awaitStopped: true,
        fromStart,
      })
    },
    [switchToFile, seriesTitle, t],
  )

  useEffect(() => {
    const video = videoRef.current
    if (!video || !open) return
    const reporter = progressRef.current

    const onTime = () => {
      const local = video.currentTime
      // Only advancing playback replenishes the retry budget
      if (!video.paused && !video.seeking && local >= recoveryPositionRef.current + 5) {
        networkErrorCountRef.current = 0
        mediaErrorCountRef.current = 0
        if (directFailuresRef.current === 1) directFailuresRef.current = 0
        recoveryPositionRef.current = local
      }
      setCurrentTime(partOffset + local)
      updateBuffered(video)
      savePlaybackState(false)
      setMediaPositionState({ duration: totalDuration || video.duration, position: partOffset + local })
      if (nextPartIndex < 0) return
      const partDuration =
        video.duration && Number.isFinite(video.duration)
          ? video.duration
          : (timeline.partAt(partIndex)?.durationSeconds ?? 0)
      if (partDuration <= 0) return
      const remaining = partDuration - local
      if (remaining > PREWARM_LEAD_SECONDS) return
      void prewarmPart(nextPartIndex)
      if (!video.paused && remaining <= PART_SWAP_MARGIN_SECONDS) switchToPart(nextPartIndex, 0)
    }
    const onPlay = () => {
      resumePausedRef.current = false
      setIsPlaying(true)
      reporter.stopPausedKeepAlive()
      reporter.reset()
      savePlaybackState(true)
      setMediaPlaybackState('playing')
    }
    const onPause = () => {
      // Reopening a stream clears the source and pauses the element on its own, which is not the viewer's wish
      if (video.src) resumePausedRef.current = true
      setIsPlaying(false)
      savePlaybackState(true)
      if (activeFileId && !pausedExpiredRef.current) reporter.startPausedKeepAlive(activeFileId, () => savePlaybackState(true))
      setMediaPlaybackState('paused')
    }
    const onVolume = () => {
      setIsMuted(video.muted)
      setVolume(video.volume)
      writePlaybackVolume({ volume: video.volume, muted: video.muted })
    }
    const onDuration = () => {
      if (video.duration && video.duration > 0 && !Number.isNaN(video.duration) && Number.isFinite(video.duration)) {
        setDuration((d) => (d > 0 ? d : video.duration))
      }
    }
    const onEnded = () => {
      if (switchingToRef.current || activeFileIdRef.current !== activeFileId) return
      reporter.stopPausedKeepAlive()
      if (nextPartIndex >= 0) {
        switchToPart(nextPartIndex, 0)
        return
      }
      savePlaybackState(true, true, true)
      maybeAutoplayNext()
    }
    const onWaiting = () => setBuffering(true)
    const onPlaying = () => {
      waitRef.current.played = true
      failureKeyRef.current = null
      setBuffering(false)
    }
    const onCanPlay = () => setBuffering(false)
    const onSeeking = () => {
      setBuffering(true)
      updateBuffered(video)
    }
    const onSeeked = () => {
      if (!video.paused) setBuffering(false)
      updateBuffered(video)
    }
    const onProgress = () => updateBuffered(video)

    video.addEventListener('timeupdate', onTime)
    video.addEventListener('play', onPlay)
    video.addEventListener('pause', onPause)
    video.addEventListener('volumechange', onVolume)
    video.addEventListener('durationchange', onDuration)
    video.addEventListener('ended', onEnded)
    video.addEventListener('waiting', onWaiting)
    video.addEventListener('playing', onPlaying)
    video.addEventListener('canplay', onCanPlay)
    video.addEventListener('seeking', onSeeking)
    video.addEventListener('seeked', onSeeked)
    video.addEventListener('progress', onProgress)

    return () => {
      video.removeEventListener('timeupdate', onTime)
      video.removeEventListener('play', onPlay)
      video.removeEventListener('pause', onPause)
      video.removeEventListener('volumechange', onVolume)
      video.removeEventListener('durationchange', onDuration)
      video.removeEventListener('ended', onEnded)
      video.removeEventListener('waiting', onWaiting)
      video.removeEventListener('playing', onPlaying)
      video.removeEventListener('canplay', onCanPlay)
      video.removeEventListener('seeking', onSeeking)
      video.removeEventListener('seeked', onSeeked)
      video.removeEventListener('progress', onProgress)
      reporter.stopPausedKeepAlive()
      savePlaybackState(true)
    }

  }, [open, activeFileId, totalDuration, maybeAutoplayNext, savePlaybackState, updateBuffered, partOffset, partIndex, nextPartIndex, timeline, prewarmPart, switchToPart])

  useEffect(() => {
    if (countdown === null) return
    if (countdown <= 0) {
      if (nextEpisode) switchEpisode(nextEpisode, true)
      setCountdown(null)
      setNextEpisode(null)
      return
    }
    const timer = setTimeout(() => setCountdown((c) => (c === null ? null : c - 1)), 1000)
    return () => clearTimeout(timer)

  }, [countdown, nextEpisode, switchEpisode])

  const hideControls = useCallback(() => {
    if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current)
    setShowControls(false)
    setSettingsOpen(false)
  }, [])

  const showLockHint = useCallback(() => {
    if (lockHintTimeoutRef.current) clearTimeout(lockHintTimeoutRef.current)
    setLockHintVisible(true)
    lockHintTimeoutRef.current = setTimeout(() => setLockHintVisible(false), LOCK_HINT_MS)
  }, [])

  // An open settings menu holds the controls up, so reading it or a native select picker never hides them
  const armControlsTimeout = useCallback(() => {
    if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current)
    const video = videoRef.current
    if (video && !video.paused && !settingsOpenRef.current) {
      controlsTimeoutRef.current = setTimeout(hideControls, CONTROLS_HIDE_MS)
    }
  }, [hideControls])

  // While locked every gesture that would show the controls only shows the padlock
  const resetControlsTimeout = useCallback(() => {
    if (lockedRef.current) {
      showLockHint()
      return
    }
    setShowControls(true)
    armControlsTimeout()
  }, [armControlsTimeout, showLockHint])

  useEffect(() => {
    settingsOpenRef.current = settingsOpen
    if (settingsOpen) clearTimeout(controlsTimeoutRef.current)
    else if (showControls) armControlsTimeout()
  }, [settingsOpen, showControls, armControlsTimeout])

  useEffect(() => {
    if (!settingsOpen) return
    const closeOutside = (event: PointerEvent) => {
      const target = event.target as Node
      // The picture closes the menu in its own tap handler, so that tap does not also play, pause or hide the controls
      if (settingsMenuRef.current?.contains(target) || pictureRef.current?.contains(target)) return
      setSettingsOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside, true)
    return () => document.removeEventListener('pointerdown', closeOutside, true)
  }, [settingsOpen])

  const lockControls = useCallback(() => {
    lockedRef.current = true
    setControlsLocked(true)
    hideControls()
    showLockHint()
  }, [hideControls, showLockHint])

  useEffect(() => {
    if (!open || !controlsLocked) return
    void requestScreenPinning()
    return () => { void releaseScreenPinning() }
  }, [open, controlsLocked])

  const unlockControls = useCallback(() => {
    lockedRef.current = false
    setControlsLocked(false)
    setLockHintVisible(false)
    resetControlsTimeout()
  }, [resetControlsTimeout])

  useEffect(
    () => () => {
      clearTimeout(controlsTimeoutRef.current)
      clearTimeout(feedbackTimeoutRef.current)
      clearTimeout(lockHintTimeoutRef.current)
      clearTimeout(skipNoticeTimeoutRef.current)
    },
    [],
  )

  useEffect(() => {
    if (open) resetControlsTimeout()
  }, [open, resetControlsTimeout])

  const feedbackIdRef = useRef(0)
  const showPlaybackFeedback = useCallback((type: 'play' | 'pause') => {
    if (feedbackTimeoutRef.current) clearTimeout(feedbackTimeoutRef.current)
    feedbackIdRef.current += 1
    setPlaybackFeedback({ type, id: feedbackIdRef.current })
    feedbackTimeoutRef.current = setTimeout(() => setPlaybackFeedback(null), FEEDBACK_MS)
  }, [])

  const showSeekFeedback = useCallback((seconds: number) => {
    if (feedbackTimeoutRef.current) clearTimeout(feedbackTimeoutRef.current)
    if (seconds === 0) {
      setPlaybackFeedback((current) => (current ? { ...current, fading: true } : null))
      feedbackTimeoutRef.current = setTimeout(() => setPlaybackFeedback(null), FEEDBACK_MS)
      return
    }
    feedbackIdRef.current += 1
    setPlaybackFeedback({ type: 'seek', seconds, id: feedbackIdRef.current })
  }, [])

  const [nativeShell] = useState(() => isNativeApp())
  const [fullscreen] = useState(() =>
    nativeShell ? null : fullscreenMode(screenfull.isEnabled, document.createElement('video') as WebkitVideo),
  )
  const toggleFullscreen = useCallback(() => {
    if (fullscreen === 'video') {
      const video = videoRef.current as WebkitVideo | null
      // WebKit throws when asked before the video has its metadata
      if (video?.webkitSupportsFullscreen) video.webkitEnterFullscreen?.()
      return
    }
    if (!fullscreen || !containerRef.current) return
    if (screenfull.isFullscreen) void screenfull.exit()
    else void screenfull.request(containerRef.current).catch(() => {})
  }, [fullscreen])

  const lastBarClickAt = useRef(0)
  // Bars and gradients sit above the tap layer, so their bare background takes the touch that hides the controls and the double click for fullscreen
  const handleBareTap = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      if ((event.target as Element).closest('button, a, input, select, textarea, label, [data-player-control]')) return
      if (event.pointerType !== 'mouse') {
        hideControls()
        return
      }
      if (event.button !== 0) return
      const click = mouseClick(lastBarClickAt.current, Date.now())
      lastBarClickAt.current = click.lastAt
      if (click.double) toggleFullscreen()
    },
    [hideControls, toggleFullscreen],
  )

  useEffect(() => {
    if (!open || fullscreen !== 'element') return
    const sync = () => setIsFullscreen(screenfull.isFullscreen)
    screenfull.on('change', sync)
    return () => {
      screenfull.off('change', sync)
      setIsFullscreen(false)
      if (screenfull.isFullscreen) void screenfull.exit().catch(() => {})
    }
  }, [open, fullscreen])

  useEffect(() => {
    if (!open || !nativeShell) return
    void lockLandscape()
    void hideSystemBars()
    return () => {
      void lockPortrait()
      void showSystemBars()
    }
  }, [open, nativeShell])

  const dismiss = () => {
    if (lockedRef.current) {
      showLockHint()
    } else if (settingsOpen) {
      setSettingsOpen(false)
    } else if (screenfull.isEnabled && screenfull.isFullscreen) {
      void screenfull.exit().catch(() => {})
    } else {
      void handleClose()
    }
  }
  useBackHandler(open, dismiss)
  useEscapeClose(open, dismiss)
  useFocusTrap(open, containerRef, 'panel')

  const togglePictureInPicture = useCallback(async () => {
    const video = videoRef.current as WebkitVideo | null
    if (!video || !pipMode) return
    try {
      if (pipMode === 'android') {
        await enterAndroidPictureInPicture(video.videoWidth, video.videoHeight)
      } else if (pipMode === 'webkit') {
        video.webkitSetPresentationMode?.(video.webkitPresentationMode === 'picture-in-picture' ? 'inline' : 'picture-in-picture')
      } else if (document.pictureInPictureElement) {
        await document.exitPictureInPicture()
      } else if (!video.disablePictureInPicture && typeof video.requestPictureInPicture === 'function') {
        await video.requestPictureInPicture()
      }
    } catch {

    }
    resetControlsTimeout()
  }, [resetControlsTimeout, pipMode])

  useEffect(() => {
    if (pipMode) return
    let current = true
    void androidPictureInPictureSupported().then((supported) => {
      if (current && supported) setPipMode('android')
    })
    return () => {
      current = false
    }
  }, [pipMode])

  useEffect(() => {
    if (pipMode !== 'android') return
    return onAndroidPictureInPicture(setAndroidPip)
  }, [pipMode])

  // Leaving the app takes only a playing film into the small window, never a paused one or a closed player
  useEffect(() => {
    if (pipMode !== 'android') return
    const video = videoRef.current
    void setAndroidPictureInPictureAutoEnter(open && isPlaying, video?.videoWidth ?? 0, video?.videoHeight ?? 0)
  }, [pipMode, open, isPlaying])

  useEffect(() => () => void setAndroidPictureInPictureAutoEnter(false, 0, 0), [])

  const togglePlay = useCallback(() => {
    const video = videoRef.current
    if (!video) return
    if (pausedExpiredRef.current) {
      showPlaybackFeedback('play')
      resumePausedRef.current = false
      startStreamRef.current()
      return
    }
    if (video.paused) {
      showPlaybackFeedback('play')
      video.play().catch(() => {})
    } else {
      showPlaybackFeedback('pause')
      video.pause()
    }
  }, [showPlaybackFeedback])

  const seekTo = useCallback(
    (seconds: number) => {
      const video = videoRef.current
      if (!video) return
      const target = Math.max(0, Math.min(seconds, totalDuration || video.duration || seconds))
      const intro = markersRef.current?.intro
      const fileId = activeFileIdRef.current
      const local = target - partOffset
      if (intro && fileId && local >= intro.start && local < intro.end) {
        autoSkippedRef.current.add(fileId)
      }
      if (timeline.multiPart) {
        const position = timeline.locate(target)
        if (position.index >= 0 && position.index !== partIndex) {
          setCurrentTime(target)
          setBuffering(true)
          switchToPart(position.index, position.localTime, video.paused)
          resetControlsTimeout()
          return
        }
      }
      let nextTime = target - partOffset
      if (video.seekable.length > 0) {
        const start = video.seekable.start(0)
        const end = video.seekable.end(video.seekable.length - 1)
        nextTime = Math.max(start, Math.min(nextTime, Math.max(start, end - 0.1)))
      }
      if (Math.abs(video.currentTime - nextTime) < 0.05) {
        setCurrentTime(partOffset + nextTime)
        resetControlsTimeout()
        return
      }
      setBuffering(true)
      video.currentTime = nextTime
      setCurrentTime(partOffset + nextTime)
      resetControlsTimeout()
    },
    [totalDuration, timeline, partIndex, partOffset, switchToPart, resetControlsTimeout],
  )

  const localTime = currentTime - partOffset
  const showSkipRecap = Boolean(
    markers?.recap && localTime >= markers.recap.start && localTime < markers.recap.end - 1,
  )
  const showSkipIntro = Boolean(
    !showSkipRecap &&
      markers?.intro &&
      localTime >= markers.intro.start &&
      localTime < markers.intro.end - 1,
  )
  const showSkipOutro = Boolean(
    isLastPart &&
      markers?.outro &&
      localTime >= markers.outro.start &&
      localTime < Math.min(markers.outro.end, duration || Infinity) &&
      countdown === null,
  )

  useEffect(() => {
    if (!autoSkipIntro || !markers?.intro || !activeFileId) return
    if (localTime < markers.intro.start || localTime >= markers.intro.end - 1) return
    if (autoSkippedRef.current.has(activeFileId)) return
    autoSkippedRef.current.add(activeFileId)
    seekTo(partOffset + markers.intro.end)
    setSkipNotice(true)
    if (skipNoticeTimeoutRef.current) clearTimeout(skipNoticeTimeoutRef.current)
    skipNoticeTimeoutRef.current = setTimeout(() => setSkipNotice(false), 2500)
  }, [autoSkipIntro, markers, activeFileId, localTime, partOffset, seekTo])

  const skipCurrentSegment = useCallback(() => {
    if (showSkipRecap && markers?.recap) {
      seekTo(partOffset + markers.recap.end)
      return
    }
    if (showSkipIntro && markers?.intro) {
      if (activeFileId) autoSkippedRef.current.add(activeFileId)
      seekTo(partOffset + markers.intro.end)
      return
    }
    if (markers?.outro) {
      if (nextEpisode) switchEpisode(nextEpisode, true)
      else seekTo(partOffset + outroSkipTarget(markers.outro.end, totalDuration - partOffset))
    }
  }, [showSkipRecap, showSkipIntro, markers, activeFileId, partOffset, seekTo, nextEpisode, switchEpisode, totalDuration])

  useEffect(() => {
    if (!open) return
    return () => {
      void setMediaPlaybackState('none')
    }
  }, [open])

  const { isOffline } = useOffline()
  // Only offline, where the server poster cannot load and a WebKit lock screen gets no cover either way
  const lockScreenPoster = useLocalArtwork(isOffline && activeFileId ? getLocalFileSnapshot(activeFileId)?.item.artwork?.poster : undefined)

  useEffect(() => {
    if (!open) return
    const whenUnlocked = (action: (details: MediaActionDetails) => void) => (details: MediaActionDetails) => {
      if (lockedRef.current) {
        showLockHint()
        return
      }
      action(details)
    }
    setMediaMetadata({
      title: activeTitle || undefined,
      artist: seriesTitle || undefined,
      artworkUrl: resolveAssetUrl(posterUrl, undefined, undefined, 480),
      mediaFileId: activeFileId,
      localArtworkUrl: lockScreenPoster ?? undefined,
    })
    setMediaActionHandler('play', whenUnlocked(() => { if (videoRef.current?.paused) togglePlay() }))
    setMediaActionHandler('pause', whenUnlocked(() => { if (videoRef.current && !videoRef.current.paused) togglePlay() }))
    setMediaActionHandler('seekto', whenUnlocked((d) => {
      if (typeof d.seekTime === 'number') seekTo(d.seekTime)
    }))
    setMediaActionHandler('nexttrack', nextEpisode ? whenUnlocked(() => switchEpisode(nextEpisode)) : null)
    setMediaActionHandler('previoustrack', prevEpisode ? whenUnlocked(() => switchEpisode(prevEpisode)) : null)
    setMediaActionHandler('seekbackward', whenUnlocked(() =>
      seekTo(partOffset + (videoRef.current?.currentTime ?? 0) - SEEK_STEP_SECONDS),
    ))
    setMediaActionHandler('seekforward', whenUnlocked(() =>
      seekTo(partOffset + (videoRef.current?.currentTime ?? 0) + SEEK_STEP_SECONDS),
    ))
    return () => {
      setMediaActionHandler('play', null)
      setMediaActionHandler('pause', null)
      setMediaActionHandler('seekto', null)
      setMediaActionHandler('nexttrack', null)
      setMediaActionHandler('previoustrack', null)
      setMediaActionHandler('seekbackward', null)
      setMediaActionHandler('seekforward', null)
    }
  }, [open, activeTitle, seriesTitle, posterUrl, activeFileId, lockScreenPoster, nextEpisode, prevEpisode, partOffset, togglePlay, seekTo, switchEpisode, showLockHint])

  const { scrubValue, handlers: scrubHandlers } = useScrubCommit({
    onScrub: (value) => {
      setCurrentTime(value)
      if (totalDuration > 0) setSeekPreview({ time: value, x: value / totalDuration })
      resetControlsTimeout()
    },
    onCommit: (value) => {
      setSeekPreview(null)
      seekTo(value)
    },
  })

  const handleMouseClick = useCallback(() => {
    if (lockedRef.current) return
    if (settingsOpenRef.current) {
      setSettingsOpen(false)
      return
    }
    togglePlay()
    resetControlsTimeout()
  }, [togglePlay, resetControlsTimeout])

  // Taps only toggle the controls, so a tap meant for them never pauses the film
  const handlePictureTap = useCallback(() => {
    if (lockedRef.current) {
      showLockHint()
      return
    }
    if (settingsOpenRef.current) {
      setSettingsOpen(false)
      return
    }
    if (showControls) {
      hideControls()
      return
    }
    resetControlsTimeout()
  }, [showControls, hideControls, resetControlsTimeout, showLockHint])

  const handleTapSeek = useCallback(
    (seconds: number) => {
      const video = videoRef.current
      if (!video || lockedRef.current) return
      seekTo(clampToDuration(partOffset + video.currentTime + seconds, totalDuration))
      resetControlsTimeout()
    },
    [partOffset, totalDuration, seekTo, resetControlsTimeout],
  )

  const [chapterNotice, setChapterNotice] = useState<string | null>(null)
  const chapterNoticeTimeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(chapterNoticeTimeoutRef.current), [])
  const numberedChapter = useCallback((number: number) => t('player.chapterNumber', { number: String(number) }), [t])
  const jumpToChapter = useCallback(
    (start: number) => {
      seekTo(start)
      const list = chaptersRef.current
      setChapterNotice(chapterTitle(list, chapterIndexAt(list, start), numberedChapter))
      clearTimeout(chapterNoticeTimeoutRef.current)
      chapterNoticeTimeoutRef.current = setTimeout(() => setChapterNotice(null), CHAPTER_NOTICE_MS)
    },
    [seekTo, numberedChapter],
  )

  const tapHandlers = useTapSeek({
    onTogglePlay: handleMouseClick,
    onToggleFullscreen: toggleFullscreen,
    onTapPicture: handlePictureTap,
    onSeekBy: handleTapSeek,
    onFeedback: showSeekFeedback,
  })

  // Chromium turns focus-visible on with the key press itself, so how a control got the focus is read before that
  useEffect(() => {
    if (!open) return
    const focused = (e: FocusEvent) => {
      keyboardFocusRef.current = (e.target as Element).matches?.(':focus-visible') ?? false
    }
    const pressed = () => {
      keyboardFocusRef.current = false
    }
    window.addEventListener('focusin', focused)
    window.addEventListener('pointerdown', pressed)
    return () => {
      window.removeEventListener('focusin', focused)
      window.removeEventListener('pointerdown', pressed)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const handler = (e: KeyboardEvent) => {
      const video = videoRef.current
      if (!video || isBrowserShortcut(e) || controlKeepsKey(e.target, e.key, keyboardFocusRef.current)) return
      if (lockedRef.current) {
        // Tab would otherwise walk into the page behind the player, so focus can only reach the padlock
        if (e.key === 'Tab') {
          e.preventDefault()
          containerRef.current?.querySelector<HTMLElement>('[data-player-unlock]')?.focus()
        }
        showLockHint()
        return
      }
      switch (e.key) {
        case ' ':
        case 'k':
          e.preventDefault()
          togglePlay()
          break
        case 'f':
          e.preventDefault()
          toggleFullscreen()
          break
        case 'm':
          e.preventDefault()
          updatePlaybackVolume(video, { muted: !video.muted })
          break
        case 'ArrowLeft':
          e.preventDefault()
          seekTo(partOffset + video.currentTime - SEEK_STEP_SECONDS)
          break
        case 'ArrowRight':
          e.preventDefault()
          seekTo(partOffset + video.currentTime + SEEK_STEP_SECONDS)
          break
        case 'PageDown':
        case 'PageUp': {
          const now = partOffset + video.currentTime
          const target = e.key === 'PageDown' ? nextChapterStart(chaptersRef.current, now) : previousChapterStart(chaptersRef.current, now)
          if (target === null) break
          e.preventDefault()
          jumpToChapter(target)
          break
        }
      }
      resetControlsTimeout()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [open, partOffset, togglePlay, toggleFullscreen, seekTo, jumpToChapter, resetControlsTimeout, showLockHint])

  const toggleMenuPanel = useCallback(
    (panel: 'settings' | 'chapters') => {
      if (settingsOpen && menuPanel === panel) {
        setSettingsOpen(false)
      } else {
        setMenuPanel(panel)
        setSettingsOpen(true)
      }
      resetControlsTimeout()
    },
    [settingsOpen, menuPanel, resetControlsTimeout],
  )

  const displayQualityOptions = useMemo(
    () =>
      qualityOptions.map((o) =>
        o.value === '-1' && quality === '-1' && currentLevelHeight
          ? { ...o, label: `${t('lang.auto')} (${currentLevelHeight}p)` }
          : o,
      ),
    [qualityOptions, quality, currentLevelHeight, t],
  )

  const toggleAutoplay = useCallback(async () => {
    const nextValue = !autoplayPref
    setAutoplayPref(nextValue)
    resetControlsTimeout()
    try {
      await updateUserPreferences({ autoplay_next: nextValue })
    } catch {
      setAutoplayPref(!nextValue)
    }
  }, [autoplayPref, resetControlsTimeout])

  const toggleAutoSkipIntro = useCallback(async () => {
    const nextValue = !autoSkipIntro
    setAutoSkipIntro(nextValue)
    resetControlsTimeout()
    try {
      await updateUserPreferences({ auto_skip_intro: nextValue })
    } catch {
      setAutoSkipIntro(!nextValue)
    }
  }, [autoSkipIntro, resetControlsTimeout])

  const displayTime = scrubValue ?? currentTime
  const progress = totalDuration ? (displayTime / totalDuration) * 100 : 0
  const bufferedPercent = totalDuration ? (bufferedEnd / totalDuration) * 100 : 0
  const previewPart = seekPreview ? timeline.locate(seekPreview.time) : null
  const previewFileId = previewPart ? timeline.partAt(previewPart.index)?.id ?? activeFileId : undefined
  const preview = previewPart ? trickplayPreviewFor(previewFileId, previewPart.localTime) : null
  const trickplayReady = hasTrickplay(activeFileId)
  const previewChapter = seekPreview ? chapterIndexAt(chapters, seekPreview.time) : -1
  const seekPreviewReady = trickplayReady || chapters.length > 0
  const showAutoplay = countdown !== null && nextEpisode !== null
  const controlsVisible = showControls && !controlsLocked && !androidPip ? 'opacity-100' : 'opacity-0 pointer-events-none'
  const seekFeedbackSeconds =
    playbackFeedback?.type === 'seek' ? (playbackFeedback.seconds ?? null) : null
  const activeSeriesId = ownTracks?.seriesIdOfFile || seriesMediaId || nextEpisode?.series_media_id || prevEpisode?.series_media_id
  const canGoToSeries = Boolean(activeSeriesId && onGoToSeries)
  const languageOfOption = (options: SelectOption[], value: string) =>
    options.find((option) => option.value === value)?.language ?? ''
  const rememberSeriesTrack = useCallback(
    (patch: { audio_language?: string; subtitle_language?: string; subtitle_forced?: boolean }) => {
      if (!activeSeriesId) return
      void api.put(`/playback/series/${activeSeriesId}/tracks`, patch).catch(() => {

      })
    },
    [activeSeriesId],
  )
  if (!open) return null

  return createPortal(
    <ErrorBoundary
      fallback={
        <div className="theme-dark fixed inset-0 z-[100] flex items-center justify-center bg-scrim-90">
          <div className="flex flex-col items-center gap-4 px-6 text-center">
            <p className="text-white">{t('player.streamError')}</p>
            <Button variant="primary" onClick={() => void handleClose()}>
              {t('common.close')}
            </Button>
          </div>
        </div>
      }
    >
    <div className="theme-dark fixed inset-0 z-[100] bg-black" style={{ marginTop: 0 }}>
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-label={activeTitle || t('player.nowPlaying')}
        tabIndex={-1}
        className="relative w-full h-full bg-black overflow-hidden outline-none flex flex-col"
        onPointerMove={(event) => {
          if (event.pointerType === 'mouse') resetControlsTimeout()
        }}
      >
        <header
          className={`absolute inset-x-0 top-0 z-20 px-safe bg-gradient-to-b from-scrim-70 to-transparent transition-opacity ${controlsVisible}`}
          inert={controlsLocked}
          onPointerUp={handleBareTap}
        >
          <div className="flex items-center justify-between px-4 md:px-6 pb-4 pt-safe-4">
            <div className="min-w-0 pr-4">
              {heading.above && <p className="body-secondary">{heading.above}</p>}
              <EntityTitle as="h2">{heading.title}</EntityTitle>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {pipMode && (
                <IconButton
                  variant="on-art"
                  onClick={() => void togglePictureInPicture()}
                  aria-label={t('player.pictureInPicture')}
                  title={t('player.pictureInPicture')}
                >
                  <FiMonitor />
                </IconButton>
              )}
              {account.kidsModeActive && (
                <IconButton
                  variant="on-art"
                  onClick={lockControls}
                  aria-label={t('player.lockControls')}
                  title={t('player.lockControls')}
                >
                  <FiLock />
                </IconButton>
              )}
              <IconButton
                variant="on-art"
                onClick={() => void handleClose()}
                aria-label={t('player.closePlayer')}
                title={t('player.closePlayer')}
              >
                <FiX />
              </IconButton>
            </div>
          </div>
        </header>

        {controlsLocked && <ControlsLockHint visible={lockHintVisible} onHold={showLockHint} onUnlock={unlockControls} />}

        <div className="relative w-full flex-1 min-h-0 bg-black">
          {buffering && (
            <div className={`absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 text-center z-10 pointer-events-none ${slowConversion ? 'bg-scrim-70' : ''}`}>
              <div className="w-12 h-12 rounded-full border-4 border-line-strong border-t-white animate-spin" />
              {slowConversion && <p role="status" className="text-white">{t('player.converting')}</p>}
            </div>
          )}
          {errorMessage && (
            <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center bg-scrim-90 z-10 text-center px-6 gap-6">
              <p className="text-lg font-semibold max-w-prose">{errorMessage}</p>
              <div className="flex gap-2">
                <Button variant="primary" onClick={retryPlayback}>
                  {t('common.retry')}
                </Button>
                <Button variant="secondary" onClick={() => void handleClose()}>
                  {t('common.close')}
                </Button>
              </div>
            </div>
          )}

          <video
            ref={videoRef}
            className="w-full h-full object-contain"
            playsInline
            crossOrigin="anonymous"
            poster={resolveAssetUrl(posterUrl, undefined, undefined, 1280)}
          >
            {directSubtitles.map((sub, idx) => (
              <track
                key={sub.url}
                kind="subtitles"
                src={directSubtitleSource(sub.url, resolveStreamUrl)}
                srcLang={sub.language}
                label={sub.title || sub.language}
                default={subtitleOptions.find((option) => option.value === subtitleTrack)?.textIndex === idx}
              />
            ))}
          </video>

          {/* Under the controls, which follow in source order. A z-index here would swallow every tap meant for a button */}
          <div
            ref={pictureRef}
            className="absolute inset-0"
            style={{ touchAction: 'manipulation' }}
            {...(controlsLocked ? { onPointerUp: showLockHint } : tapHandlers)}
          />

          {playbackFeedback && (
            <div
              key={`${playbackFeedback.type}-${playbackFeedback.id}`}
              className={`absolute inset-0 z-20 flex items-center pointer-events-none ${
                seekFeedbackSeconds == null
                  ? 'justify-center'
                  : seekFeedbackSeconds < 0
                    ? 'justify-start pl-[12%]'
                    : 'justify-end pr-[12%]'
              }`}
            >
              <div
                className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-scrim-60 border border-line-strong flex flex-col items-center justify-center text-white shadow-2xl"
                style={{
                  animation: `${
                    seekFeedbackSeconds != null && !playbackFeedback.fading
                      ? 'matinee-player-seek'
                      : 'matinee-player-feedback'
                  } ${FEEDBACK_MS}ms ease-out forwards`,
                }}
              >
                {seekFeedbackSeconds == null ? (
                  playbackFeedback.type === 'play' ? (
                    <FiPlay className="w-10 h-10 ml-1" />
                  ) : (
                    <FiPause className="w-10 h-10" />
                  )
                ) : (
                  <>
                    {seekFeedbackSeconds < 0 ? (
                      <FiRewind className="w-6 h-6" />
                    ) : (
                      <FiFastForward className="w-6 h-6" />
                    )}
                    <span className="mt-1 text-sm font-semibold tabular-nums">
                      {Math.abs(seekFeedbackSeconds)}s
                    </span>
                  </>
                )}
              </div>
            </div>
          )}

          {/* One column, so notices stack under the skip button and step aside for the autoplay card */}
          <div
            className={`absolute bottom-24 right-4 md:right-6 z-20 flex flex-col items-end gap-2 max-w-[calc(100%-2rem)] ${controlsLocked || androidPip ? 'hidden' : ''}`}
          >
          {(showSkipRecap || showSkipIntro || showSkipOutro) && (
            <Button variant="on-art" size="lg" onClick={skipCurrentSegment}>
              {showSkipRecap ? t('player.skipRecap') : showSkipIntro ? t('player.skipIntro') : t('player.skipOutro')}
            </Button>
          )}
          {chapterNotice && !showAutoplay && (
            <div className="px-4 py-2 rounded-control bg-scrim-70 border border-line text-ink-80 text-sm">
              {chapterNotice}
            </div>
          )}
          {skipNotice && !showAutoplay && !showSkipRecap && !showSkipIntro && !showSkipOutro && (
            <div className="px-4 py-2 rounded-control bg-scrim-70 border border-line text-ink-80 text-sm">
              {t('player.introSkipped')}
            </div>
          )}
          {pausedExpired && pausedExpired !== 'superseded' && pausedExpired !== 'ended' && !showAutoplay && (
            <div className="px-4 py-2 rounded-control bg-scrim-70 border border-line text-ink-80 text-sm">
              {t(pausedExpired === 'stopped' ? 'player.stoppedByAdmin' : 'player.pausedExpired')}
            </div>
          )}

          {showAutoplay && (
            <div className="bg-scrim-80 border border-line rounded-dialog p-5 w-72 max-w-full">
              <p className="caption font-medium">
                {t('player.upNextIn', { seconds: String(countdown ?? 0) })}
              </p>
              <p className="text-lg font-semibold mt-1 mb-3 truncate">
                {(nextEpisode &&
                  formatEpisodeSubtitle(
                    nextEpisode.season_number,
                    nextEpisode.episode_number,
                    nextEpisode.title,
                  )) ||
                  t('player.nextEpisode')}
              </p>
              <div className="flex gap-2">
                <Button
                  variant="primary"
                  className="flex-1"
                  onClick={() => {
                    if (nextEpisode) switchEpisode(nextEpisode, true)
                    setCountdown(null)
                    setNextEpisode(null)
                  }}
                >
                  {t('player.playNow')}
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setCountdown(null)
                  }}
                >
                  {t('common.cancel')}
                </Button>
              </div>
            </div>
          )}
          </div>

          <div
            className={`absolute inset-x-0 bottom-0 px-safe pb-safe-video bg-gradient-to-t from-scrim-80 via-scrim-50 to-transparent transition-opacity ${controlsVisible}`}
            inert={controlsLocked}
            onPointerUp={handleBareTap}
          >
            <div className="p-3 sm:p-4 md:p-6">
              <div className="relative mb-3 sm:mb-4">
                {seekPreview && seekPreviewReady && totalDuration > 0 && (
                  <div
                    className="pointer-events-none absolute bottom-full mb-3 flex flex-col items-center"
                    style={{ left: `${Math.min(0.9, Math.max(0.1, seekPreview.x)) * 100}%`, transform: 'translateX(-50%)' }}
                  >
                    {preview && (
                      <TrickplayThumbnail
                        preview={preview}
                        onBroken={(src) => refreshTrickplay(previewFileId, src)}
                        className="w-36 sm:w-44 rounded-control border border-line-strong shadow-xl bg-black"
                      />
                    )}
                    {previewChapter >= 0 && (
                      <span className="mt-1 max-w-44 truncate px-1.5 py-0.5 rounded bg-scrim-80 text-xs font-semibold">
                        {chapterTitle(chapters, previewChapter, numberedChapter)}
                      </span>
                    )}
                    <span className="mt-1 px-1.5 py-0.5 rounded bg-scrim-80 text-xs tabular-nums">
                      {formatDuration(seekPreview.time)}
                    </span>
                  </div>
                )}
                {/* Fat grab zone around the thin visual track, because fingers rarely hit a 10px strip */}
                <div
                  data-player-control
                  className="relative w-full py-3 -my-3"
                  onPointerMove={(e) => {
                    if (!totalDuration || !seekPreviewReady) return
                    const rect = e.currentTarget.getBoundingClientRect()
                    const raw = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width))
                    // Quantized to 200 buckets so hovering does not re-render the whole player per pointer move
                    const frac = Math.round(raw * 200) / 200
                    setSeekPreview((prev) => (prev && prev.x === frac ? prev : { time: frac * totalDuration, x: frac }))
                  }}
                  onPointerLeave={() => setSeekPreview(null)}
                >
                  <div className="relative w-full h-2.5 sm:h-2 rounded-full overflow-hidden bg-fill-3">
                    <div
                      className="absolute inset-y-0 left-0 bg-line-strong"
                      style={{ width: `${bufferedPercent}%` }}
                    />
                    <div
                      className="absolute inset-y-0 left-0 bg-primary-500"
                      style={{ width: `${progress}%` }}
                    />
                    {totalDuration > 0 &&
                      chapters.map((chapter) =>
                        chapter.start > 0 && chapter.start < totalDuration ? (
                          <span
                            key={`${chapter.fileId}-${chapter.start}`}
                            className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-scrim-80"
                            style={{ left: `${(chapter.start / totalDuration) * 100}%` }}
                          />
                        ) : null,
                      )}
                  </div>
                  <input
                    type="range"
                    name="seek"
                    min={0}
                    max={totalDuration || 100}
                    step={0.1}
                    disabled={!totalDuration}
                    value={displayTime}
                    {...scrubHandlers}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    aria-label={t('player.seek')}
                    aria-valuetext={formatDuration(displayTime)}
                  />
                </div>
              </div>
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                    {prevEpisode && (
                      <IconButton
                        variant="on-art"
                        onClick={() => switchEpisode(prevEpisode)}
                        className="w-11 h-11 sm:w-10 sm:h-10"
                        title={t('player.previousEpisode')}
                        aria-label={t('player.previousEpisode')}
                      >
                        <FiSkipBack className="w-5 h-5" />
                      </IconButton>
                    )}
                    <button
                      type="button"
                      onClick={togglePlay}
                      className="w-12 h-12 sm:w-10 sm:h-10 flex items-center justify-center rounded-control bg-fill-2 hover:bg-fill-3 transition"
                      aria-label={isPlaying ? t('common.pause') : t('common.play')}
                    >
                      {isPlaying ? <FiPause className="w-6 h-6 sm:w-5 sm:h-5" /> : <FiPlay className="w-6 h-6 sm:w-5 sm:h-5 ml-0.5" />}
                    </button>
                    {nextEpisode && (
                      <IconButton
                        variant="on-art"
                        onClick={() => switchEpisode(nextEpisode)}
                        className="w-11 h-11 sm:w-10 sm:h-10"
                        title={t('player.nextEpisode')}
                        aria-label={t('player.nextEpisode')}
                      >
                        <FiSkipForward className="w-5 h-5" />
                      </IconButton>
                    )}
                    <VolumeBlock
                      variant="video"
                      volume={volume}
                      isMuted={isMuted}
                      onToggleMute={() => {
                        const video = videoRef.current
                        if (video) updatePlaybackVolume(video, { muted: !video.muted })
                      }}
                      onVolumeChange={(value) => {
                        const video = videoRef.current
                        if (video) updatePlaybackVolume(video, { volume: value })
                      }}
                    />
                    <div className="text-xs sm:text-sm text-ink-80 tabular-nums whitespace-nowrap">
                      {formatDuration(displayTime)} / {totalDuration ? formatDuration(totalDuration) : '--:--'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 sm:gap-3 shrink-0 ml-auto">
                  {canGoToSeries && (
                    <IconButton
                      variant="on-art"
                      onClick={() => onGoToSeries?.(activeSeriesId as string)}
                      className="w-11 h-11 sm:w-10 sm:h-10 shrink-0"
                      title={t('player.goToSeries')}
                      aria-label={t('player.goToSeries')}
                    >
                      <FiList className="w-5 h-5" />
                    </IconButton>
                  )}
                  {fullscreen && (
                    <IconButton
                      variant="on-art"
                      onClick={toggleFullscreen}
                      className="w-11 h-11 sm:w-10 sm:h-10 shrink-0"
                      aria-label={isFullscreen ? t('player.exitFullscreen') : t('player.fullscreen')}
                      title={isFullscreen ? t('player.exitFullscreen') : t('player.fullscreen')}
                    >
                      {isFullscreen ? <FiMinimize className="w-5 h-5" /> : <FiMaximize className="w-5 h-5" />}
                    </IconButton>
                  )}
                  <div ref={settingsMenuRef} className="relative shrink-0 flex items-center gap-2 sm:gap-3">
                    {chapters.length > 0 && (
                      <IconButton
                        variant="on-art"
                        onClick={() => toggleMenuPanel('chapters')}
                        className="w-11 h-11 sm:w-10 sm:h-10"
                        title={t('player.chapters')}
                        aria-label={t('player.chapters')}
                        aria-expanded={settingsOpen && menuPanel === 'chapters'}
                      >
                        <FiBookmark className="w-5 h-5" />
                      </IconButton>
                    )}
                    <IconButton
                      variant="on-art"
                      onClick={() => toggleMenuPanel('settings')}
                      className="w-11 h-11 sm:w-10 sm:h-10"
                      aria-label={t('player.playbackSettings')}
                      aria-expanded={settingsOpen && menuPanel === 'settings'}
                    >
                      <FiMoreVertical className="w-5 h-5" />
                    </IconButton>
                    {settingsOpen && (
                      <div
                        data-player-control
                        className="absolute right-0 bottom-full z-30 mb-3 w-72 max-w-[calc(100vw-2rem)] max-h-[calc(100vh_-_6rem_-_var(--safe-area-bottom))] supports-[height:100dvh]:max-h-[calc(100dvh_-_6rem_-_var(--safe-area-bottom))] overflow-y-auto overscroll-contain touch-pan-y rounded-dialog border border-line bg-scrim-90 p-4 shadow-2xl backdrop-blur"
                      >
                        {menuPanel === 'chapters' && chapters.length > 0 ? (
                          <ChapterList
                            chapters={chapters}
                            currentTime={currentTime}
                            previewFor={trickplayPreviewFor}
                            onBroken={refreshTrickplay}
                            onSelect={(start) => {
                              setSettingsOpen(false)
                              jumpToChapter(start)
                            }}
                          />
                        ) : (
                        <div className="space-y-3">
                          {displayQualityOptions.length > 0 && (
                            <Selector label={t('common.quality')} value={quality} options={displayQualityOptions} onChange={onQualityChange} />
                          )}
                          {audioOptions.length > 1 && (
                            <Selector
                              label={t('common.audio')}
                              value={audioTrack}
                              options={audioOptions}
                              onChange={(value) => {
                                onAudioChange(value)
                                rememberSeriesTrack({ audio_language: languageOfOption(audioOptions, value) })
                              }}
                            />
                          )}
                          {subtitleOptions.length > 1 && (
                            <Selector
                              label={t('common.subtitles')}
                              value={subtitleTrack}
                              options={subtitleOptions}
                              onChange={(value) => {
                                onSubtitleChange(value)
                                const option = subtitleOptions.find((option) => option.value === value)
                                rememberSeriesTrack({ subtitle_language: option?.language ?? '', subtitle_forced: option?.forced ?? false })
                              }}
                            />
                          )}
                          {subtitleTrack !== '-1' && burnSubtitleIndex !== null && (
                            <p className="caption">{t('player.subtitleTimingBitmap')}</p>
                          )}
                          {subtitleTrack !== '-1' && burnSubtitleIndex === null && (
                            <div>
                              <p className="mb-1 caption font-medium">{t('player.subtitleTiming')}</p>
                              <div className="flex items-center gap-2">
                                <IconButton
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => changeSubtitleOffset(stepSubtitleOffset(subtitleOffsetMs, -1))}
                                  aria-label={t('player.subtitlesEarlier')}
                                  title={t('player.subtitlesEarlier')}
                                >
                                  <FiMinus className="w-4 h-4" />
                                </IconButton>
                                <span className="min-w-16 text-center text-sm tabular-nums" aria-live="polite">
                                  {formatSubtitleOffset(subtitleOffsetMs)}
                                </span>
                                <IconButton
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => changeSubtitleOffset(stepSubtitleOffset(subtitleOffsetMs, 1))}
                                  aria-label={t('player.subtitlesLater')}
                                  title={t('player.subtitlesLater')}
                                >
                                  <FiPlus className="w-4 h-4" />
                                </IconButton>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="ml-auto"
                                  disabled={subtitleOffsetMs === 0}
                                  onClick={() => changeSubtitleOffset(0)}
                                >
                                  {t('player.subtitleTimingReset')}
                                </Button>
                              </div>
                            </div>
                          )}
                          {Boolean(activeSeriesId) && !account.kidsModeActive && (
                            <>
                              <CheckboxField
                                variant="row"
                                className="rounded-control bg-fill px-3 py-2 before:hidden"
                                label={t('player.autoplayNext')}
                                checked={autoplayPref}
                                disabled={!nextEpisode}
                                onChange={() => void toggleAutoplay()}
                              />
                              {!nextEpisode && (
                                <p className="caption">{t('player.autoplayHint')}</p>
                              )}
                              <CheckboxField
                                variant="row"
                                className="rounded-control bg-fill px-3 py-2 before:hidden"
                                label={t('player.autoSkipIntro')}
                                checked={autoSkipIntro}
                                onChange={() => void toggleAutoSkipIntro()}
                              />
                            </>
                          )}
                        </div>
                        )}
                      </div>
                    )}
                  </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          {burnSubtitleIndex === null && (
            <SubtitleOverlay
              videoRef={videoRef}
              raised={showControls && !controlsLocked && !androidPip}
              compact={androidPip}
              offsetSeconds={subtitleOffsetMs / 1000}
              appearance={subtitleAppearance}
            />
          )}
        </div>
      </div>
    </div>
    </ErrorBoundary>,
    document.body,
  )
}

interface SelectorProps {
  label: string
  value: string
  options: SelectOption[]
  onChange: (value: string) => void
}

function Selector({ label, value, options, onChange }: SelectorProps) {
  return (
    <label className="block caption font-medium">
      <span className="mb-1 flex items-center gap-2">{label}</span>
      <Select value={value} onChange={(e) => onChange(e.target.value)} className="text-sm">
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </Select>
    </label>
  )
}
