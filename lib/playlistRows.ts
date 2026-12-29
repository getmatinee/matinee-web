// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Rows of a playlist and the request that stores a new order

interface PositionedTrack {
  media_file_id: string
  position?: number
  unavailable?: boolean
}

interface PositionedGhost {
  id: string
  position: number
}

// Gone rows lost their file, ghost rows never had a catalogue entry. queueIndex is the row's place among the playable tracks
export type PlaylistRow<T, G> = { kind: 'track'; track: T; queueIndex: number } | { kind: 'gone'; track: T } | { kind: 'ghost'; ghost: G }

export type PlaylistOrderEntry = { track_id: string } | { ghost_id: string }

// At the same position a track comes before a missing one, as on the server
export function mergePlaylistRows<T extends PositionedTrack, G extends PositionedGhost>(tracks: T[], ghosts: G[]): PlaylistRow<T, G>[] {
  let queueIndex = 0
  const rows: Array<{ position: number; order: number; row: PlaylistRow<T, G> }> = tracks.map((track, index) => ({
    position: track.position ?? index,
    order: 0,
    row: track.unavailable ? { kind: 'gone', track } : { kind: 'track', track, queueIndex: queueIndex++ },
  }))
  ghosts.forEach((ghost) => rows.push({ position: ghost.position, order: 1, row: { kind: 'ghost', ghost } }))
  rows.sort((a, b) => a.position - b.position || a.order - b.order)
  return rows.map((entry) => entry.row)
}

// The rows as the body of PUT /playlists/:id/order
export function playlistOrderEntries<T extends PositionedTrack, G extends PositionedGhost>(rows: PlaylistRow<T, G>[]): PlaylistOrderEntry[] {
  return rows.map((row) => (row.kind === 'ghost' ? { ghost_id: row.ghost.id } : { track_id: row.track.media_file_id }))
}

// Tracks and ghosts carrying the place each has in rows, so a merge of them gives rows again
export function withRowPositions<T extends PositionedTrack, G extends PositionedGhost>(rows: PlaylistRow<T, G>[]): { tracks: T[]; ghosts: G[] } {
  const tracks: T[] = []
  const ghosts: G[] = []
  rows.forEach((row, position) => {
    if (row.kind === 'ghost') ghosts.push({ ...row.ghost, position })
    else tracks.push({ ...row.track, position })
  })
  return { tracks, ghosts }
}
