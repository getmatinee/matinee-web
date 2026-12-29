// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Groups a list by the day of its entries and names the last two days by word

import type { DateTimeFormatters } from '@/lib/datetime'

type Translate = (key: string) => string

export interface DayGroup<T> {
  key: string
  items: T[]
}

// Neighbours share a group, so the order of the list stays as it is
export function groupByDay<T>(items: T[], timeOf: (item: T) => string, dayKey: DateTimeFormatters['dayKey']): DayGroup<T>[] {
  const groups: DayGroup<T>[] = []
  for (const item of items) {
    const key = dayKey(timeOf(item))
    const last = groups[groups.length - 1]
    if (last?.key === key) last.items.push(item)
    else groups.push({ key, items: [item] })
  }
  return groups
}

export function dayLabel(key: string, format: Pick<DateTimeFormatters, 'dayKey' | 'formatDay'>, t: Translate, now = Date.now()): string {
  const today = format.dayKey(now)
  if (key === today) return t('common.today')
  // Noon keeps the step to the day before clear of a clock change
  if (key === new Date(Date.parse(`${today}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10)) return t('common.yesterday')
  return format.formatDay(key)
}

const JOB_LOG_TIME = /^\[(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z)\]/gm

// Job logs are written in UTC, while the page shows every time in the zone of the server settings
export function localLogTimes(text: string, formatClock: DateTimeFormatters['formatClock']): string {
  return text.replace(JOB_LOG_TIME, (_, time: string) => formatClock(time))
}
