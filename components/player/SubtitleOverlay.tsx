// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Draws the cues of the selected text track itself, since cues the browser paints sit behind the control bar
'use client'

import { useEffect, useRef, useState, type RefObject } from 'react'
import { cn } from '@/lib/cn'
import { presentedOutsidePage, type WebkitVideo } from '@/lib/pictureInPicture'
import { cuePlacement, cuesActiveAt } from '@/lib/subtitleCues'
import { SUBTITLE_CUE_TEXT, subtitleCueStyle } from '@/lib/subtitleStyle'
import { DEFAULT_SUBTITLE_APPEARANCE, type SubtitleAppearance } from '@/lib/userPreferences'

const LAYER = 'pointer-events-none absolute inset-x-0 z-30 flex flex-col items-center gap-1 px-4 text-center sm:px-8'
const isSubtitleTrack = (track: TextTrack) => track.kind === 'subtitles' || track.kind === 'captions'

const sameCues = (a: VTTCue[], b: VTTCue[]) => a.length === b.length && a.every((cue, i) => cue === b[i])

// offsetSeconds moves the cues of the file, positive showing them later, which the browser's own active cues cannot do
export default function SubtitleOverlay({
  videoRef,
  raised,
  compact = false,
  offsetSeconds = 0,
  appearance = DEFAULT_SUBTITLE_APPEARANCE,
}: {
  videoRef: RefObject<HTMLVideoElement | null>
  raised: boolean
  compact?: boolean
  offsetSeconds?: number
  appearance?: SubtitleAppearance
}) {
  const [cues, setCues] = useState<VTTCue[]>([])
  const offsetRef = useRef(offsetSeconds)
  const collectRef = useRef<() => void>(() => {})

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    const tracks = video.textTracks
    const collect = () => {
      const offset = offsetRef.current
      const active: VTTCue[] = []
      for (let i = 0; i < tracks.length; i++) {
        const track = tracks[i]
        if (track.mode !== 'hidden' || !isSubtitleTrack(track)) continue
        const due = offset === 0 ? track.activeCues : cuesActiveAt(track.cues, video.currentTime, offset)
        if (!due) continue
        for (let j = 0; j < due.length; j++) {
          const cue = due[j]
          if (cue instanceof VTTCue) active.push(cue)
        }
      }
      setCues((current) => (sameCues(current, active) ? current : active))
    }
    collectRef.current = collect
    // hls.js adds its track after attach, so every track that appears is watched from then on
    const watched = new Set<TextTrack>()
    const watch = () => {
      for (let i = 0; i < tracks.length; i++) {
        const track = tracks[i]
        if (watched.has(track)) continue
        watched.add(track)
        track.addEventListener('cuechange', collect)
      }
      collect()
    }
    // The browser paints the picture-in-picture window and the iPhone fullscreen itself, out of this overlay's reach, so the track shows there
    const showNatively = (shown: boolean) => {
      for (let i = 0; i < tracks.length; i++) {
        const track = tracks[i]
        if (!isSubtitleTrack(track)) continue
        if (shown && track.mode === 'hidden') track.mode = 'showing'
        else if (!shown && track.mode === 'showing') track.mode = 'hidden'
      }
    }
    const enterPictureInPicture = () => showNatively(true)
    const leavePictureInPicture = () => showNatively(false)
    const presentationChanged = () => showNatively(presentedOutsidePage(video as WebkitVideo))
    // The next episode brings its own tracks, which start out hidden for this overlay
    const tracksChanged = () => {
      if (presentedOutsidePage(video as WebkitVideo)) showNatively(true)
      collect()
    }
    watch()
    tracks.addEventListener('addtrack', watch)
    tracks.addEventListener('change', tracksChanged)
    video.addEventListener('seeked', collect)
    video.addEventListener('enterpictureinpicture', enterPictureInPicture)
    video.addEventListener('leavepictureinpicture', leavePictureInPicture)
    video.addEventListener('webkitpresentationmodechanged', presentationChanged)
    return () => {
      tracks.removeEventListener('addtrack', watch)
      tracks.removeEventListener('change', tracksChanged)
      video.removeEventListener('seeked', collect)
      video.removeEventListener('enterpictureinpicture', enterPictureInPicture)
      video.removeEventListener('leavepictureinpicture', leavePictureInPicture)
      video.removeEventListener('webkitpresentationmodechanged', presentationChanged)
      for (const track of watched) track.removeEventListener('cuechange', collect)
      collectRef.current = () => {}
    }
  }, [videoRef])

  // Shifted cues have no cuechange of their own, so while an offset is set every frame checks which cue is due
  useEffect(() => {
    offsetRef.current = offsetSeconds
    collectRef.current()
    if (offsetSeconds === 0) return
    let frame = 0
    const tick = () => {
      if (!videoRef.current?.paused) collectRef.current()
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [offsetSeconds, videoRef])

  const top = cues.filter((cue) => cuePlacement(cue) === 'top')
  const bottom = cues.filter((cue) => cuePlacement(cue) === 'bottom')
  return (
    <>
      {top.length > 0 && (
        <div className={cn(LAYER, 'top-20')}>
          {top.map((cue, index) => (
            <CueBox key={`${cue.startTime}-${index}`} cue={cue} compact={compact} appearance={appearance} />
          ))}
        </div>
      )}
      {bottom.length > 0 && (
        <div className={cn(LAYER, 'transition-[bottom] duration-200', raised ? 'bottom-28 sm:bottom-32' : 'bottom-[max(1rem,5vh)]')}>
          {bottom.map((cue, index) => (
            <CueBox key={`${cue.startTime}-${index}`} cue={cue} compact={compact} appearance={appearance} />
          ))}
        </div>
      )}
    </>
  )
}

// The cue's own markup, italics and line breaks included, as the browser would have drawn it
function CueBox({ cue, compact, appearance }: { cue: VTTCue; compact: boolean; appearance: SubtitleAppearance }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.replaceChildren(cue.getCueAsHTML())
  }, [cue])
  const { className, style } = subtitleCueStyle(appearance, compact)
  return <div ref={ref} className={cn(SUBTITLE_CUE_TEXT, className)} style={style} />
}
