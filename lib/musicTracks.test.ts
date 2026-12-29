// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for track rows and their downloads

import assert from 'node:assert/strict'
import test from 'node:test'

import { albumQueue, mediaDownloadRequest, playableTracksOf, trackProgressPercent } from '@/lib/musicTracks'

const GONE = '2026-12-01T00:00:00Z'
const album = {
  id: 'album',
  title: 'Album',
  media_type: 'music',
  files: [
    { id: 'three', track_number: 3, title: 'Three' },
    { id: 'one', track_number: 1, title: 'One', missing_since: GONE },
    { id: 'two', track_number: 2, title: 'Two' },
  ],
}

test('a queue holds the tracks that can play and starts at the asked one', () => {
  const whole = albumQueue(album)
  assert.deepEqual(whole.tracks.map((track) => track.mediaFileId), ['two', 'three'])
  assert.equal(whole.index, 0)
  const third = albumQueue(album, { fileId: 'three', startTime: 40 })
  assert.equal(third.tracks[third.index].mediaFileId, 'three')
  assert.equal(third.startTime, 40)
})

test('the position of a track that is gone does not move to the one that plays instead', () => {
  assert.deepEqual(
    [albumQueue(album, { fileId: 'one', startTime: 300 })].map(({ index, startTime }) => ({ index, startTime })),
    [{ index: 0, startTime: 0 }],
  )
})

test('a caller that knows the files on the device decides what plays', () => {
  const offline = albumQueue(album, { fileId: 'one', startTime: 12, playable: (id) => id === 'one' })
  assert.deepEqual(offline.tracks.map((track) => track.mediaFileId), ['one'])
  assert.equal(offline.startTime, 12)
})

test('a list leaves out the tracks the server marks as gone', () => {
  const raw = { track_title: 'Track', album_id: 'album', album_title: 'Album' }
  const kept = playableTracksOf([{ ...raw, media_file_id: 'gone', unavailable: true }, { ...raw, media_file_id: 'there' }])
  assert.deepEqual(kept.map((track) => track.media_file_id), ['there'])
})

test('progress is drawn only for a track that is part way through', () => {
  assert.equal(trackProgressPercent(undefined), 0)
  assert.equal(trackProgressPercent({ watched: true, progress_percent: 100 }), 0)
  assert.equal(trackProgressPercent({ watched: false, progress_percent: 14 }), 14)
  assert.equal(trackProgressPercent({ watched: false }), 0)
})

test('a download takes the media type the server sends and only audio asks for a bitrate', () => {
  const book = mediaDownloadRequest('book', { media_type: 'audiobook', title: 'Book' }, [{ id: 'part' }])
  assert.equal(book?.mediaType, 'audiobook')
  assert.equal(typeof book?.audioKbps, 'number')
  const film = mediaDownloadRequest('film', { media_type: 'movie', title: 'Film' }, [{ id: 'file' }])
  assert.equal(film?.mediaType, 'movie')
  assert.equal(film?.audioKbps, undefined)
  assert.equal(mediaDownloadRequest('empty', { media_type: 'music', title: 'Album' }, []), null)
})
