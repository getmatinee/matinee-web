// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Keeps phones upright outside the player and holds the player in landscape

import { registerPlugin } from '@capacitor/core'
import { isNativeApp } from '@/lib/runtimeConfig'

interface OrientationLockPlugin {
  lockSensorLandscape(): Promise<void>
  lockPortrait(): Promise<void>
}

const OrientationLock = registerPlugin<OrientationLockPlugin>('OrientationLock')

export async function lockPortrait(): Promise<void> {
  if (!isNativeApp()) return
  try {
    await OrientationLock.lockPortrait()
  } catch {}
}

export async function lockLandscape(): Promise<void> {
  if (!isNativeApp()) return
  try {
    await OrientationLock.lockSensorLandscape()
  } catch {}
}
