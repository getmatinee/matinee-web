// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// React side of the autosave core, rolling back failed fields, toasting once per burst and flushing a pending save on unmount

'use client'

import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { createAutosave } from '@/lib/autosave'
import { getApiErrorMessage } from '@/lib/apiError'
import { useToast } from '@/lib/useToast'

const SAVED_TOAST_MS = 2000

export interface AutosaveOptions<T extends object> {
  save: (patch: Partial<T>) => Promise<Partial<T> | void>
  onSaved?: (patch: Partial<T>) => void | Promise<void>
}

export function useAutosave<T extends object>(options: AutosaveOptions<T>) {
  const toast = useToast()
  const [draft, setDraft] = useState<T | null>(null)
  const latest = useRef({ options, toast })
  useEffect(() => {
    latest.current = { options, toast }
  })
  const [core] = useState(() =>
    createAutosave<T>({
      save: async (patch) => {
        const answer = await latest.current.options.save(patch)
        try {
          await latest.current.options.onSaved?.(patch)
        } catch {}
        return answer
      },
      onAccept: (answer) => setDraft((current) => current && { ...current, ...answer }),
      onRollback: (values) => setDraft((current) => current && { ...current, ...values }),
      onError: (error) => {
        const message = getApiErrorMessage(error, 'common.saveFailed')
        if (message === 'common.saveFailed') latest.current.toast.error(message)
        else latest.current.toast.errorMessage(message)
      },
      onSettled: () => latest.current.toast.success('common.saved', undefined, SAVED_TOAST_MS),
    }),
  )
  useEffect(() => () => void core.flush(), [core])

  const reset = useCallback(
    (saved: T) => {
      core.reset(saved)
      setDraft(saved)
    },
    [core],
  )
  const edit = useCallback((patch: Partial<T>) => setDraft((current) => current && { ...current, ...patch }), [])
  const commit = useCallback(
    (patch: Partial<T>, debounceMs?: number) => {
      setDraft((current) => current && { ...current, ...patch })
      core.commit(patch, debounceMs)
    },
    [core],
  )
  const accept = useCallback((answer: Partial<T>) => core.accept(answer), [core])
  const flush = useCallback(() => core.flush(), [core])

  return { draft, reset, edit, commit, accept, flush }
}

export function blurOnEnter(event: KeyboardEvent<HTMLInputElement>) {
  if (event.key === 'Enter') event.currentTarget.blur()
}
