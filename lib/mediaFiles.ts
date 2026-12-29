// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Reads the file list of a media detail payload the way the player wants it

import type { MediaPart } from '@/lib/partTimeline'

interface RawMediaFile {
  id?: string
  title?: string | null
  duration_seconds?: number | null
  missing_since?: string | null
}

// The server returns a title's files in playback order, so a movie split into parts plays as one
export function mediaParts(media: { files?: RawMediaFile[] | null } | null | undefined): MediaPart[] {
  const files = media?.files
  if (!Array.isArray(files)) return []
  return files
    .filter((file): file is RawMediaFile & { id: string } => Boolean(file?.id))
    .map((file) => ({
      id: file.id,
      durationSeconds: file.duration_seconds ?? undefined,
      title: file.title ?? undefined,
    }))
}

export function partsRuntimeSeconds(parts: MediaPart[]): number {
  return parts.reduce((total, part) => total + (part.durationSeconds ?? 0), 0)
}

// Scans stamp missing_since on an absent file and clear it once the file is back, so any timestamp means gone
export function fileUnavailable(file: RawMediaFile | null | undefined): boolean {
  return Boolean(file?.missing_since)
}

// One gone part makes the title unplayable, since its files play as one sequence
export function anyFileUnavailable(files: RawMediaFile[] | null | undefined): boolean {
  return Array.isArray(files) && files.some(fileUnavailable)
}

export function allFilesUnavailable(files: RawMediaFile[] | null | undefined): boolean {
  return Array.isArray(files) && files.length > 0 && files.every(fileUnavailable)
}
