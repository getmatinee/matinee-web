// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for waiting and retry limits of the player and its keyboard shortcuts

import assert from 'node:assert/strict'
import test from 'node:test'

import {
  controlKeepsKey,
  damagedAtSeconds,
  endsInDamage,
  failureReason,
  isBrowserShortcut,
  isSlowWait,
  loaderError,
  mediaErrorStep,
  networkErrorStep,
  newPlaybackWait,
  positionBeforeDamage,
  retriesLeft,
  sessionFailure,
  stoppedByAdminError,
  streamLimitFromLoaderResponse,
  waitStep,
} from '@/lib/playerRecovery'

const START = 1_000_000

for (const { name, played = false, attached = true, attemptAfter = 0, after, reloadable, want } of [
  { name: 'a first picture gets longer than the server may take for a segment', after: 44_999, want: 'wait' },
  { name: 'a first picture that never comes reopens the stream', after: 45_000, want: 'reopen' },
  { name: 'a picture that played and stalls is reloaded sooner', played: true, after: 20_000, want: 'reopen' },
  { name: 'a short stall is waited out', played: true, after: 19_999, want: 'wait' },
  { name: 'a stall no reload can clear keeps the long wait', played: true, reloadable: false, after: 44_999, want: 'wait' },
  { name: 'a stall no reload can clear still ends in a new session', played: true, reloadable: false, after: 45_000, want: 'reopen' },
  { name: 'opening a session is not a stall of its stream', attached: false, after: 60_000, want: 'wait' },
  { name: 'every attempt gets its own wait', attemptAfter: 45_000, after: 89_999, want: 'wait' },
  { name: 'the whole wait ends after a minute and a half', attemptAfter: 80_000, after: 90_000, want: 'fail' },
  { name: 'a session that never opens ends the same way', attached: false, after: 90_000, want: 'fail' },
]) {
  test(name, () => {
    const wait = { since: START, attemptAt: START + attemptAfter, attached, played }
    assert.equal(waitStep(wait, START + after, reloadable), want)
  })
}

test('a wait reads as slow after ten seconds, however many attempts it took', () => {
  const wait = { ...newPlaybackWait(START), attemptAt: START + 9_000 }
  assert.equal(isSlowWait(wait, START + 9_999), false)
  assert.equal(isSlowWait(wait, START + 10_000), true)
})

test('a title that never showed a picture is given up after fewer attempts than one that played', () => {
  assert.equal(retriesLeft(newPlaybackWait(START), 5, START), true)
  assert.equal(retriesLeft(newPlaybackWait(START), 6, START), false)
  assert.equal(retriesLeft(newPlaybackWait(START, true), 12, START), true)
  assert.equal(retriesLeft(newPlaybackWait(START, true), 13, START), false)
})

test('no attempt is left once the whole wait is over', () => {
  assert.equal(retriesLeft(newPlaybackWait(START, true), 1, START + 90_000), false)
})

for (const { status, want } of [
  { status: 429, want: 'limit' },
  { status: 403, want: 'refused' },
  { status: 503, want: 'retry' },
  { status: 404, want: 'retry' },
  { status: 0, want: 'retry' },
  { status: undefined, want: 'retry' },
]) {
  test(`a stream request answered with ${status} leads to ${want}`, () => {
    assert.equal(networkErrorStep(status), want)
  })
}

test('an administrative stop is told apart from other session failures', () => {
  const stopped = { response: { status: 403, data: { error: 'Playback was stopped by an administrator', code: 'player.stoppedByAdmin' } } }
  assert.equal(stoppedByAdminError(stopped), true)
  assert.equal(stoppedByAdminError({ response: { status: 403, data: { error: 'Stream access revoked' } } }), false)
  assert.equal(stoppedByAdminError({ response: { status: 429, data: { code: 'player.stoppedByAdmin' } } }), false)
  assert.equal(stoppedByAdminError(new Error('offline')), false)
  assert.equal(stoppedByAdminError(null), false)
})

test('the server names the reason of a failure, and only a busy server and an offline storage are worth another attempt', () => {
  for (const key of ['detailCommon.fileMissing', 'player.fileUnreadable', 'player.transcodeFailed', 'player.storageFull', 'player.fileDamaged']) {
    assert.deepEqual(failureReason(key), { key, final: true })
  }
  for (const key of ['player.serverBusy', 'player.storageOffline']) assert.deepEqual(failureReason(key), { key, final: false })
})

test('a code that is no reason of a failed stream is left to the generic text', () => {
  for (const code of ['auth.sessionExpired', '', undefined, 404]) assert.equal(failureReason(code), null)
})

for (const { name, err, want } of [
  { name: 'a coded refusal keeps its reason', err: { response: { status: 404, data: { code: 'detailCommon.fileMissing' } } }, want: { key: 'detailCommon.fileMissing', final: true } },
  { name: 'a busy server is asked again', err: { response: { status: 503, data: { code: 'player.serverBusy' } } }, want: { key: 'player.serverBusy', final: false } },
  { name: 'a full storage is not asked again', err: { response: { status: 507, data: { code: 'player.storageFull' } } }, want: { key: 'player.storageFull', final: true } },
  { name: 'an offline storage is asked again and keeps its reason', err: { response: { status: 503, data: { code: 'player.storageOffline' } } }, want: { key: 'player.storageOffline', final: false } },
  { name: 'a refusal without a code is final', err: { response: { status: 422, data: { error: 'subtitle_track_unavailable' } } }, want: { key: null, final: true } },
  { name: 'a server that restarts is asked again', err: { response: { status: 502, data: '<html>' } }, want: { key: null, final: false } },
  { name: 'a lost connection is asked again', err: new Error('Network Error'), want: { key: null, final: false } },
]) {
  test(`opening a session: ${name}`, () => {
    assert.deepEqual(sessionFailure(err), want)
  })
}

const stoppedBody = JSON.stringify({ error: 'Playback was stopped by an administrator', code: 'player.stoppedByAdmin' })

test('the code of a refused segment is read from either loader body', async () => {
  const code = async (details: unknown) => (await loaderError(details)).code
  assert.equal(await code({ response: stoppedBody }), 'player.stoppedByAdmin')
  assert.equal(await code({ response: new TextEncoder().encode(stoppedBody).buffer }), 'player.stoppedByAdmin')
  assert.equal(await code(new Response(stoppedBody, { status: 403 })), 'player.stoppedByAdmin')
  assert.equal(await code({ response: JSON.stringify({ error: 'Stream access revoked' }) }), '')
  assert.equal(await code(null), '')
})

test('a damaged segment says at which second the file ends', async () => {
  const body = JSON.stringify({ error: 'The file is damaged', code: 'player.fileDamaged', at_seconds: 1234 })
  assert.deepEqual(await loaderError({ response: body }), { code: 'player.fileDamaged', damagedAt: 1234 })
  assert.deepEqual(await loaderError({ response: stoppedBody }), { code: 'player.stoppedByAdmin', damagedAt: null })
})

test('only a position in the file counts as the place of the damage', () => {
  assert.equal(damagedAtSeconds(0), 0)
  for (const value of [undefined, null, '1234', -1, Number.NaN, Number.POSITIVE_INFINITY]) assert.equal(damagedAtSeconds(value), null)
})

for (const { name, damagedAt, position, want } of [
  { name: 'a start ten seconds before the damage ends in it', damagedAt: 100, position: 90, want: true },
  { name: 'a start well before the damage plays', damagedAt: 100, position: 89.9, want: false },
  { name: 'a start past the damage ends in it', damagedAt: 100, position: 400, want: true },
  { name: 'a file without known damage plays from anywhere', damagedAt: null, position: 400, want: false },
]) {
  test(name, () => assert.equal(endsInDamage(damagedAt, position), want))
}

test('another try after the damage starts where the file still plays', () => {
  assert.equal(positionBeforeDamage(1234), 1174)
  assert.equal(endsInDamage(1234, positionBeforeDamage(1234)), false)
  assert.equal(positionBeforeDamage(20), 0)
})

const limitBody = JSON.stringify({ error: 'Stream limit reached', code: 'player.streamLimitReached', limit: 3 })

test('the limit is read from a text or binary XMLHttpRequest body and from a fetch Response', async () => {
  assert.equal(await streamLimitFromLoaderResponse({ response: limitBody }), '3')
  assert.equal(await streamLimitFromLoaderResponse({ response: new TextEncoder().encode(limitBody).buffer }), '3')
  assert.equal(await streamLimitFromLoaderResponse(new Response(limitBody, { status: 429 })), '3')
})

test('a missing or unreadable body leaves the limit empty rather than failing', async () => {
  assert.equal(await streamLimitFromLoaderResponse(null), '')
  assert.equal(await streamLimitFromLoaderResponse({ response: '<html>' }), '')
  assert.equal(await streamLimitFromLoaderResponse({ response: JSON.stringify({ error: 'other' }) }), '')
})

test('the first two media errors are plain recoveries', () => {
  assert.equal(mediaErrorStep(1), 'recover')
  assert.equal(mediaErrorStep(2), 'recover')
})

test('the third media error swaps the audio codec once', () => {
  assert.equal(mediaErrorStep(3), 'swap')
})

test('further media errors surface the failure', () => {
  assert.equal(mediaErrorStep(4), 'fail')
  assert.equal(mediaErrorStep(9), 'fail')
})

const control = (props: Record<string, unknown>) => props as unknown as EventTarget

for (const { name, target, key, keyboardFocus = false, want } of [
  { name: 'a text field keeps its letters', target: { tagName: 'INPUT', type: 'text' }, key: 'k', want: true },
  { name: 'a menu keeps its arrows', target: { tagName: 'select' }, key: 'ArrowDown', want: true },
  { name: 'an editable region keeps its letters', target: { tagName: 'DIV', isContentEditable: true }, key: 'f', want: true },
  { name: 'the volume slider keeps its arrows', target: { tagName: 'INPUT', type: 'range', name: 'volume' }, key: 'ArrowLeft', want: true },
  { name: 'the volume slider gives up the space bar', target: { tagName: 'INPUT', type: 'range', name: 'volume' }, key: ' ', want: false },
  { name: 'the seek bar gives up its arrows', target: { tagName: 'INPUT', type: 'range', name: 'seek' }, key: 'ArrowRight', want: false },
  { name: 'a button reached by keyboard keeps the space bar', target: { tagName: 'BUTTON' }, key: ' ', keyboardFocus: true, want: true },
  { name: 'a button that was clicked gives up the space bar', target: { tagName: 'BUTTON' }, key: ' ', want: false },
  { name: 'a button keeps no other key', target: { tagName: 'BUTTON' }, key: 'f', keyboardFocus: true, want: false },
  { name: 'a switch reached by keyboard keeps the space bar', target: { tagName: 'INPUT', type: 'checkbox' }, key: ' ', keyboardFocus: true, want: true },
  { name: 'the picture keeps nothing', target: { tagName: 'VIDEO', isContentEditable: false }, key: ' ', want: false },
]) {
  test(name, () => assert.equal(controlKeepsKey(control(target), key, keyboardFocus), want))
}

test('a missing target keeps nothing', () => assert.equal(controlKeepsKey(null, ' ', true), false))

test('a key pressed with a modifier belongs to the browser', () => {
  const plain = { ctrlKey: false, metaKey: false, altKey: false }
  assert.equal(isBrowserShortcut(plain), false)
  for (const modifier of ['ctrlKey', 'metaKey', 'altKey']) assert.equal(isBrowserShortcut({ ...plain, [modifier]: true }), true)
})
