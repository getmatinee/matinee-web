// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Picks the picture-in-picture a player can offer, since the browsers, the iPhone web view and the Android app each have their own

export type PictureInPictureMode = 'standard' | 'webkit' | 'android'

export type WebkitVideo = HTMLVideoElement & {
  webkitPresentationMode?: string
  webkitSupportsPresentationMode?: (mode: string) => boolean
  webkitSetPresentationMode?: (mode: string) => void
  webkitSupportsFullscreen?: boolean
  webkitEnterFullscreen?: () => void
}

// WebKit shows only the video there, so nothing the page draws over it is visible
export function presentedOutsidePage(video: Pick<WebkitVideo, 'webkitPresentationMode'>): boolean {
  return video.webkitPresentationMode === 'picture-in-picture' || video.webkitPresentationMode === 'fullscreen'
}

// The iPhone web view has no standard API, and the Android WebView has neither, so the app shrinks its whole activity instead
export function pictureInPictureMode(
  doc: { pictureInPictureEnabled?: boolean },
  probe: Pick<WebkitVideo, 'webkitSupportsPresentationMode'> | null,
  androidSupported: boolean,
): PictureInPictureMode | null {
  if (doc.pictureInPictureEnabled) return 'standard'
  if (probe?.webkitSupportsPresentationMode?.('picture-in-picture')) return 'webkit'
  if (androidSupported) return 'android'
  return null
}
