// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Hour-format normalization and locale-bound formatters for times, datetimes and log timestamps

export type HourFormat = '12' | '24'
export const SERVER_DATETIME_EVENT = 'matinee:server-datetime'
export function normalizeHourFormat(value?: string | null): HourFormat {
  return value === '12' ? '12' : '24'
}

export function emitServerDateTime(timezone: string, hourFormat: HourFormat) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SERVER_DATETIME_EVENT, { detail: { timezone, hourFormat } }))
  }
}

export function detectedTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || ''
  } catch {
    return ''
  }
}

function toDate(value: string | number | Date): Date {
  return value instanceof Date ? value : new Date(value)
}

// formatDate and formatDay read in UTC so a plain YYYY-MM-DD never shifts a day, and dayKey returns such a day in the set time zone
export interface DateTimeFormatters {
  formatDate: (value: string | number | Date) => string
  formatTime: (value: string | number | Date) => string
  formatDateTime: (value: string | number | Date) => string
  formatLogTimestamp: (value: string | number | Date) => string
  formatClock: (value: string | number | Date) => string
  formatDay: (day: string) => string
  dayKey: (value: string | number | Date) => string
}

export function makeDateTimeFormatters(
  languageTag: string,
  timezone: string,
  hourFormat: HourFormat
): DateTimeFormatters {
  const loc: string | undefined = languageTag || undefined
  const zone = timezone || undefined
  const hour12 = hourFormat === '12'

  const timeOpts: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit', timeZone: zone, hour12 }
  const dateTimeOpts: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short', timeZone: zone, hour12 }
  const clockOpts: Intl.DateTimeFormatOptions = { ...timeOpts, second: '2-digit' }
  const dayOpts: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }
  const dayFormat = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: zone })
  const dateOpts: Intl.DateTimeFormatOptions = { dateStyle: 'long', timeZone: 'UTC' }
  const logFormat = new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    timeZone: zone,
    hour12,
  })

  const formatLogTimestamp = (value: string | number | Date) => {
    const date = toDate(value)
    if (Number.isNaN(date.getTime())) return ''
    const parts: Record<string, string> = {}
    for (const part of logFormat.formatToParts(date)) parts[part.type] = part.value
    const clock = `${parts.hour}:${parts.minute}:${parts.second}`
    const period = parts.dayPeriod ? ` ${parts.dayPeriod}` : ''
    return `${parts.year}-${parts.month}-${parts.day} ${clock}${period}`
  }

  return {
    formatDate: (value) => toDate(value).toLocaleDateString(loc, dateOpts),
    formatTime: (value) => toDate(value).toLocaleTimeString(loc, timeOpts),
    formatDateTime: (value) => toDate(value).toLocaleString(loc, dateTimeOpts),
    formatLogTimestamp,
    formatClock: (value) => toDate(value).toLocaleTimeString(loc, clockOpts),
    formatDay: (day) => toDate(day).toLocaleDateString(loc, dayOpts),
    dayKey: (value) => dayFormat.format(toDate(value)),
  }
}
