// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests of the day headings, the local times of job logs and the time zone behind both

import assert from 'node:assert/strict'
import test from 'node:test'
import { makeDateTimeFormatters } from '@/lib/datetime'
import { dayLabel, groupByDay, localLogTimes } from '@/lib/dayGroups'

const zurich = makeDateTimeFormatters('de-DE', 'Europe/Zurich', '24')

test('days follow the server time zone, not UTC', () => {
  const times = ['2026-12-25T09:26:00Z', '2026-12-24T23:41:00Z', '2026-12-24T22:59:00Z']
  assert.deepEqual(groupByDay(times, (time) => time, zurich.dayKey), [
    { key: '2026-12-25', items: times.slice(0, 2) },
    { key: '2026-12-24', items: times.slice(2) },
  ])
})

test('the last two days have a name, across a clock change too', () => {
  const label = (key: string, now: string) => dayLabel(key, zurich, (text) => text, Date.parse(now))
  assert.equal(label('2026-12-25', '2026-12-24T23:30:00Z'), 'common.today')
  assert.equal(label('2026-12-24', '2026-12-24T23:30:00Z'), 'common.yesterday')
  assert.equal(label('2026-10-24', '2026-10-25T22:30:00Z'), 'common.yesterday')
  assert.equal(label('2026-12-23', '2026-12-25T10:00:00Z'), 'Mittwoch, 23. Dezember')
})

test('job logs show local clock times and keep every other bracket', () => {
  const log = '[2026-12-25T09:26:50Z] Scan of [Serien] started\n[2026-12-25T23:05:01Z] Done at 2026-12-25T23:05:01Z'
  assert.equal(localLogTimes(log, zurich.formatClock), '10:26:50 Scan of [Serien] started\n00:05:01 Done at 2026-12-25T23:05:01Z')
})
