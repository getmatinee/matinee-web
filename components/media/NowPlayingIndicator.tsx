// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Equalizer marking what plays, flat while paused and colored through currentColor

'use client'

import { useTranslation } from '@/lib/i18n'

const BAR_DELAYS = [0, 0.25, 0.5]

export default function NowPlayingIndicator({ playing = true, className = '' }: { playing?: boolean; className?: string }) {
  const { t } = useTranslation()
  return (
    <span className={`inline-flex items-end gap-[2px] h-3.5 w-4 ${className}`} aria-label={t('player.nowPlaying')}>
      {BAR_DELAYS.map((delay) => (
        <span
          key={delay}
          className={`h-full w-[3px] origin-bottom rounded-sm bg-current ${playing ? 'now-playing-bar' : 'scale-y-[0.4]'}`}
          style={{ animationDelay: `${delay}s` }}
        />
      ))}
    </span>
  )
}
