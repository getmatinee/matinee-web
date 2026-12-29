// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for loading watched and progress marks

import assert from 'node:assert/strict'
import test from 'node:test'
import { api } from '@/lib/api'
import { withPlaybackSummaries } from '@/lib/playbackSummary'

type Item = { id: string; media_type: string; title: string; playback_state?: unknown }

const items: Item[] = [
  { id: 'film', media_type: 'movie', title: 'Film' },
  { id: 'album', media_type: 'music', title: 'Album' },
  { id: 'book', media_type: 'audiobook', title: 'Book' },
  { id: 'show', media_type: 'tv_series', title: 'Show' },
]

async function withSummaryServer(answer: (ids: string[]) => Promise<unknown>, run: (requests: string[][]) => Promise<void>) {
  const original = api.post
  const requests: string[][] = []
  api.post = (async (url: string, body: { media_ids: string[] }) => {
    assert.equal(url, '/playback/summary')
    requests.push(body.media_ids)
    return { data: await answer(body.media_ids) }
  }) as typeof api.post
  try {
    await run(requests)
  } finally {
    api.post = original
  }
}

const answerEvery = async (ids: string[]) =>
  ids.map((id) => ({ media_id: id, watched: id === 'film', in_progress: id === 'book', progress_percent: id === 'book' ? 40 : 0 }))

test('music albums stay out of the summary request and never get a mark', async () => {
  await withSummaryServer(answerEvery, async (requests) => {
    const merged = await withPlaybackSummaries(items)
    assert.ok(!requests.flat().includes('album'))
    assert.equal(merged[1], items[1])
    assert.equal(merged[1].playback_state, undefined)
  })
})

test('a list of only music sends no request and comes back as the same array', async () => {
  await withSummaryServer(answerEvery, async (requests) => {
    const albums = items.filter((m) => m.media_type === 'music')
    assert.equal(await withPlaybackSummaries(albums), albums)
    assert.deepEqual(requests, [])
  })
})

test('every other id goes out in one request and its answer lands on the matching item', async () => {
  await withSummaryServer(answerEvery, async (requests) => {
    const merged = await withPlaybackSummaries(items)
    assert.deepEqual(requests, [['film', 'book', 'show']])
    assert.deepEqual(merged[0].playback_state, { watched: true, progress_percent: 0, current_time_seconds: 0, current_file_id: undefined })
    assert.deepEqual(merged[2].playback_state, { watched: false, progress_percent: 40, current_time_seconds: 1, current_file_id: undefined })
    assert.equal(merged[2].title, 'Book')
  })
})

test('a failed summary request leaves every item as it was', async () => {
  await withSummaryServer(async () => { throw new Error('summary failed') }, async (requests) => {
    const merged = await withPlaybackSummaries(items)
    assert.equal(requests.length, 1)
    assert.equal(merged, items)
  })
})
