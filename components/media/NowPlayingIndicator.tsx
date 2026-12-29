// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Equalizer marking the playing track, flat while paused and colored through currentColor

'use client'

import { useTranslation } from '@/lib/i18n'

const BARS = [
  { delay: 0, still: 0.55 },
  { delay: 0.25, still: 1 },
  { delay: 0.5, still: 0.75 },
]

// The top bar needs the still form, since a moving element makes the browser blur the bar again on every frame
export default function NowPlayingIndicator({ playing = true, still = false, className = '' }: { playing?: boolean; still?: boolean; className?: string }) {
  const { t } = useTranslation()
  return (
    <span className={`inline-flex items-end gap-[2px] h-3.5 w-4 ${className}`} aria-label={t('player.nowPlaying')}>
      {BARS.map((bar) => (
        <span
          key={bar.delay}
          className="w-[3px] bg-current rounded-sm"
          style={{
            height: '100%',
            transformOrigin: 'bottom',
            animation: playing && !still ? `nowPlayingBar 0.9s ease-in-out ${bar.delay}s infinite` : undefined,
            transform: playing && !still ? undefined : `scaleY(${playing ? bar.still : 0.4})`,
          }}
        />
      ))}
    </span>
  )
}
