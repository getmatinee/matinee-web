// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Ordered native system bar updates, sticky fullscreen and the Android safe area

import { Capacitor, registerPlugin, SystemBars, SystemBarsStyle, type PluginListenerHandle } from '@capacitor/core'
import { isNativeApp } from '@/lib/runtimeConfig'

const SIDES = ['top', 'right', 'bottom', 'left'] as const
type Theme = 'dark' | 'light' | 'classic'
type SafeArea = Record<(typeof SIDES)[number], number>

interface ImmersivePlugin {
  enter(): Promise<void>
  exit(): Promise<void>
  setColors(options: { color: string; darkIcons: boolean }): Promise<void>
  insets(): Promise<SafeArea>
  addListener(event: 'insets', listener: (insets: SafeArea) => void): Promise<PluginListenerHandle>
}

const Immersive = registerPlugin<ImmersivePlugin>('Immersive')
let pending = Promise.resolve()
let barTheme: { theme: Theme; color: string } | null = null
let lightIconHolds = 0

function updateSystemBars(operation: () => Promise<void>): Promise<void> {
  pending = pending.then(operation).catch(() => {})
  return pending
}

export async function hideSystemBars(): Promise<void> {
  if (!isNativeApp()) return
  const android = Capacitor.getPlatform() === 'android'
  await updateSystemBars(() => android ? Immersive.enter() : SystemBars.hide())
}

export async function showSystemBars(): Promise<void> {
  if (!isNativeApp()) return
  const android = Capacitor.getPlatform() === 'android'
  await updateSystemBars(() => android ? Immersive.exit() : SystemBars.show())
}

function sendTheme(): Promise<void> {
  if (!barTheme) return Promise.resolve()
  const darkIcons = barTheme.theme === 'light' && lightIconHolds === 0
  return Capacitor.getPlatform() === 'android'
    ? Immersive.setColors({ color: barTheme.color, darkIcons })
    : SystemBars.setStyle({ style: darkIcons ? SystemBarsStyle.Light : SystemBarsStyle.Dark })
}

export async function applySystemBarTheme(theme: Theme, color: string): Promise<void> {
  if (!isNativeApp()) return
  barTheme = { theme, color }
  await updateSystemBars(sendTheme)
}

// Keeps the status icons light over a dark surface under the bar until the returned release runs
export function holdLightSystemBarIcons(): () => void {
  if (!isNativeApp()) return () => {}
  lightIconHolds += 1
  void updateSystemBars(sendTheme)
  let held = true
  return () => {
    if (!held) return
    held = false
    lightIconHolds -= 1
    void updateSystemBars(sendTheme)
  }
}

function setSafeArea(insets: SafeArea) {
  const style = document.documentElement.style
  for (const side of SIDES) style.setProperty(`--safe-area-${side}`, `${insets[side]}px`)
}

// Android hands the WebView zero insets, so the bars and the cutout reach the page only through these values
export function watchSafeArea(): () => void {
  if (!isNativeApp() || Capacitor.getPlatform() !== 'android') return () => {}
  let pushed = false
  let stopped = false
  const handle = Immersive.addListener('insets', (insets) => {
    pushed = true
    if (!stopped) setSafeArea(insets)
  })
  // An event that overtook the reply is newer than the reply
  Immersive.insets().then((insets) => {
    if (!pushed && !stopped) setSafeArea(insets)
  }).catch(() => {})
  return () => {
    stopped = true
    void handle.then((listener) => listener.remove()).catch(() => {})
  }
}
