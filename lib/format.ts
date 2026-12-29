// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Formats durations as m:ss or h:mm:ss, plus elapsed spans, byte sizes and uptime
interface FormatDurationOptions {
  fallback?: string
}

// Promotes an hour or more to h:mm:ss, since m:ss would read a ten hour audiobook as 0:00
export function formatDuration(seconds: number | null | undefined, options: FormatDurationOptions = {}): string {
  const { fallback = '0:00' } = options
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return fallback
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = Math.floor(seconds % 60)
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  }
  return `${m}:${String(s).padStart(2, '0')}`
}

// Reads the year from the ISO string, since a Date parse shifts UTC-midnight release dates into the previous year west of UTC
export function releaseYear(date: string | null | undefined): string {
  return date ? String(date).slice(0, 4) : ''
}

const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB'] as const

// With a locale the number follows the language, and digits that say nothing are dropped
export function formatBytes(bytes: number | null | undefined, options: { fallback?: string; decimals?: number; locale?: string } = {}): string {
  const { fallback = '0 B' } = options
  if (bytes == null || !Number.isFinite(bytes) || bytes <= 0) return fallback
  let size = bytes
  let i = 0
  while (size >= 1024 && i < BYTE_UNITS.length - 1) {
    size /= 1024
    i++
  }
  const decimals = i <= 1 ? 0 : (options.decimals ?? (i === 2 ? 1 : 2))
  if (options.locale) return `${new Intl.NumberFormat(options.locale, { maximumFractionDigits: decimals }).format(size)} ${BYTE_UNITS[i]}`
  return `${size.toFixed(decimals)} ${BYTE_UNITS[i]}`
}

export function formatHours(seconds: number, locale: string): string {
  const hours = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: false })
  return `${hours.format(seconds / 3600)} h`
}

export function formatPercent(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 }).format(value / 100)
}

// The unit comes from Intl, so the degree sign never has to appear in the source
export function formatCelsius(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, { style: 'unit', unit: 'celsius', maximumFractionDigits: 0 }).format(value)
}

export function formatElapsed(start: string, end: string): string {
  const ms = new Date(end).getTime() - new Date(start).getTime()
  if (!Number.isFinite(ms) || ms < 0) return ''
  if (ms < 1000) return `${ms}ms`
  const sec = Math.round(ms / 1000)
  if (sec < 60) return `${sec}s`
  return `${Math.floor(sec / 60)}m ${sec % 60}s`
}

export function formatUptime(seconds: number): string {
  const d = Math.floor(seconds / 86400)
  const h = Math.floor((seconds % 86400) / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  if (d > 0) return `${d}d ${h}h`
  if (h > 0) return `${h}h ${m}m`
  return `${m}m`
}
