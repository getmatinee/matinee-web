// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// One seek per scrub of a range input, sent on release, since seeking per pointer move makes the player re-buffer at pointer rate

'use client'

import { useRef, useState, type InputHTMLAttributes } from 'react'

type ScrubHandlers = Pick<
  InputHTMLAttributes<HTMLInputElement>,
  'onPointerDown' | 'onChange' | 'onPointerUp' | 'onPointerCancel' | 'onTouchEnd' | 'onLostPointerCapture' | 'onBlur' | 'onKeyUp'
>

const valueOf = (event: { currentTarget: HTMLInputElement }) => Number(event.currentTarget.value)

export function useScrubCommit({ onScrub, onCommit }: { onScrub?: (value: number) => void; onCommit: (value: number) => void }) {
  const [scrubValue, setScrubValue] = useState<number | null>(null)
  const scrubbingRef = useRef(false)

  const scrub = (value: number) => {
    scrubbingRef.current = true
    setScrubValue(value)
    onScrub?.(value)
  }
  const release = (event: { currentTarget: HTMLInputElement }) => {
    if (!scrubbingRef.current) return
    scrubbingRef.current = false
    setScrubValue(null)
    onCommit(valueOf(event))
  }

  const handlers: ScrubHandlers = {
    onPointerDown: (event) => scrub(valueOf(event)),
    onChange: (event) => scrub(valueOf(event)),
    onPointerUp: release,
    onPointerCancel: release,
    // WKWebView does not reliably fire pointerup on a range input after a touch drag, so the scrub commits here on iPhone
    onTouchEnd: release,
    onLostPointerCapture: release,
    onBlur: release,
    onKeyUp: (event) => {
      if (event.key === 'Enter' || event.key === ' ' || event.key.startsWith('Arrow')) release(event)
    },
  }

  return { scrubValue, handlers }
}
