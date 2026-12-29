// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// The quality menu of the video player, where the original and the rungs open a new stream session and the levels of a transcode switch inside one

import { QUALITY_RUNGS, rungsBelow } from '@/lib/qualityRungs'

export const ORIGINAL_QUALITY = 'original'

export interface QualityOption {
  label: string
  value: string
  height?: number
}

// True for the original and the rungs, which the server answers with another session, and false for a level of the running transcode
export function isSessionQuality(value: string): boolean {
  return value === ORIGINAL_QUALITY || QUALITY_RUNGS.some((rung) => rung.value === value)
}

// Empty when the source has no lower quality
export function sessionQualityOptions(sourceHeight: number | undefined, originalLabel: string): QualityOption[] {
  const rungs = rungsBelow(sourceHeight ?? null)
  if (rungs.length === 0) return []
  return [{ label: originalLabel, value: ORIGINAL_QUALITY }, ...rungs.map((rung) => ({ label: rung.value, value: rung.value, height: rung.height }))]
}

// The levels of a transcode, with the way back to the original before them when the session was opened below it
export function transcodeQualityOptions(levels: QualityOption[], sessionQuality: string, originalLabel: string): QualityOption[] {
  return sessionQuality === ORIGINAL_QUALITY ? levels : [{ label: originalLabel, value: ORIGINAL_QUALITY }, ...levels]
}
