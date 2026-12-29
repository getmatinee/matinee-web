// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Retries foreground progress without requiring another network event

export function startProgressSync(flush: () => Promise<boolean>, getScope: () => string | null): () => void {
  const scope = getScope()
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let delay = 20_000
  const active = () => !stopped && scope !== null && scope === getScope()
  const run = async () => {
    if (!active()) return
    let succeeded = false
    try { succeeded = await flush() } catch {}
    if (!active()) return
    const next = succeeded ? 20_000 : delay
    delay = succeeded ? 20_000 : Math.min(delay * 2, 300_000)
    timer = setTimeout(() => { void run() }, next)
  }
  void run()
  return () => {
    stopped = true
    clearTimeout(timer)
  }
}
