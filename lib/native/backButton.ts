// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// App-lifetime Android back-button registration outside React, since an effect plus a dynamic import silently never completes on real devices

import { App } from '@capacitor/app'
import { consumeBack } from '@/lib/native/backHandler'
import { logNative } from '@/lib/native/debugLog'

export interface BackEvent {
  canGoBack: boolean
}

let handler: ((ev: BackEvent) => void) | null = null
let registered = false
let registering = false

export function setBackButtonHandler(h: ((ev: BackEvent) => void) | null): void {
  handler = h
}

export function isBackButtonRegistered(): boolean {
  return registered
}

// Open overlays consume the press, otherwise plain history back, and the app is never exited from here
function defaultBack(ev: BackEvent): void {
  if (consumeBack()) return
  if (ev.canGoBack) window.history.back()
}

// Idempotent, safe on every provider mount and a no-op on the web
export function initBackButton(): void {
  if (registered || registering) return
  if (typeof window === 'undefined' || !window.Capacitor?.isNativePlatform?.()) return
  registering = true
  App.addListener('backButton', (ev) => {
    try {
      ;(handler ?? defaultBack)(ev)
    } catch (err) {
      logNative(`backButton handler threw: ${err}`)
    }
  })
    .then(() => {
      registered = true
      logNative('backButton listener registered (boot)')
    })
    .catch((err) => {
      registering = false
      logNative(`backButton addListener FAILED: ${err}`)
    })
}

export function exitApp(): void {
  void App.exitApp()
}

// For UI back buttons, since iOS has no hardware back
export function dispatchBack(): void {
  const ev: BackEvent = { canGoBack: typeof window !== 'undefined' && window.history.length > 1 }
  try {
    ;(handler ?? defaultBack)(ev)
  } catch (err) {
    logNative(`dispatchBack handler threw: ${err}`)
  }
}
