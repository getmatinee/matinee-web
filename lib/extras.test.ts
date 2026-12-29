// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for trailer links and extras

import assert from 'node:assert/strict'
import test from 'node:test'

import { NO_EXTRAS, parseTitleExtras, trailerEmbed, trailerLink, trailerSite } from '@/lib/extras'

test('the provider trailer is linked only on a known site over https', () => {
  assert.equal(trailerLink('https://www.youtube.com/watch?v=abc'), 'https://www.youtube.com/watch?v=abc')
  assert.equal(trailerLink('https://vimeo.com/123'), 'https://vimeo.com/123')
  assert.equal(trailerLink('http://www.youtube.com/watch?v=abc'), null)
  assert.equal(trailerLink('javascript:alert(1)'), null)
  assert.equal(trailerLink('https://example.com/trailer'), null)
  assert.equal(trailerSite('https://www.youtube.com/watch?v=abc'), 'YouTube')
})

test('an answer with an unknown kind or a broken entry still draws a rail', () => {
  const parsed = parseTitleExtras({
    trailer_url: null,
    extras: [
      { id: 'a', extra_type: 'trailer', title: '', duration_seconds: 120, still_url: '/api/extras/a/still?v=1' },
      { id: 'b', extra_type: 'hologram', title: 'Future', still_url: 'https://example.com/still.jpg' },
      { extra_type: 'featurette' },
    ],
  })
  assert.deepEqual(parsed.extras, [
    { id: 'a', extraType: 'trailer', title: '', durationSeconds: 120, stillUrl: '/api/extras/a/still?v=1' },
    { id: 'b', extraType: 'other', title: 'Future', durationSeconds: undefined, stillUrl: undefined },
  ])
  assert.equal(parsed.trailerUrl, null)
  assert.deepEqual(parseTitleExtras(undefined), NO_EXTRAS)
})

test('in Kids mode the trailer stays in the app, and a link that cannot be embedded is dropped', () => {
  const watch = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
  const channel = 'https://www.youtube.com/channel/abc'
  assert.deepEqual(parseTitleExtras({ trailer_url: watch, trailer_in_app_only: true }), { trailerUrl: watch, trailerInAppOnly: true, extras: [] })
  assert.equal(parseTitleExtras({ trailer_url: channel, trailer_in_app_only: true }).trailerUrl, null)
  assert.equal(parseTitleExtras({ trailer_url: channel }).trailerUrl, channel, 'outside Kids mode the link still opens the site')
  assert.equal(parseTitleExtras({ trailer_url: watch, trailer_in_app_only: 'yes' }).trailerInAppOnly, false)
})

test('a trailer is embedded from the player address of its site, and a link without a readable video id is not embedded', () => {
  const cases: [string, string, string | null][] = [
    ['a YouTube watch link', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&playsinline=1&rel=0'],
    ['a Vimeo link', 'https://vimeo.com/76979871', 'https://player.vimeo.com/video/76979871?autoplay=1'],
    ['a YouTube link without a video', 'https://www.youtube.com/channel/abc', null],
    ['a video id that would leave the path', 'https://www.youtube.com/watch?v=../../x', null],
    ['a Vimeo page that is no video', 'https://vimeo.com/channels/staffpicks', null],
    ['another site', 'https://example.com/watch?v=dQw4w9WgXcQ', null],
    ['no address at all', 'trailer', null],
  ]
  for (const [name, link, embed] of cases) assert.equal(trailerEmbed(link), embed, name)
})

