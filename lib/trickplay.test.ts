// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Preview geometry, authenticated sheet reuse and the last sheet's padding boundary

import assert from 'node:assert/strict'
import test from 'node:test'
import { trickplayPreview, type TrickplayManifest } from '@/lib/trickplay'

// Sixty cells of ten seconds on 5x5 sheets, so two full sheets and a third holding ten
const manifest: TrickplayManifest = {
  ready: true, interval: 10, count: 60, width: 320, height: 180, columns: 5, rows: 5,
  url_template: '/api/trickplay/file/{index}.jpg?v=source-1',
}
const preview = (time: number, data: Partial<TrickplayManifest> = {}, token: string | null = 'stream+token&value') =>
  trickplayPreview({ ...manifest, ...data } as TrickplayManifest, 'file', time, token, 'https://server.example')
const sheetOf = (src: string | undefined) => (src ? Number(new URL(src).pathname.split('/').pop()!.replace('.jpg', '')) : undefined)
const cellOf = (time: number) => { const p = preview(time)!; return [sheetOf(p.src), p.column, p.row] }

test('moving between cells retains the sheet URL and keeps row boundaries exact', () => {
  assert.equal(preview(0)!.src, preview(49.99)!.src)
  assert.equal(preview(0)!.src, preview(50)!.src)
  assert.deepEqual(cellOf(49.99), [1, 4, 0])
  assert.deepEqual(cellOf(50), [1, 0, 1])
  assert.deepEqual(cellOf(250), [2, 0, 0])
})

test('negative positions and the end of playback clamp to real thumbnails rather than padded cells', () => {
  assert.deepEqual(cellOf(-4), [1, 0, 0])
  assert.deepEqual(cellOf(9999), [3, 4, 1])
})

test('prefetch is limited to one neighboring sheet near a boundary', () => {
  for (const time of [0, 50, 100, 190, 300, 440]) assert.equal(preview(time)!.prefetchSrc, undefined, String(time))
  assert.equal(sheetOf(preview(200)!.prefetchSrc), 2)
  assert.equal(sheetOf(preview(250)!.prefetchSrc), 1)
  assert.equal(sheetOf(preview(490)!.prefetchSrc), 3)
  assert.equal(sheetOf(preview(500)!.prefetchSrc), 2)
})

test('sheet requests preserve the manifest version and encode the playback token', () => {
  const url = new URL(preview(250)!.src)
  assert.equal(url.pathname, '/api/trickplay/file/2.jpg')
  assert.equal(url.searchParams.get('v'), 'source-1')
  assert.equal(url.searchParams.get('token'), 'stream+token&value')
  assert.equal(preview(0, {}, null), null)
  assert.equal(preview(0, { url_template: 'https://other.example/{index}.jpg' }), null)
  assert.equal(preview(0, { url_template: '/api/trickplay/other/{index}.jpg' }), null)
})

test('a manifest missing part of its geometry, or asking for a sheet no screen can draw, shows nothing', () => {
  for (const data of [
    { interval: 0 }, { interval: Infinity }, { count: 1.5 }, { count: 0 },
    { columns: 0 }, { rows: -1 }, { width: NaN }, { height: 0 }, { columns: 13 }, { rows: 23 },
    { columns: undefined }, { rows: undefined }, { width: undefined }, { height: undefined }, { url_template: undefined },
  ]) assert.equal(preview(0, data as Partial<TrickplayManifest>), null, JSON.stringify(data))
  assert.equal(preview(NaN), null)
  assert.equal(preview(Infinity), null)
})
