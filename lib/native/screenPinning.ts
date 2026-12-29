// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Android confirms app pinning separately from the player's controls lock

import { Capacitor, registerPlugin } from '@capacitor/core'
import { isNativeApp } from '@/lib/runtimeConfig'

interface ScreenPinningPlugin {
  request(): Promise<unknown>
  release(): Promise<unknown>
}

const ScreenPinning = registerPlugin<ScreenPinningPlugin>('ScreenPinning')

function available(): boolean {
  return isNativeApp() && Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('ScreenPinning')
}

export async function requestScreenPinning(): Promise<void> {
  if (!available()) return
  try {
    await ScreenPinning.request()
  } catch {}
}

export async function releaseScreenPinning(): Promise<void> {
  if (!available()) return
  try {
    await ScreenPinning.release()
  } catch {}
}
