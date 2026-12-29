// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Keeps a scrolling pane pinned to its end while the reader stays there and lets go once they scroll up
'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

const BOTTOM_SLACK_PX = 24

export function useStickToBottom<T extends HTMLElement>(content: unknown) {
  const ref = useRef<T>(null)
  const [stuck, setStuck] = useState(true)

  useEffect(() => {
    const el = ref.current
    if (stuck && el) el.scrollTop = el.scrollHeight
  }, [content, stuck])

  const onScroll = useCallback(() => {
    const el = ref.current
    if (el) setStuck(el.scrollHeight - el.scrollTop - el.clientHeight < BOTTOM_SLACK_PX)
  }, [])

  return { ref, onScroll, stuck, setStuck }
}
