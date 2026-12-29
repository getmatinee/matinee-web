// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Progress queue rules and serialized persistence shared with the TV client

export interface QueuedProgress {
  media_file_id: string
  current_time_seconds: number
  watched: boolean
  paused?: boolean
  attempt_id?: string
  client_timestamp: string
}

// Rejections carry the HTTP status as their status field whenever the server answered, and none for a network failure
export interface QueueTransport {
  batch: (entries: QueuedProgress[]) => Promise<boolean>
  one: (entry: QueuedProgress) => Promise<void>
}

// Only a JSON answer from Matinee counts, since a proxy in front of a stopped server answers 404 too
export function permanentRejection(err: unknown): boolean {
  const { status, refused } = (err ?? {}) as { status?: number; refused?: boolean }
  return refused === true && status != null && status >= 400 && status < 500 && ![401, 408, 429].includes(status)
}

export const QUEUE_MAX_ENTRIES = 500
const QUEUE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000

// Drops reports older than thirty days and past that keeps only the newest entries up to the cap
export function pruneQueue(doc: Record<string, QueuedProgress>, now: number): void {
  for (const [id, entry] of Object.entries(doc)) {
    const stamp = Date.parse(entry?.client_timestamp)
    if (!Number.isFinite(stamp) || now - stamp > QUEUE_MAX_AGE_MS || stamp > now + 60_000 ||
      entry.media_file_id !== id || !Number.isFinite(entry.current_time_seconds) || entry.current_time_seconds < 0 ||
      typeof entry.watched !== 'boolean') delete doc[id]
  }
  const ids = Object.keys(doc)
  if (ids.length <= QUEUE_MAX_ENTRIES) return
  ids.sort((a, b) => doc[a]!.client_timestamp.localeCompare(doc[b]!.client_timestamp))
  for (const id of ids.slice(0, ids.length - QUEUE_MAX_ENTRIES)) delete doc[id]
}

export async function flushQueued(doc: Record<string, QueuedProgress>, transport: QueueTransport, persist: () => Promise<void> = async () => {}): Promise<boolean> {
  const entries = Object.values(doc)
  if (entries.length === 0) return true
  const accepted = (entry: QueuedProgress) => {
    if (doc[entry.media_file_id] === entry) delete doc[entry.media_file_id]
  }
  for (let offset = 0; offset < entries.length; offset += 200) {
    const batch = entries.slice(offset, offset + 200)
    let batched: boolean
    try {
      batched = await transport.batch(batch)
    } catch {
      return false
    }
    if (batched) {
      for (const entry of batch) accepted(entry)
      await persist()
      continue
    }
    const ordered = [...batch].sort((a, b) => a.client_timestamp.localeCompare(b.client_timestamp))
    for (const entry of ordered) {
      try {
        await transport.one(entry)
      } catch (err) {
        if (!permanentRejection(err)) return false
      }
      accepted(entry)
      await persist()
    }
  }
  return true
}

export interface ProgressDocument {
  version: 1
  scopes: Record<string, Record<string, QueuedProgress>>
}

export function progressScope(baseUrl: string, userId: string): string | null {
  if (!baseUrl || !userId) return null
  try {
    const url = new URL(baseUrl)
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null
    return JSON.stringify([url.origin + url.pathname.replace(/\/+$/, '').replace(/\/api$/, '').replace(/\/+$/, ''), userId])
  } catch { return null }
}

// Caller timeout must not release an underlying write that is still running
export function createSerialWriter<T>(write: (value: T) => Promise<void>): (value: T) => Promise<void> {
  let pending: Promise<void> = Promise.resolve()
  return (value) => {
    const next = pending.catch(() => {}).then(() => write(value))
    pending = next.catch(() => {})
    return next
  }
}

export function createProgressQueue(storage: {
  read: () => Promise<unknown>
  write: (document: ProgressDocument) => Promise<void>
}) {
  let document: ProgressDocument | null = null
  let loading: Promise<ProgressDocument> | null = null
  const write = createSerialWriter(storage.write)
  const flushing = new Map<string, Promise<boolean>>()

  async function load(): Promise<ProgressDocument> {
    if (document) return document
    if (!loading) {
      loading = storage.read().then((value) => {
        const stored = value as Partial<ProgressDocument> | null
        const scopes = stored?.version === 1 && stored.scopes && typeof stored.scopes === 'object' ? stored.scopes : {}
        document = { version: 1, scopes: {} }
        for (const [scope, entries] of Object.entries(scopes)) {
          if (!entries || typeof entries !== 'object' || Array.isArray(entries)) continue
          pruneQueue(entries, Date.now())
          if (Object.keys(entries).length) document.scopes[scope] = entries
        }
        return document
      }).catch((error) => { loading = null; throw error })
    }
    return loading
  }

  function persist(doc: ProgressDocument): Promise<void> {
    const snapshot = JSON.parse(JSON.stringify(doc)) as ProgressDocument
    return write(snapshot)
  }

  return {
    async enqueue(scope: string, entry: Omit<QueuedProgress, 'client_timestamp'>): Promise<void> {
      const doc = await load()
      const entries = doc.scopes[scope] ??= {}
      const previous = Date.parse(entries[entry.media_file_id]?.client_timestamp ?? '')
      const now = Date.now()
      const timestamp = Number.isFinite(previous) ? Math.max(now, previous + 1) : now
      entries[entry.media_file_id] = { ...entry, client_timestamp: new Date(timestamp).toISOString() }
      for (const [owner, rows] of Object.entries(doc.scopes)) {
        pruneQueue(rows, now)
        if (!Object.keys(rows).length) delete doc.scopes[owner]
      }
      await persist(doc)
    },
    async get(scope: string, id: string): Promise<QueuedProgress | undefined> {
      const doc = await load()
      const rows = doc.scopes[scope]
      if (!rows) return undefined
      pruneQueue(rows, Date.now())
      return rows[id]
    },
    flush(scope: string, transport: QueueTransport): Promise<boolean> {
      const existing = flushing.get(scope)
      if (existing) return existing
      const pending = (async () => {
        const doc = await load()
        const rows = doc.scopes[scope]
        if (!rows) return true
        pruneQueue(rows, Date.now())
        await persist(doc)
        return flushQueued(rows, transport, () => persist(doc))
      })().catch(() => false).finally(() => { flushing.delete(scope) })
      flushing.set(scope, pending)
      return pending
    },
  }
}
