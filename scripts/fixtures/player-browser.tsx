// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Mounts playback controls, track selection and seek previews in a browser

import { useRef } from 'react'
import { createRoot } from 'react-dom/client'
import type Hls from 'hls.js'
import { AuthProvider } from '../../contexts/AuthContext'
import { LocaleProvider } from '../../lib/i18n'
import VideoPlayerModal from '../../components/player/VideoPlayerModal'
import { usePlayerTracks } from '../../components/player/usePlayerTracks'
import { useTrickplay } from '../../components/player/useTrickplay'
import type { PlayerTrack, TrackDefaults } from '../../lib/mediaFileTracks'
import TrickplayThumbnail from '../../components/player/TrickplayThumbnail'
import { trickplayPreview, type TrickplayManifest } from '../../lib/trickplay'

type Config = { fileId: string; subtitles: PlayerTrack[]; audio?: PlayerTrack[]; defaults: TrackDefaults }
declare global {
  interface Window {
    renderPlayer: (fileId: string, open?: boolean, seriesMediaId?: string | null, parts?: import('../../lib/partTimeline').MediaPart[]) => void
    renderTracks: (config: Config) => void
    renderPreview: (manifest: TrickplayManifest, seconds: number) => void
    renderPreviewLoader: () => void
    loadPreview: ReturnType<typeof useTrickplay>['loadTrickplay']
    stopPreview: () => void
    tracks: ReturnType<typeof usePlayerTracks>
    trackVideo: HTMLVideoElement
    trackHls: Hls | null
    restarts: number
  }
}

const root = createRoot(document.getElementById('root')!)
window.restarts = 0
function Tracks({ config }: { config: Config }) {
  const hlsRef = useRef<Hls | null>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  hlsRef.current = window.trackHls ?? null
  const tracks = usePlayerTracks({ fileId: config.fileId, hlsRef, videoRef, audioTracks: config.audio ?? [],
    subtitleTracks: config.subtitles, defaultSubtitleLanguage: config.defaults.subtitleLanguage,
    defaultSubtitleForced: config.defaults.subtitleForced, sessionQuality: 'original', onSubtitleSessionChange: () => { window.restarts++ },
  })
  window.tracks = tracks
  return <><video ref={(video) => { videoRef.current = video; if (video) window.trackVideo = video }} />
    <select aria-label="hook-subtitles" value={tracks.subtitleTrack} onChange={(event) => tracks.onSubtitleChange(event.target.value)}>
      {tracks.subtitleOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select></>
}
window.renderTracks = (config) => root.render(<AuthProvider><LocaleProvider><Tracks config={config} /></LocaleProvider></AuthProvider>)
function PreviewLoader() {
  const { loadTrickplay, trickplayPreviewFor, stopTrickplayPolling } = useTrickplay()
  window.loadPreview = loadTrickplay
  window.stopPreview = stopTrickplayPolling
  const preview = trickplayPreviewFor('refresh-preview', 0)
  return preview ? <TrickplayThumbnail preview={preview} className="preview-test" /> : null
}
window.renderPreviewLoader = () => root.render(<PreviewLoader />)
window.renderPreview = (manifest, seconds) => {
  const preview = trickplayPreview(manifest, 'preview', seconds, 'stream+token&value', window.location.origin)
  root.render(preview ? <TrickplayThumbnail preview={preview} className="preview-test" /> : null)
}
window.renderPlayer = (fileId, open = true, seriesMediaId = 'series', parts) => root.render(<AuthProvider><LocaleProvider>
  <VideoPlayerModal open={open} onClose={() => window.renderPlayer(fileId, false, seriesMediaId)}
    mediaFileId={fileId} parts={parts} title="Subtitle test" seriesMediaId={seriesMediaId ?? undefined} startTime={2} />
</LocaleProvider></AuthProvider>)
