// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// The account's subtitle size, colour and background with a live preview over a bright and a dark scene
'use client'

import { useEffect, useRef, useState } from 'react'
import { RowGroup } from '@/components/ui/PagedDialog'
import { Select } from '@/components/ui/Input'
import { cn } from '@/lib/cn'
import { useTranslation } from '@/lib/i18n'
import { SUBTITLE_CUE_TEXT, subtitleCueStyle } from '@/lib/subtitleStyle'
import { SUBTITLE_BACKGROUNDS, SUBTITLE_COLORS, SUBTITLE_SIZES, type SubtitleAppearance } from '@/lib/userPreferences'

// Bright on the left and dark on the right, the two scenes a subtitle has to survive
const PREVIEW_SCENE = 'linear-gradient(90deg, #F7F3EA 0%, #E3D3AE 40%, #4A3F35 70%, #131110 100%)'

export default function SubtitleAppearanceSettings({
  appearance,
  onChange,
}: {
  appearance: SubtitleAppearance
  onChange: (patch: Partial<SubtitleAppearance>) => void
}) {
  const { t } = useTranslation()
  const sceneRef = useRef<HTMLDivElement>(null)
  const [sceneWidth, setSceneWidth] = useState(0)

  useEffect(() => {
    const scene = sceneRef.current
    if (!scene) return
    const observer = new ResizeObserver(([entry]) => setSceneWidth(entry.contentRect.width))
    observer.observe(scene)
    return () => observer.disconnect()
  }, [])

  // The player sizes a cue at a fortieth of a 16:9 screen's width, and the preview is such a screen
  const { className, style } = subtitleCueStyle(appearance, false, `${Math.max(10, sceneWidth / 40)}px`)

  const looks = [
    ['subtitle_size', t('account.subtitleSize'), SUBTITLE_SIZES, 'subtitleSize'],
    ['subtitle_color', t('account.subtitleColor'), SUBTITLE_COLORS, 'subtitleColor'],
    ['subtitle_background', t('account.subtitleBackground'), SUBTITLE_BACKGROUNDS, 'subtitleBackground'],
  ] as const
  return (
    <RowGroup title={t('account.subtitleAppearanceHeading')}>
      <div className="grid items-start gap-6 pt-4 sm:grid-cols-2">
        <div className="space-y-3">
          {looks.map(([key, label, values, group]) => (
            <label key={key} className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-3">
              <span className="text-sm font-medium">{label}</span>
              <Select value={appearance[key]} onChange={(e) => onChange({ [key]: e.target.value } as Partial<SubtitleAppearance>)}>
                {values.map((value) => <option key={value} value={value}>{t(`${group}.${value}`)}</option>)}
              </Select>
            </label>
          ))}
        </div>
        <div ref={sceneRef} className="relative aspect-video w-full overflow-hidden rounded-control" style={{ background: PREVIEW_SCENE }} aria-hidden>
          <div className="absolute inset-x-0 bottom-[8%] flex justify-center px-[6%] text-center">
            <span className={cn(SUBTITLE_CUE_TEXT, className)} style={style}>{t('account.subtitlePreviewSample')}</span>
          </div>
        </div>
      </div>
    </RowGroup>
  )
}
