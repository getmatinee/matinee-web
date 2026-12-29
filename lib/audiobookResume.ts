// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Where an audiobook continues. The TV app's AlbumScreen carries its own copy of this rule, so change them together

export interface ChapterPlaybackState {
  watched: boolean
  current_time_seconds?: number
}

export interface AudiobookResumePoint {
  fileId: string | null
  startTime: number
  resuming: boolean
}

export function chapterStartTime(state: ChapterPlaybackState | undefined): number {
  if (!state || state.watched) return 0
  return state.current_time_seconds ?? 0
}

// Starts over at the first chapter once every chapter is watched
export function audiobookResumePoint(
  files: Array<{ id: string }>,
  fileStates: Record<string, ChapterPlaybackState>,
): AudiobookResumePoint {
  const target = files.find((file) => !fileStates[file.id]?.watched) ?? files[0]
  if (!target) return { fileId: null, startTime: 0, resuming: false }
  const startTime = chapterStartTime(fileStates[target.id])
  return {
    fileId: target.id,
    startTime,
    resuming: target.id !== files[0].id || startTime > 0,
  }
}
