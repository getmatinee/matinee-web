// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// What the player does with a stream that fails or never shows a picture, and which keys it leaves to the focused control

export type MediaErrorStep = 'recover' | 'swap' | 'fail'

const MEDIA_ERROR_RECOVER_ATTEMPTS = 2

export function mediaErrorStep(attempt: number): MediaErrorStep {
  if (attempt <= MEDIA_ERROR_RECOVER_ATTEMPTS) return 'recover'
  if (attempt === MEDIA_ERROR_RECOVER_ATTEMPTS + 1) return 'swap'
  return 'fail'
}

// The server answers a waiting segment within 40 s, so a first byte and a first picture get longer than that before the stream counts as stuck
export const FIRST_PICTURE_MS = 45_000
const STALL_MS = 20_000
const GIVE_UP_MS = 90_000
const SLOW_MS = 10_000
const MAX_RETRIES = 12
// Titles that never showed a picture rarely start on a later attempt
const MAX_START_RETRIES = 5

// Attached is false while a session is being opened, which is not a stall of its stream
export interface PlaybackWait {
  since: number
  attemptAt: number
  attached: boolean
  played: boolean
}

export function newPlaybackWait(now: number, played = false): PlaybackWait {
  return { since: now, attemptAt: now, attached: false, played }
}

// Reloadable is false for a conversion only a new session could restart, so a slow segment there keeps the long wait
export function waitStep(wait: PlaybackWait, now: number, reloadable = true): 'wait' | 'reopen' | 'fail' {
  if (now - wait.since >= GIVE_UP_MS) return 'fail'
  const limit = wait.played && reloadable ? STALL_MS : FIRST_PICTURE_MS
  return wait.attached && now - wait.attemptAt >= limit ? 'reopen' : 'wait'
}

export function isSlowWait(wait: PlaybackWait, now: number): boolean {
  return now - wait.since >= SLOW_MS
}

export function retriesLeft(wait: PlaybackWait, attempt: number, now: number): boolean {
  return attempt <= (wait.played ? MAX_RETRIES : MAX_START_RETRIES) && waitStep(wait, now) !== 'fail'
}

export type NetworkErrorStep = 'limit' | 'refused' | 'retry'

// Sent beside a 403 the server repeats for every session and segment until an administrator lets the account play again
export const STOPPED_BY_ADMIN = 'player.stoppedByAdmin'

// 429 is the stream limit and 403 refuses the stream itself, and no reconnect clears either
export function networkErrorStep(status: number | undefined): NetworkErrorStep {
  if (status === 429) return 'limit'
  return status === 403 ? 'refused' : 'retry'
}

export function stoppedByAdminError(err: unknown): boolean {
  const response = (err as { response?: { status?: number; data?: { code?: unknown } } } | null)?.response
  return response?.status === 403 && response.data?.code === STOPPED_BY_ADMIN
}

// The file is cut off or damaged, and no conversion gets past that point
export const FILE_DAMAGED = 'player.fileDamaged'

// Codes of the server that are catalog keys of their own, where a later attempt clears only a busy server and an offline storage
const REASON_CODES = ['detailCommon.fileMissing', 'player.fileUnreadable', 'player.transcodeFailed', 'player.storageFull', FILE_DAMAGED, 'player.serverBusy', 'player.storageOffline']
const PASSING_CODES = ['player.serverBusy', 'player.storageOffline']

export function failureReason(code: unknown): { key: string; final: boolean } | null {
  if (typeof code !== 'string' || !REASON_CODES.includes(code)) return null
  return { key: code, final: !PASSING_CODES.includes(code) }
}

// Opening this close to the damage would run into it before the first picture
const DAMAGE_MARGIN_SECONDS = 10

export function endsInDamage(damagedAt: number | null, position: number): boolean {
  return damagedAt !== null && position >= damagedAt - DAMAGE_MARGIN_SECONDS
}

// Where another try starts after the damage ended playback, far enough ahead of it to play and to seek back from
export function positionBeforeDamage(damagedAt: number): number {
  return Math.max(0, damagedAt - 60)
}

// Seconds into the file at which a damaged source ends, null when the server named none
export function damagedAtSeconds(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
}

// Anything the server refused for good has a status below 500, while a server that restarts gives none or a 5xx
export function sessionFailure(err: unknown): { key: string | null; final: boolean } {
  const response = (err as { response?: { status?: number; data?: { code?: unknown } } } | null)?.response
  const reason = failureReason(response?.data?.code)
  if (reason) return reason
  const status = response?.status ?? 0
  return { key: null, final: status >= 400 && status < 500 }
}

// hls.js hands over the XMLHttpRequest or the fetch Response it used, and either may carry the body
async function loaderResponseBody(details: unknown): Promise<Record<string, unknown> | null> {
  try {
    let body: unknown
    if (typeof Response !== 'undefined' && details instanceof Response) {
      body = await details.clone().json()
    } else {
      const raw = (details as { response?: unknown } | null)?.response
      body = typeof raw === 'string' ? JSON.parse(raw)
        : raw instanceof ArrayBuffer ? JSON.parse(new TextDecoder().decode(raw)) : raw
    }
    return body && typeof body === 'object' ? body as Record<string, unknown> : null
  } catch {
    return null
  }
}

export async function streamLimitFromLoaderResponse(details: unknown): Promise<string> {
  const limit = (await loaderResponseBody(details))?.limit
  return limit == null ? '' : String(limit)
}

// The code is empty when the refused segment's body names no catalog key
export async function loaderError(details: unknown): Promise<{ code: string; damagedAt: number | null }> {
  const body = await loaderResponseBody(details)
  return { code: typeof body?.code === 'string' ? body.code : '', damagedAt: damagedAtSeconds(body?.at_seconds) }
}

const SLIDER_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End']

// Ctrl+F and the like belong to the browser
export function isBrowserShortcut(event: { ctrlKey: boolean; metaKey: boolean; altKey: boolean }): boolean {
  return event.ctrlKey || event.metaKey || event.altKey
}

// The seek bar gives up its arrow keys, since its own step is a tenth of a second
export function controlKeepsKey(target: EventTarget | null, key: string, keyboardFocus: boolean): boolean {
  const el = target as { tagName?: string; type?: string; name?: string; isContentEditable?: boolean } | null
  if (!el || typeof el.tagName !== 'string') return false
  const tag = el.tagName.toUpperCase()
  if (tag === 'INPUT' && el.type === 'range') return el.name !== 'seek' && SLIDER_KEYS.includes(key)
  if (tag === 'BUTTON' || tag === 'A' || (tag === 'INPUT' && el.type === 'checkbox')) return key === ' ' && keyboardFocus
  return tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || Boolean(el.isContentEditable)
}
