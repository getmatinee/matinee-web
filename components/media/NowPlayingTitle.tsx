// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Title line of a live now-playing row in the activity dashboard

'use client'

import { NowPlayingEntry } from '@/lib/insightsFeed'
import { playedDetail } from '@/lib/playedDetail'
import DeviceIdentityLine from '@/components/media/DeviceIdentityLine'

export default function NowPlayingTitle({
  entry,
  name,
  className,
}: {
  entry: NowPlayingEntry
  name: string
  className?: string
}) {
  return (
    <>
      <p className={`truncate ${className ?? ''}`}>
        <span className="font-semibold">{name}</span>
        <span className="text-ink-40">: </span>
        <span className="text-ink-80">
          {[entry.title, playedDetail(entry)].filter(Boolean).join(', ')}
        </span>
      </p>
      <DeviceIdentityLine
        label={entry.device}
        detail={entry.device_detail}
        formFactor={entry.device_form}
        className={`text-ink-40 ${className ?? ''}`}
      />
    </>
  )
}
