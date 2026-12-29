// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// One timeline over all parts of a title. Viewers see global time, the server gets part-local time

export interface MediaPart {
  id: string
  durationSeconds?: number
  title?: string
}

interface TimelinePosition {
  index: number
  localTime: number
}

export interface PartTimeline {
  parts: MediaPart[]
  duration: number
  multiPart: boolean
  partAt(index: number): MediaPart | undefined
  indexOf(fileId: string | null | undefined): number
  offsetOf(index: number): number
  locate(globalTime: number): TimelinePosition
  globalTimeOf(index: number, localTime: number): number
}

const emptyParts: MediaPart[] = []

export function buildPartTimeline(parts: MediaPart[] | undefined): PartTimeline {
  const list = parts && parts.length > 0 ? parts : emptyParts
  const offsets: number[] = []
  let total = 0
  for (const part of list) {
    offsets.push(total)
    total += Math.max(0, part.durationSeconds ?? 0)
  }

  const offsetOf = (index: number) => (index >= 0 && index < offsets.length ? offsets[index] : 0)

  return {
    parts: list,
    duration: total,
    multiPart: list.length > 1,
    partAt: (index) => (index >= 0 ? list[index] : undefined),
    indexOf: (fileId) => (fileId ? list.findIndex((part) => part.id === fileId) : -1),
    offsetOf,
    locate(globalTime) {
      if (list.length === 0) return { index: -1, localTime: globalTime }
      let index = 0
      while (index + 1 < list.length && globalTime >= offsets[index + 1]) index += 1
      return { index, localTime: Math.max(0, globalTime - offsets[index]) }
    },
    globalTimeOf: (index, localTime) => offsetOf(index) + localTime,
  }
}

export interface PartPlaybackState {
  media_file_id: string
  watched?: boolean
  progress_percent?: number
  current_time_seconds?: number
  last_played_at?: string
}

export interface PartsPlaybackSummary {
  watched: boolean
  progress_percent?: number
  resumeFileId: string
  remainingSeconds?: number
}

// Folds the per-file rows into the single progress the page shows and playback resumes at, and a one-file title keeps the server's numbers
export function summarizePartsPlayback(
  parts: MediaPart[],
  states: PartPlaybackState[],
): PartsPlaybackSummary | null {
  if (parts.length === 0) return null
  const stateOf = new Map(states.map((state) => [state.media_file_id, state]))

  if (parts.length === 1) {
    const state = stateOf.get(parts[0].id)
    if (!state) return null
    const duration = Math.max(0, parts[0].durationSeconds ?? 0)
    const position = state.watched ? duration : Math.min(state.current_time_seconds ?? 0, duration)
    return {
      watched: Boolean(state.watched),
      progress_percent: state.progress_percent,
      resumeFileId: parts[0].id,
      remainingSeconds: duration > 0 ? duration - position : undefined,
    }
  }

  let played = 0
  let total = 0
  let resumeIndex = -1
  let resumeAt = 0
  parts.forEach((part, index) => {
    const duration = Math.max(0, part.durationSeconds ?? 0)
    const state = stateOf.get(part.id)
    total += duration
    if (state?.watched) {
      played += duration
      return
    }
    const position = state?.current_time_seconds ?? 0
    played += Math.min(position, duration || position)
    if (position <= 0) return
    const startedAt = Date.parse(state?.last_played_at || '') || 0
    if (resumeIndex < 0 || startedAt >= resumeAt) {
      resumeIndex = index
      resumeAt = startedAt
    }
  })

  if (resumeIndex < 0) {
    resumeIndex = parts.findIndex((part) => !stateOf.get(part.id)?.watched)
  }

  const watched = parts.every((part) => stateOf.get(part.id)?.watched)
  return {
    watched,
    progress_percent: total > 0 ? (played / total) * 100 : undefined,
    resumeFileId: parts[resumeIndex >= 0 ? resumeIndex : 0].id,
    remainingSeconds: total > 0 ? Math.max(0, total - played) : undefined,
  }
}
