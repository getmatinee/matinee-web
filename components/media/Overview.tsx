// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Overview or biography of a detail page at reading width, with a "Show more" only when the text runs longer

'use client'

import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { useTranslation } from '@/lib/i18n'

const CLAMP = {
  2: 'line-clamp-2',
  5: 'line-clamp-5',
}

export default function Overview({ text, lines = 5 }: { text: string; lines?: keyof typeof CLAMP }) {
  const { t } = useTranslation()
  const ref = useRef<HTMLParagraphElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [clamped, setClamped] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el || expanded) return
    const measure = () => setClamped(el.scrollHeight > el.clientHeight + 1)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [text, expanded])

  return (
    <div className="max-w-prose">
      <p ref={ref} className={`whitespace-pre-line text-base leading-relaxed text-ink-80 md:text-lg ${expanded ? '' : CLAMP[lines]}`}>
        {text}
      </p>
      {(clamped || expanded) && (
        <Button variant="ghost" size="sm" className="-ml-3 mt-1" aria-expanded={expanded} onClick={() => setExpanded((v) => !v)}>
          {expanded ? t('common.showLess') : t('common.showMore')}
        </Button>
      )}
    </div>
  )
}
