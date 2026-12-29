// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Kids mode as this device last saw it for each account, kept so downloads stay filtered after an offline cold start

import { isAudioType } from '@/lib/mediaTypes'

export interface KidsPolicy {
  profileEnabled: boolean
  active: boolean
  maxAge: number | null
  libraryIds: string[]
}

export interface KidsCheckedMedia {
  mediaType: string
  libraryId?: string | null
  certificationAge?: number | null
}

const STORAGE_KEY = 'kids_policy'
const listeners = new Set<() => void>()
let cachedRaw: string | null | undefined
let cachedPolicies: Record<string, unknown> = {}

function readRaw(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

function readAll(): Record<string, unknown> {
  const raw = readRaw()
  if (raw === cachedRaw) return cachedPolicies
  cachedRaw = raw
  try {
    const parsed = raw ? JSON.parse(raw) : {}
    cachedPolicies = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    cachedPolicies = {}
  }
  return cachedPolicies
}

function normalize(value: unknown): KidsPolicy {
  const policy = (value && typeof value === 'object' ? value : {}) as Partial<KidsPolicy>
  return {
    profileEnabled: policy.profileEnabled === true,
    active: policy.active === true,
    maxAge: typeof policy.maxAge === 'number' && Number.isFinite(policy.maxAge) ? policy.maxAge : null,
    libraryIds: Array.isArray(policy.libraryIds) ? policy.libraryIds.filter((id): id is string => typeof id === 'string') : [],
  }
}

// Changes whenever any stored policy changes, so a memoized snapshot can key on it
export function kidsPolicyVersion(): string | null {
  return readRaw()
}

export function getKidsPolicy(scope: string | null): KidsPolicy | null {
  if (!scope) return null
  const stored = readAll()[scope]
  return stored === undefined ? null : normalize(stored)
}

export function rememberKidsPolicy(scope: string, patch: Partial<KidsPolicy>): void {
  const all = readAll()
  const next = normalize({ ...normalize(all[scope]), ...patch })
  if (JSON.stringify(next) === JSON.stringify(all[scope] === undefined ? undefined : normalize(all[scope]))) return
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...all, [scope]: next }))
  } catch {
    return
  }
  listeners.forEach((listener) => listener())
}

export function subscribeKidsPolicy(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function kidsSettingsFrom(maxAge: unknown, libraryIds: unknown): Pick<KidsPolicy, 'maxAge' | 'libraryIds'> | null {
  if (typeof maxAge !== 'number' || !Number.isFinite(maxAge) || !Array.isArray(libraryIds)) return null
  return { maxAge, libraryIds: libraryIds.filter((id): id is string => typeof id === 'string') }
}

// Mirrors kidsPredicate on the server. A kids library is required, then a known certification within the age or an audio type
export function kidsAllowsMedia(policy: KidsPolicy | null, media: KidsCheckedMedia): boolean {
  if (!policy?.active) return true
  if (!media.libraryId || !policy.libraryIds.includes(media.libraryId)) return false
  if (isAudioType(media.mediaType)) return true
  return typeof media.certificationAge === 'number' && policy.maxAge != null && media.certificationAge <= policy.maxAge
}
