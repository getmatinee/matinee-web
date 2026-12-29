// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for leaving missing files out of the queue

import assert from 'node:assert/strict'
import test from 'node:test'
import { playableTracksOf, type RawMusicTrack } from '@/lib/musicTracks'

const track = (id: string, unavailable?: boolean): RawMusicTrack =>
  ({ media_file_id: id, track_title: id, album_id: 'album', album_title: 'Album', unavailable }) as RawMusicTrack

test('a track whose file is gone never reaches the play queue', () => {
  const rows = [track('one'), track('gone', true), track('two')]
  assert.deepEqual(playableTracksOf(rows).map((t) => t.media_file_id), ['one', 'two'])
})

test('a list with nothing playable left builds no queue at all', () => {
  assert.deepEqual(playableTracksOf([track('gone', true)]), [])
})
