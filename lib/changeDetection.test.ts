// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for grouping libraries by change detection

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

import { groupLibraryWatches, watchCaption } from '@/lib/changeDetection'
import { SUPPORTED_LOCALES } from '@/lib/i18n/locales'
import type { LibraryWatch } from '@/lib/jobsFeed'

function watch(name: string, mode: LibraryWatch['mode'], reason?: string, fs?: string): LibraryWatch {
  return { library_id: name.toLowerCase(), library_name: name, mode, reason, fs, folders: 1 }
}

const rows = (libraries: LibraryWatch[]) =>
  groupLibraryWatches(libraries).map((group) => [group.mode, group.reason ?? '', group.fs ?? '', group.names.join(', ')])

const captionKeys = (libraries: LibraryWatch[]) => groupLibraryWatches(libraries).map((group) => watchCaption(group, 5).map((part) => part.key))

const SERVER_REASONS = ['network', 'watch_limit', 'instance_limit', 'watch_denied', 'unsupported', 'notify_failed', 'unreachable', 'library_off']
const MODES: LibraryWatch['mode'][] = ['starting', 'events', 'poll', 'unavailable', 'off']

test('change detection rows', async (tc) => {
  const cases = [
    {
      name: 'libraries on one network share collapse into one row in library order',
      libraries: [watch('Series', 'poll', 'network', 'NFS'), watch('Movies', 'poll', 'network', 'NFS'), watch('Music', 'poll', 'network', 'NFS')],
      want: [['poll', 'network', 'NFS', 'Series, Movies, Music']],
    },
    {
      name: 'another filesystem keeps its own row',
      libraries: [watch('Series', 'poll', 'network', 'NFS'), watch('Movies', 'poll', 'network', 'SMB')],
      want: [
        ['poll', 'network', 'NFS', 'Series'],
        ['poll', 'network', 'SMB', 'Movies'],
      ],
    },
    {
      name: 'another reason keeps its own row',
      libraries: [watch('Series', 'poll', 'watch_limit'), watch('Movies', 'poll', 'network', 'NFS'), watch('Kids', 'poll', 'watch_limit')],
      want: [
        ['poll', 'watch_limit', '', 'Series, Kids'],
        ['poll', 'network', 'NFS', 'Movies'],
      ],
    },
    {
      name: 'another mode keeps its own row even without a reason',
      libraries: [watch('Music', 'events'), watch('Books', 'starting')],
      want: [
        ['events', '', '', 'Music'],
        ['starting', '', '', 'Books'],
      ],
    },
    {
      name: 'rows follow the first library of each state',
      libraries: [watch('Series', 'poll', 'network', 'NFS'), watch('Music', 'events'), watch('Movies', 'poll', 'network', 'NFS'), watch('Books', 'events')],
      want: [
        ['poll', 'network', 'NFS', 'Series, Movies'],
        ['events', '', '', 'Music, Books'],
      ],
    },
    { name: 'no libraries give no rows', libraries: [], want: [] },
  ]
  for (const c of cases) {
    await tc.test(c.name, () => assert.deepEqual(rows(c.libraries), c.want))
  }
})

test('change detection captions', async (tc) => {
  const cases = [
    {
      name: 'one library keeps the singular sentence',
      libraries: [watch('Series', 'poll', 'network', 'NFS')],
      want: [['changeDetection.reason.network', 'changeDetection.pollEvery']],
    },
    {
      name: 'a shared row reads in the plural',
      libraries: [watch('Series', 'poll', 'network', 'NFS'), watch('Movies', 'poll', 'network', 'NFS')],
      want: [['changeDetection.reason.network', 'changeDetection.pollEveryMany']],
    },
    {
      name: 'several unreachable libraries name their folders',
      libraries: [watch('Series', 'unavailable', 'unreachable'), watch('Movies', 'unavailable', 'unreachable')],
      want: [['changeDetection.reason.unreachableMany']],
    },
    {
      name: 'several switched off libraries name these libraries',
      libraries: [watch('Series', 'off', 'library_off'), watch('Movies', 'off', 'library_off')],
      want: [['changeDetection.reason.libraryOffMany']],
    },
    {
      name: 'a reason that fits any count stays the same',
      libraries: [watch('Series', 'poll', 'watch_denied'), watch('Movies', 'poll', 'watch_denied')],
      want: [['changeDetection.reason.watchDenied', 'changeDetection.pollEveryMany']],
    },
    { name: 'an instant library has no caption', libraries: [watch('Music', 'events')], want: [[]] },
  ]
  for (const c of cases) {
    await tc.test(c.name, () => assert.deepEqual(captionKeys(c.libraries), c.want))
  }
})

test('every caption key exists in every catalog', async () => {
  const keys = new Set<string>()
  for (const mode of MODES) {
    for (const reason of SERVER_REASONS) {
      for (const names of [['Series'], ['Series', 'Movies']]) {
        for (const part of watchCaption({ key: '', mode, reason, fs: 'NFS', names }, 5)) keys.add(part.key)
      }
    }
  }
  assert.ok(keys.has('changeDetection.reason.libraryOffMany'))
  for (const locale of SUPPORTED_LOCALES) {
    const catalog = JSON.parse(await readFile(new URL(`../locales/${locale}.json`, import.meta.url), 'utf8'))
    const missing = [...keys].filter((key) => !(key in catalog))
    assert.deepEqual(missing, [], locale)
  }
})
