// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Stream quality rungs the player offers and the ceiling that hides the ones a source cannot fill

// Asking for a height below the source is what makes the server transcode instead of direct play
export const QUALITY_RUNGS = [
  { value: '2160p', height: 2160 },
  { value: '1080p', height: 1080 },
  { value: '720p', height: 720 },
  { value: '480p', height: 480 },
]

// Portrait pictures are named by their width, as 1080p for 1080x1920
export function pictureQuality(picture: { width?: number; height?: number }): number {
  return Math.min(picture.width || Infinity, picture.height || 0)
}

// Prefers the server height, then the track list, which for a transcode only knows the rendition, then the playing height
export function qualityCeiling({
  serverHeight,
  trackHeight,
  playingHeight,
  quality,
  directPlay,
}: {
  serverHeight: number | null
  trackHeight: number | null
  playingHeight: number | null
  quality: string
  directPlay: boolean
}): number | null {
  if (serverHeight != null) return serverHeight
  if (trackHeight != null) return trackHeight
  if (playingHeight == null) return null
  if (directPlay || quality === 'original') return playingHeight
  const asked = QUALITY_RUNGS.find((rung) => rung.value === quality)?.height
  return asked != null && playingHeight < asked ? playingHeight : null
}

export function rungsBelow(ceiling: number | null): typeof QUALITY_RUNGS {
  return ceiling == null ? QUALITY_RUNGS : QUALITY_RUNGS.filter((rung) => rung.height < ceiling)
}
