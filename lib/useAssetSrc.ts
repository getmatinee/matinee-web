// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Asset URL pinned to the token it was built with, since img tags cannot send a header and re-resolving would refetch every image on screen

'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getAssetToken, onAssetTokenChange, resolveAssetUrl } from '@/lib/api'

export function useAssetSrc(
  path?: string | null,
  version?: string | number | null,
  width?: number,
): { src: string | undefined; onError: () => void } {
  const [token, setToken] = useState<string | null>(() => getAssetToken())
  const [failed, setFailed] = useState(false)
  const identity = `${path ?? ''}|${version ?? ''}|${width ?? ''}`
  const identityRef = useRef(identity)

  // New images and version bumps resolve with the current token, only same-image re-renders keep the pinned one
  let effectiveToken = token
  if (identityRef.current !== identity) {
    identityRef.current = identity
    effectiveToken = getAssetToken()
    if (effectiveToken !== token) setToken(effectiveToken)
    if (failed) setFailed(false)
  }
  const tokenRef = useRef(effectiveToken)
  tokenRef.current = effectiveToken

  const src = useMemo(
    () => (path ? resolveAssetUrl(path, effectiveToken, version, width) : undefined),
    [path, effectiveToken, version, width],
  )

  // Only images still waiting for their first token take a new one, a drawn image keeps the URL it loaded with
  useEffect(
    () =>
      onAssetTokenChange(() => {
        if (!tokenRef.current) setToken(getAssetToken())
      }),
    [],
  )

  const onError = useCallback(() => {
    const action = assetErrorAction(tokenRef.current, getAssetToken())
    if (action === 'fail') setFailed(true)
    else setToken(action === 'wait' ? null : action)
  }, [])

  return { src: failed ? undefined : src, onError }
}

// Changed token is worth one retry since the pinned one likely expired. No token yet means one is being renewed, and unchanged means the artwork is gone
export function assetErrorAction(pinned: string | null, current: string | null): string | 'wait' | 'fail' {
  if (current) return current !== pinned ? current : 'fail'
  return pinned ? 'wait' : 'fail'
}
