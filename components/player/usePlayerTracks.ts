// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Quality, audio and subtitle track selection for the video player
'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type Hls from 'hls.js'
import { useTranslation } from '@/lib/i18n'
import {
  audioTrackLabel,
  findApiTrackByLanguage,
  subtitleTrackLabel,
} from '@/lib/trackLabels'
import type { PlayerTrack } from '@/lib/mediaFileTracks'
import { sameLanguage } from '@/lib/languageNames'
import { ORIGINAL_QUALITY, isSessionQuality, sessionQualityOptions, transcodeQualityOptions } from '@/lib/playerQuality'
import { burnIndex, defaultSubtitleChoice, selectedSubtitleOption, subtitleMetadata, subtitlesOff, textSubtitleKey, type DirectSubtitle, type SubtitleChoice, type SubtitleOption } from '@/lib/playerSubtitles'
import { pictureQuality } from '@/lib/qualityRungs'

export type SelectOption = { label: string; value: string; language?: string; height?: number; forced?: boolean }

// API track lists only enrich the hls.js labels on the HLS path, and during direct play they are the audio options
interface PlayerTracksOptions {
  fileId?: string
  initialSubtitleChoice?: { fileId: string; choice: SubtitleChoice } | null
  onSubtitleSessionChange?: () => void
  hlsRef: RefObject<Hls | null>
  videoRef: RefObject<HTMLVideoElement | null>
  audioTracks: PlayerTrack[]
  subtitleTracks: PlayerTrack[]
  defaultAudioLanguage?: string | null
  defaultSubtitleLanguage?: string | null
  defaultSubtitleForced?: boolean
  audioTrackIndex?: number | null
  sessionQuality: string
  onTrackChange?: () => void
  onDirectAudioChange?: (trackIndex: number) => void
  onSessionQualityChange?: (quality: string) => void
}

// Safari shows the manifest's audio renditions only on the video element, through a list lib.dom does not declare
interface NativeAudioTrack {
  language: string
  label: string
  enabled: boolean
}

interface NativeAudioTrackList {
  length: number
  [index: number]: NativeAudioTrack
}

function nativeAudioTracks(video: HTMLVideoElement): NativeAudioTrackList | null {
  const list = (video as HTMLVideoElement & { audioTracks?: NativeAudioTrackList }).audioTracks
  return list && list.length > 0 ? list : null
}

export function usePlayerTracks({
  fileId,
  initialSubtitleChoice,
  onSubtitleSessionChange,
  hlsRef,
  videoRef,
  audioTracks,
  subtitleTracks,
  defaultAudioLanguage,
  defaultSubtitleLanguage,
  defaultSubtitleForced,
  audioTrackIndex,
  sessionQuality,
  onTrackChange,
  onDirectAudioChange,
  onSessionQualityChange,
}: PlayerTracksOptions) {
  const { t } = useTranslation()
  const apiAudioRef = useRef(audioTracks)
  const apiSubtitleRef = useRef(subtitleTracks)
  const [qualityOptions, setQualityOptions] = useState<SelectOption[]>([])
  const [quality, setQuality] = useState('-1')
  const [currentLevelHeight, setCurrentLevelHeight] = useState<number | null>(null)
  const [audioOptions, setAudioOptions] = useState<SelectOption[]>([])
  const [audioTrack, setAudioTrack] = useState('')
  const [directAudio, setDirectAudio] = useState(false)
  const [textOptions, setTextOptions] = useState<SubtitleOption[]>([])
  const [pickedSubtitle, setPickedSubtitle] = useState<{ fileId?: string; choice: SubtitleChoice } | null>(null)
  const subtitleChoice = useMemo(() => pickedSubtitle?.fileId === fileId && pickedSubtitle ? pickedSubtitle.choice :
    initialSubtitleChoice?.fileId === fileId && initialSubtitleChoice ? initialSubtitleChoice.choice :
      defaultSubtitleChoice(subtitleTracks, { audioLanguage: '', subtitleLanguage: defaultSubtitleLanguage ?? '', subtitleForced: defaultSubtitleForced }),
  [pickedSubtitle, fileId, initialSubtitleChoice, subtitleTracks, defaultSubtitleLanguage, defaultSubtitleForced])
  const choiceRef = useRef(subtitleChoice)
  choiceRef.current = subtitleChoice
  const inputRef = useRef({ fileId, audioTrackIndex, defaultAudioLanguage, sessionQuality })
  inputRef.current = { fileId, audioTrackIndex, defaultAudioLanguage, sessionQuality }
  // Labels follow the current language, but a language switch must not reset the audio track in use
  const tRef = useRef(t)
  tRef.current = t
  const pickedAudioRef = useRef<{ fileId?: string; streamIndex: number } | null>(null)
  const qualityHeightRef = useRef<number | null>(null)
  const subtitleOptions: SubtitleOption[] = [
    { ...subtitlesOff, label: t('player.subtitlesOff') },
    ...textOptions,
    ...subtitleTracks.filter((track) => track.burn_in && track.playable !== false && track.track_index != null).map((track, index) => ({
      value: `burn:${track.track_index}`,
      label: subtitleTrackLabel(index, { name: track.title ?? undefined }, track, t),
      language: track.language ?? 'und',
      forced: Boolean(track.forced_track),
    })),
  ]
  const selectedSubtitle = selectedSubtitleOption(subtitleOptions, subtitleChoice)
  const subtitleTrack = selectedSubtitle?.value ?? '-1'
  const burnSubtitleIndex = burnIndex(subtitleChoice)

  const applyTextSelection = useCallback((options: SubtitleOption[]) => {
    const selected = selectedSubtitleOption(options, choiceRef.current)?.textIndex ?? -1
    if (hlsRef.current) {
      hlsRef.current.subtitleTrack = selected
      return
    }
    const tracks = videoRef.current?.textTracks
    if (tracks) {
      for (let i = 0; i < tracks.length; i++) {
        if (tracks[i].kind === 'subtitles' || tracks[i].kind === 'captions') {
          tracks[i].mode = !hlsRef.current && i === selected ? 'hidden' : 'disabled'
        }
      }
    }
  }, [hlsRef, videoRef])

  useEffect(() => { applyTextSelection(textOptions) }, [subtitleChoice, textOptions, applyTextSelection])

  useEffect(() => {
    apiAudioRef.current = audioTracks
    apiSubtitleRef.current = subtitleTracks
  }, [audioTracks, subtitleTracks])

  const syncTracksFromHls = useCallback(
    (hls: Hls) => {
      const { fileId, defaultAudioLanguage } = inputRef.current
      const audioTrackIndex = pickedAudioRef.current?.fileId === fileId ? pickedAudioRef.current?.streamIndex : inputRef.current.audioTrackIndex
      const levels = hls.levels || []
      const entries = levels.map((lvl, idx) => ({
        idx,
        height: pictureQuality(lvl),
        bitrate: lvl.bitrate || 0,
      }))
      const descending = [...entries].sort((a, b) => b.height - a.height || b.bitrate - a.bitrate)
      const qOpts: SelectOption[] = [{ label: t('lang.auto'), value: '-1' }]
      descending.forEach((e) => {
        const label = e.height ? `${e.height}p` : `${Math.round(e.bitrate / 1000)}k`
        qOpts.push({ label, value: String(e.idx), height: e.height || undefined })
      })
      setQualityOptions(transcodeQualityOptions(qOpts, inputRef.current.sessionQuality, t('quality.original')))
      const qualityLevel = qualityHeightRef.current == null ? -1 : levels.findIndex((level) => pictureQuality(level) === qualityHeightRef.current)
      if (qualityLevel >= 0 ? hls.currentLevel !== qualityLevel : !hls.autoLevelEnabled) hls.currentLevel = qualityLevel
      setQuality(String(qualityLevel))

      const apiAudio = apiAudioRef.current
      const aOpts = (hls.audioTracks || []).map((track, idx) => {
        const apiTrack = apiAudio[idx] ?? findApiTrackByLanguage(apiAudio, track.lang)
        return {
          label: audioTrackLabel(idx, { name: track.name, lang: track.lang }, apiTrack, t),
          value: String(idx),
          language: track.lang ?? apiTrack?.language ?? undefined,
        }
      })
      setDirectAudio(false)
      setAudioOptions(aOpts)

      let audioIdx = hls.audioTrack >= 0 ? hls.audioTrack : 0
      const pickedIdx =
        audioTrackIndex != null ? apiAudio.findIndex((track) => track.track_index === audioTrackIndex) : -1
      if (pickedIdx >= 0 && pickedIdx < aOpts.length) {
        audioIdx = pickedIdx
        hls.audioTrack = pickedIdx
      } else if (defaultAudioLanguage && audioTrackIndex == null && aOpts.length > 0) {
        const match = (hls.audioTracks || []).findIndex(
          (track) => sameLanguage(track.lang, defaultAudioLanguage),
        )
        if (match >= 0) {
          audioIdx = match
          hls.audioTrack = match
        }
      }
      if (aOpts.length > 0) setAudioTrack(String(audioIdx))

      const sOpts: SubtitleOption[] = (hls.subtitleTracks || []).map((track, idx) => {
        const language = track.lang ?? 'und'
        const apiTrack = subtitleMetadata(apiSubtitleRef.current, language, track.name)
        const forced = Boolean(track.forced || apiTrack?.forced_track)
        return {
          label: subtitleTrackLabel(idx, { name: track.name, lang: language }, { ...apiTrack, language, forced_track: forced }, t),
          value: textSubtitleKey(language, forced, track.name, idx),
          language, forced, textIndex: idx,
        }
      })
      setTextOptions(sOpts)
      applyTextSelection(sOpts)
    },
    [applyTextSelection, t],
  )

  const applyDirectSubtitles = useCallback(
    (subs: DirectSubtitle[]) => {
      const sOpts = subs.map((sub, idx) => ({
        label: subtitleTrackLabel(idx, { name: sub.title, lang: sub.language }, { language: sub.language, forced_track: sub.forced }, t),
        value: textSubtitleKey(sub.language, sub.forced, sub.title, idx),
        language: sub.language, forced: sub.forced, textIndex: idx,
      }))
      setTextOptions(sOpts)
      applyTextSelection(sOpts)
    },
    [applyTextSelection, t],
  )

  // Without hls.js every choice is a new session
  const offerSessionQualities = useCallback(
    (sourceHeight: number | undefined, untouched: boolean) => {
      const options = sessionQualityOptions(sourceHeight, t('quality.original'))
      const asked = inputRef.current.sessionQuality
      setQualityOptions(options)
      setQuality(!untouched && options.some((option) => option.value === asked) ? asked : ORIGINAL_QUALITY)
    },
    [t],
  )

  // Direct play has no hls.js, so a lower quality is a new session, audio comes from the file's tracks and subtitles from the session sidecars
  const syncTracksFromDirect = useCallback(
    (subs: DirectSubtitle[], sourceHeight?: number) => {
      offerSessionQualities(sourceHeight, true)
      setDirectAudio(true)
      applyDirectSubtitles(subs)
    },
    [applyDirectSubtitles, offerSessionQualities],
  )

  // Safari lists the audio of a direct file or native HLS on the element, and Chromium lists none
  const syncNativeAudio = useCallback(
    (video: HTMLVideoElement) => {
      const { fileId, defaultAudioLanguage } = inputRef.current
      const audioTrackIndex = pickedAudioRef.current?.fileId === fileId ? pickedAudioRef.current?.streamIndex : inputRef.current.audioTrackIndex
      const apiAudio = apiAudioRef.current
      const audioList = nativeAudioTracks(video)
      const aOpts: SelectOption[] = []
      let enabledAudio = -1
      if (audioList) {
        for (let i = 0; i < audioList.length; i++) {
          const track = audioList[i]
          const apiTrack = apiAudio[i] ?? findApiTrackByLanguage(apiAudio, track.language)
          aOpts.push({
            label: audioTrackLabel(i, { name: track.label, lang: track.language }, apiTrack, t),
            value: String(i),
            language: track.language || apiTrack?.language || undefined,
          })
          if (track.enabled && enabledAudio < 0) enabledAudio = i
        }
        if (defaultAudioLanguage || audioTrackIndex != null) {
          let match = -1
          for (let i = 0; i < audioList.length; i++) {
            if (audioTrackIndex != null ? apiAudio[i]?.track_index === audioTrackIndex : sameLanguage(audioList[i].language, defaultAudioLanguage)) {
              match = i
              break
            }
          }
          if (match >= 0) {
            for (let i = 0; i < audioList.length; i++) audioList[i].enabled = i === match
            enabledAudio = match
          }
        }
      }
      setAudioOptions(aOpts)
      setAudioTrack(aOpts.length > 0 ? String(Math.max(0, enabledAudio)) : '')
    },
    [t],
  )

  // Subtitle values index video.textTracks here, as onSubtitleChange expects
  const syncTracksFromNative = useCallback(
    (video: HTMLVideoElement, renditions: DirectSubtitle[] = [], sourceHeight?: number) => {
      offerSessionQualities(sourceHeight, false)
      setDirectAudio(false)
      syncNativeAudio(video)

      const textTracks = video.textTracks
      const sOpts: SubtitleOption[] = []
      for (let i = 0; i < textTracks.length; i++) {
        const track = textTracks[i]
        if (track.kind !== 'subtitles' && track.kind !== 'captions') continue
        const language = track.language || 'und'
        const apiTrack = subtitleMetadata(apiSubtitleRef.current, language, track.label)
        const rendition = renditions[sOpts.length]
        const matching = rendition && sameLanguage(rendition.language, language) && rendition.title === track.label
        const forced = matching ? rendition.forced : Boolean(apiTrack?.forced_track)
        sOpts.push({
          label: subtitleTrackLabel(i, { name: track.label, lang: language }, { ...apiTrack, forced_track: forced }, t),
          value: textSubtitleKey(language, forced, track.label, sOpts.length),
          language, forced, textIndex: i,
        })
      }
      setTextOptions(sOpts)
      applyTextSelection(sOpts)
    },
    [applyTextSelection, offerSessionQualities, syncNativeAudio, t],
  )

  // Downloaded files offer the audio the element lists and exactly their own WebVTT files, never a server rendition
  const syncTracksFromLocal = useCallback(
    (video: HTMLVideoElement, subs: DirectSubtitle[]) => {
      setQualityOptions([])
      setDirectAudio(false)
      syncNativeAudio(video)
      applyDirectSubtitles(subs)
    },
    [applyDirectSubtitles, syncNativeAudio],
  )

  const resetTrackOptions = useCallback(() => {
    setDirectAudio(false)
    setQualityOptions([])
    setAudioOptions([])
    setTextOptions([])
    setPickedSubtitle(null)
    pickedAudioRef.current = null
    qualityHeightRef.current = null
  }, [])

  useEffect(() => {
    if (!directAudio) return
    const options = audioTracks
      .filter((track) => track.track_index != null)
      .map((track, idx) => ({ label: audioTrackLabel(idx, undefined, track, tRef.current), value: String(track.track_index), language: track.language ?? undefined }))
    setAudioOptions(options)
    const playing = audioTracks.find((track) => track.default_track) ?? audioTracks[0]
    setAudioTrack(playing?.track_index != null ? String(playing.track_index) : '')
  }, [directAudio, audioTracks])

  const onQualityChange = (value: string) => {
    if (isSessionQuality(value)) {
      qualityHeightRef.current = null
      if (value !== inputRef.current.sessionQuality) onSessionQualityChange?.(value)
      onTrackChange?.()
      return
    }
    setQuality(value)
    qualityHeightRef.current = qualityOptions.find((option) => option.value === value)?.height ?? null
    if (hlsRef.current) hlsRef.current.currentLevel = parseInt(value, 10)
    onTrackChange?.()
  }
  const onAudioChange = (value: string) => {
    setAudioTrack(value)
    const streamIndex = directAudio ? Number(value) : apiAudioRef.current[Number(value)]?.track_index
    if (streamIndex != null) pickedAudioRef.current = { fileId, streamIndex }
    if (hlsRef.current) {
      hlsRef.current.audioTrack = parseInt(value, 10)
    } else if (directAudio && value) {
      onDirectAudioChange?.(parseInt(value, 10))
    } else if (videoRef.current) {
      const list = nativeAudioTracks(videoRef.current)
      const idx = parseInt(value, 10)
      if (list) {
        for (let i = 0; i < list.length; i++) list[i].enabled = i === idx
      }
    }
    onTrackChange?.()
  }
  const onSubtitleChange = (value: string) => {
    const option = subtitleOptions.find((option) => option.value === value)
    if (!option) return
    if (burnIndex(option) !== burnIndex(choiceRef.current)) onSubtitleSessionChange?.()
    choiceRef.current = option
    setPickedSubtitle({ fileId, choice: option })
    applyTextSelection(textOptions)
    onTrackChange?.()
  }

  // The container default stays unpinned, since naming it in a request refuses direct play for the rest of the session
  const pinnedStreamIndex = (track?: PlayerTrack) => (!track || track.default_track ? undefined : track.track_index)

  const selectedAudioStreamIndex = () => {
    if (hlsRef.current) return pinnedStreamIndex(apiAudioRef.current[hlsRef.current.audioTrack])
    if (directAudio) return undefined
    const list = videoRef.current && nativeAudioTracks(videoRef.current)
    if (list) {
      for (let i = 0; i < list.length; i++) if (list[i].enabled) return pinnedStreamIndex(apiAudioRef.current[i])
    }
    return inputRef.current.audioTrackIndex ?? undefined
  }

  return {
    qualityOptions,
    quality,
    currentLevelHeight,
    setCurrentLevelHeight,
    audioOptions,
    audioTrack,
    subtitleChoice,
    burnSubtitleIndex,
    selectedAudioStreamIndex,
    subtitleOptions,
    subtitleTrack,
    syncTracksFromHls,
    syncTracksFromDirect,
    syncTracksFromLocal,
    syncTracksFromNative,
    resetTrackOptions,
    onQualityChange,
    onAudioChange,
    onSubtitleChange,
  }
}
