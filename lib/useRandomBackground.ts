// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Picks a random background image for the login and ambiance screens

'use client'

import { useState } from 'react'
import manifest from './backgrounds.generated.json'

export type BackgroundFolder = 'login' | 'ambiance'

// Build-time manifest is imported rather than fetched, so the URL is known on first render and the download starts without a round trip
export function useRandomBackground(folder: BackgroundFolder): string | null {
  const [backgroundUrl] = useState<string | null>(() => {
    const images: string[] = manifest[folder] || []
    if (images.length === 0) return null
    return images[Math.floor(Math.random() * images.length)]
  })

  return backgroundUrl
}
