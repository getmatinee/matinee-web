// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// How the subtitle overlay and the settings preview draw a cue for the viewer's chosen size, colour and background

import type { CSSProperties } from 'react'
import type { SubtitleAppearance } from '@/lib/userPreferences'

// The player fills the viewport, so the text takes a share of the screen and stays readable from a sofa in front of a TV
const BASE_SIZE = 'max(1rem, min(4.5vh, 2.5vw))'
const COMPACT_BASE_SIZE = 'max(0.6rem, min(4.5vh, 2.5vw))'

const SIZE_FACTORS: Record<SubtitleAppearance['subtitle_size'], number> = {
  small: 0.8,
  medium: 1,
  large: 1.25,
  extra_large: 1.5,
}

const SUBTITLE_TEXT_COLORS: Record<SubtitleAppearance['subtitle_color'], string> = {
  white: '#FFFFFF',
  yellow: '#FFE45C',
  cyan: '#7DE6F0',
  green: '#8BE59A',
}

// Without a box the letters carry a dark edge of their own, so every choice stays legible on a bright scene
const OUTLINE_SHADOW = '0 0 2px #000, 0 0 2px #000, 0 0 4px #000, 1px 1px 2px #000, -1px -1px 2px #000'

const BOX_CLASSES: Record<SubtitleAppearance['subtitle_background'], string> = {
  translucent: 'rounded-control bg-scrim-70 px-[0.4em] py-[0.1em]',
  solid: 'rounded-control bg-black px-[0.4em] py-[0.1em]',
  outline: 'px-[0.2em]',
}

// Shared with the settings preview, so its sample looks exactly like a cue in the player
export const SUBTITLE_CUE_TEXT = 'inline-block max-w-full whitespace-pre-line leading-snug'

// base replaces the viewport-relative size, which the settings preview needs because it is a small screen inside the page
export function subtitleCueStyle(appearance: SubtitleAppearance, compact = false, base = compact ? COMPACT_BASE_SIZE : BASE_SIZE): { className: string; style: CSSProperties } {
  return {
    className: BOX_CLASSES[appearance.subtitle_background],
    style: {
      fontSize: `calc(${base} * ${SIZE_FACTORS[appearance.subtitle_size]})`,
      color: SUBTITLE_TEXT_COLORS[appearance.subtitle_color],
      textShadow: appearance.subtitle_background === 'outline' ? OUTLINE_SHADOW : undefined,
    },
  }
}
