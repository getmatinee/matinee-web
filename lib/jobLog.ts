// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Grows the log of a running job from the new entries the jobs socket sends
export interface JobLogState {
  text: string
  entries: number
}
export interface JobLogFrame {
  job_id: string
  from: number
  entries: string[]
}
export const EMPTY_JOB_LOG: JobLogState = { text: '', entries: 0 }
export function appendJobLog(state: JobLogState, frame: Pick<JobLogFrame, 'from' | 'entries'>): JobLogState | null {
  if (frame.from > state.entries) return null
  const fresh = frame.entries.slice(state.entries - frame.from)
  if (fresh.length === 0) return state
  return { text: state.text + fresh.join(''), entries: state.entries + fresh.length }
}
