// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Picture-in-picture of the Android app. The system shrinks the whole page, so its controls have to hide

import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { isNativeApp } from '@/lib/runtimeConfig'

interface PictureInPicturePlugin {
  isSupported(): Promise<{ supported: boolean }>
  enter(options: { width: number; height: number }): Promise<void>
  setAutoEnter(options: { enabled: boolean; width: number; height: number }): Promise<void>
  addListener(event: 'change', listener: (state: { active: boolean }) => void): Promise<PluginListenerHandle>
}

const PictureInPicture = registerPlugin<PictureInPicturePlugin>('PictureInPicture')

const onAndroid = () => isNativeApp() && Capacitor.getPlatform() === 'android'

export async function androidPictureInPictureSupported(): Promise<boolean> {
  if (!onAndroid()) return false
  try {
    return (await PictureInPicture.isSupported()).supported
  } catch {
    return false
  }
}

// Width and height are the video's own, so the window takes its shape. Zero means not known yet
export async function enterAndroidPictureInPicture(width: number, height: number): Promise<void> {
  if (!onAndroid()) return
  try {
    await PictureInPicture.enter({ width, height })
  } catch {}
}

// While enabled, leaving the app with Home or a gesture moves the playing video into the small window
export async function setAndroidPictureInPictureAutoEnter(enabled: boolean, width: number, height: number): Promise<void> {
  if (!onAndroid()) return
  try {
    await PictureInPicture.setAutoEnter({ enabled, width, height })
  } catch {}
}

export function onAndroidPictureInPicture(listener: (active: boolean) => void): () => void {
  if (!onAndroid()) return () => {}
  let handle: PluginListenerHandle | null = null
  let removed = false
  void PictureInPicture.addListener('change', (state) => listener(Boolean(state.active)))
    .then((added) => {
      if (removed) void added.remove()
      else handle = added
    })
    .catch(() => {})
  return () => {
    removed = true
    void handle?.remove()
  }
}
