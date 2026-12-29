// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// API level the connected server reported at boot, shared by the shell's compatibility banners and the WebSocket client

import axios from 'axios'
import { apiUrl, SUPPORTED_API_LEVEL } from '@/lib/api'

let serverLevel: number | null = null
let probeInFlight: Promise<number | null> | null = null

export function setServerApiLevel(level: unknown): void {
  serverLevel = typeof level === 'number' ? level : null
}

// Server without a numeric level predates the handshake and counts as current, as the connect flow treats it
export function isServerOutdated(level: number | null): boolean {
  return level != null && level < SUPPORTED_API_LEVEL
}

// The server raises its level only on a breaking change, so a higher one means requests of this app may fail
export function isAppOutdated(level: number | null): boolean {
  return level != null && level > SUPPORTED_API_LEVEL
}

// One immediate retry, since a failed probe hides the outdated notice for the whole session
async function runProbe(): Promise<number | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { data } = await axios.get(apiUrl('/version'), { timeout: 10000 })
      setServerApiLevel(data?.api_version)
      return serverLevel
    } catch {
      serverLevel = null
    }
  }
  return serverLevel
}

// Shell and sockets all wait on the one probe already running
export function probeServerApiLevel(): Promise<number | null> {
  if (!probeInFlight) {
    probeInFlight = runProbe().finally(() => {
      probeInFlight = null
    })
  }
  return probeInFlight
}
