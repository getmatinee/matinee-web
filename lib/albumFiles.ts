// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Album order, disc breaks and the titles untagged files fall back to, the same on every surface

export interface AlbumFile {
  disc_number?: number
  track_number?: number
  title?: string
  file_path?: string
}

// Disc first, then track number, with unnumbered files sorted last
function compareDiscTrack(a: AlbumFile, b: AlbumFile): number {
  return (a.disc_number ?? 1) - (b.disc_number ?? 1) || (a.track_number ?? 9999) - (b.track_number ?? 9999)
}

// Every surface lists an album in this order, and unnumbered files fall back to their title or filename
export function sortAlbumFiles<T extends AlbumFile>(files: T[] | null | undefined): T[] {
  return [...(files || [])].sort(
    (a, b) =>
      compareDiscTrack(a, b) ||
      (a.title || a.file_path || '').localeCompare(b.title || b.file_path || ''),
  )
}

export function countDiscs(files: AlbumFile[]): number {
  return new Set(files.map((file) => file.disc_number ?? 1)).size
}

export function startsNewDisc(files: AlbumFile[], index: number): boolean {
  if (index === 0) return true
  return (files[index].disc_number ?? 1) !== (files[index - 1].disc_number ?? 1)
}

// Filename without its extension and with underscores read as spaces
export function trackTitleFromFile(file: AlbumFile): string {
  if (file.title) return file.title
  if (file.file_path) {
    const base = file.file_path.split('/').pop() || file.file_path
    return base.replace(/\.[^.]+$/, '').replace(/_/g, ' ')
  }
  return 'Untitled'
}
