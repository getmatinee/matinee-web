// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Volume ramp for track edges, where a newer ramp settles the running one instead of leaving its caller waiting

export interface VolumeTarget {
  volume: number
}

const STEP_MS = 15

export class VolumeFader {
  private timer: ReturnType<typeof setInterval> | null = null
  private settle: (() => void) | null = null

  get active(): boolean {
    return this.timer !== null
  }

  ramp(target: VolumeTarget, to: number, ms: number): Promise<void> {
    this.cancel()
    return new Promise<void>((resolve) => {
      const from = target.volume
      const start = Date.now()
      const id = setInterval(() => {
        const t = ms <= 0 ? 1 : Math.min(1, (Date.now() - start) / ms)
        target.volume = Math.min(1, Math.max(0, from + (to - from) * t))
        if (t < 1) return
        clearInterval(id)
        if (this.timer === id) {
          this.timer = null
          this.settle = null
        }
        resolve()
      }, STEP_MS)
      this.timer = id
      this.settle = resolve
    })
  }

  cancel(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    const settle = this.settle
    this.settle = null
    settle?.()
  }
}
