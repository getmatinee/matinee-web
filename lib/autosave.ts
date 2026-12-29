// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Framework-free autosave core that drops patches equal to the saved copy and sends one save at a time

export interface AutosaveHandlers<T extends object> {
  save: (patch: Partial<T>) => Promise<Partial<T> | void>
  onAccept?: (answer: Partial<T>) => void
  onRollback: (saved: Partial<T>) => void
  onError: (error: unknown) => void
  onSettled: () => void
}

export interface Autosave<T extends object> {
  reset: (saved: T) => void
  accept: (answer: Partial<T>) => void
  commit: (patch: Partial<T>, debounceMs?: number) => void
  flush: () => Promise<void>
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// Arrays and plain objects compare by content, so a list rebuilt with the same values is no change
export function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => sameValue(item, b[index]))
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const keys = Object.keys(a)
    return keys.length === Object.keys(b).length && keys.every((key) => key in b && sameValue(a[key], b[key]))
  }
  return false
}

function changedKeys<T extends object>(saved: T, patch: Partial<T>): Partial<T> {
  const out: Partial<T> = {}
  for (const key of Object.keys(patch) as (keyof T)[]) {
    if (!sameValue(saved[key], patch[key])) out[key] = patch[key]
  }
  return out
}

export function pick<T extends object>(source: T, keys: (keyof T)[]): Partial<T> {
  const out: Partial<T> = {}
  for (const key of keys) out[key] = source[key]
  return out
}

export function createAutosave<T extends object>(handlers: AutosaveHandlers<T>): Autosave<T> {
  let saved = {} as T
  let pending: Partial<T> = {}
  let timer: ReturnType<typeof setTimeout> | null = null
  let running: Promise<void> | null = null

  const drain = async () => {
    let touched = false
    while (Object.keys(pending).length > 0) {
      const patch = changedKeys(saved, pending)
      pending = {}
      if (Object.keys(patch).length === 0) continue
      try {
        const answer = await handlers.save(patch)
        saved = { ...saved, ...patch, ...answer }
        if (answer) handlers.onAccept?.(answer)
        touched = true
      } catch (error) {
        handlers.onRollback(pick(saved, Object.keys(patch) as (keyof T)[]))
        handlers.onError(error)
      }
    }
    if (touched) handlers.onSettled()
  }

  const start = () => {
    timer = null
    if (running) return
    running = drain().finally(() => {
      running = null
      if (Object.keys(pending).length > 0) start()
    })
  }

  return {
    reset: (next) => {
      saved = next
      pending = {}
    },
    accept: (answer) => {
      saved = { ...saved, ...answer }
      handlers.onAccept?.(answer)
    },
    commit: (patch, debounceMs = 0) => {
      pending = { ...pending, ...patch }
      if (timer) clearTimeout(timer)
      timer = setTimeout(start, debounceMs)
    },
    flush: () => {
      if (timer) {
        clearTimeout(timer)
        start()
      }
      return running ?? Promise.resolve()
    },
  }
}
