// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Picks the audio engine this build plays through

import { Capacitor } from '@capacitor/core'
import { isNativeApp } from '@/lib/runtimeConfig'
import type { AudioEngine } from '@/lib/audio/engine'
import { HtmlAudioEngine } from '@/lib/audio/htmlEngine'
import { NativeAudioEngine } from '@/lib/audio/nativeEngine'

export function createAudioEngine(): AudioEngine {
  const platform = Capacitor.getPlatform()
  if (isNativeApp() && (platform === 'android' || platform === 'ios')) {
    return new NativeAudioEngine()
  }
  return new HtmlAudioEngine()
}
