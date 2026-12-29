// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Maps playback time to authenticated preview sheets and their visible cells

export interface TrickplayManifest {
  ready?: boolean
  interval: number
  count: number
  width: number
  height: number
  columns: number
  rows: number
  url_template: string
}

export interface TrickplayPreview {
  column: number
  row: number
  columns: number
  rows: number
  width: number
  height: number
  src: string
  prefetchSrc?: string
}

// Sheets beyond this in either direction are more than an older TV uploads as one texture
const MAX_SHEET_PIXELS = 4096

export function trickplayPreview(manifest: TrickplayManifest, fileId: string, seconds: number, token: string | null, baseUrl: string): TrickplayPreview | null {
  if (!token) return null
  const { interval, count, columns, rows, width, height, url_template: template } = manifest
  if (!Number.isFinite(interval) || interval <= 0 || !Number.isFinite(seconds) ||
      ![count, columns, rows, width, height].every((value) => Number.isSafeInteger(value) && value > 0) ||
      columns * width > MAX_SHEET_PIXELS || rows * height > MAX_SHEET_PIXELS) return null
  if (typeof template !== 'string' || !template.startsWith(`/api/trickplay/${fileId}/`) || !template.includes('{index}')) return null
  const frame = Math.min(count - 1, Math.max(0, Math.floor(seconds / interval)))
  const perSheet = columns * rows
  const cell = frame % perSheet
  const sheet = Math.floor(frame / perSheet) + 1
  const lastSheet = Math.ceil(count / perSheet)
  const neighbor = cell >= perSheet - columns && sheet < lastSheet
    ? sheet + 1
    : cell < columns && sheet > 1 ? sheet - 1 : undefined
  const imageUrl = (index: number) => `${baseUrl}${template.replace('{index}', String(index))}${template.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`
  return {
    column: cell % columns, row: Math.floor(cell / columns), columns, rows, width, height,
    src: imageUrl(sheet),
    prefetchSrc: neighbor ? imageUrl(neighbor) : undefined,
  }
}
