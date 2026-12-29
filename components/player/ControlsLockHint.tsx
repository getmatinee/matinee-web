// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Padlock of the locked player, the only control left while a child watches, which unlocks only when held

'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { FiLock } from 'react-icons/fi'
import { Button } from '@/components/ui/Button'
import { createLongPress, type LongPress } from '@/lib/longPress'
import { useTranslation } from '@/lib/i18n'

const UNLOCK_HOLD_MS = 1500
const HOLD_SLOP_PX = 24

// Touch release can synthesize a click after the unlocked player's buttons have replaced the padlock
function consumeReleaseClick(x: number, y: number): void {
  const clear = () => {
    window.removeEventListener('click', consume, true)
    clearTimeout(timer)
  }
  const consume = (event: MouseEvent) => {
    if (Math.abs(event.clientX - x) > 2 || Math.abs(event.clientY - y) > 2) return
    event.preventDefault()
    event.stopImmediatePropagation()
    clear()
  }
  const timer = setTimeout(clear, 750)
  window.addEventListener('click', consume, true)
}

export default function ControlsLockHint({
  visible,
  onHold,
  onUnlock,
}: {
  visible: boolean
  onHold: () => void
  onUnlock: () => void
}) {
  const { t } = useTranslation()
  const [holding, setHolding] = useState(false)
  const [ready, setReady] = useState(false)
  const completedRef = useRef(false)
  const buttonRef = useRef<HTMLButtonElement | null>(null)
  const pointerRef = useRef<number | null>(null)
  const keyRef = useRef<string | null>(null)
  const onUnlockRef = useRef(onUnlock)
  onUnlockRef.current = onUnlock
  const pressRef = useRef<LongPress | null>(null)
  if (!pressRef.current) {
    pressRef.current = createLongPress({
      holdMs: UNLOCK_HOLD_MS,
      onComplete: () => {
        completedRef.current = true
        setReady(true)
      },
    })
  }
  const press = pressRef.current

  const end = useCallback(() => {
    const pointer = pointerRef.current
    pointerRef.current = null
    keyRef.current = null
    completedRef.current = false
    setHolding(false)
    setReady(false)
    press.cancel()
    if (pointer !== null && buttonRef.current?.hasPointerCapture(pointer)) {
      buttonRef.current.releasePointerCapture(pointer)
    }
  }, [press])

  useEffect(() => {
    const onVisibility = () => { if (document.hidden) end() }
    window.addEventListener('blur', end)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      press.cancel()
      window.removeEventListener('blur', end)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [end, press])

  const begin = () => {
    setHolding(true)
    onHold()
    press.start()
  }
  const finish = () => {
    const completed = completedRef.current
    end()
    if (completed) onUnlockRef.current()
  }
  return (
    <div
      className={`absolute top-0 right-safe z-30 flex items-center gap-3 px-4 pt-safe-4 md:px-6 transition-opacity ${
        visible || holding ? 'opacity-100' : 'opacity-0 pointer-events-none'
      }`}
    >
      <Button
        ref={buttonRef}
        data-player-unlock
        variant="on-art"
        size="lg"
        aria-label={t(ready ? 'player.unlockReleaseHint' : 'player.unlockHint')}
        title={t('player.unlockHint')}
        className="min-h-14 select-none [-webkit-touch-callout:none]"
        style={{
          touchAction: 'none',
          backgroundImage: 'linear-gradient(var(--color-primary-500), var(--color-primary-500))',
          backgroundSize: holding ? '100% 100%' : '0% 100%',
          backgroundRepeat: 'no-repeat',
          transition: holding ? `background-size ${UNLOCK_HOLD_MS}ms linear` : 'none',
        }}
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0 || pointerRef.current !== null || keyRef.current !== null) return
          event.preventDefault()
          event.stopPropagation()
          pointerRef.current = event.pointerId
          event.currentTarget.setPointerCapture(event.pointerId)
          begin()
        }}
        onPointerMove={(event) => {
          if (pointerRef.current !== event.pointerId) return
          const bounds = event.currentTarget.getBoundingClientRect()
          if (event.clientX < bounds.left - HOLD_SLOP_PX || event.clientX > bounds.right + HOLD_SLOP_PX ||
              event.clientY < bounds.top - HOLD_SLOP_PX || event.clientY > bounds.bottom + HOLD_SLOP_PX) end()
        }}
        onPointerUp={(event) => {
          event.preventDefault()
          event.stopPropagation()
          if (pointerRef.current === event.pointerId) {
            if (completedRef.current) consumeReleaseClick(event.clientX, event.clientY)
            finish()
          }
        }}
        onPointerCancel={(event) => { if (pointerRef.current === event.pointerId) end() }}
        onLostPointerCapture={(event) => { if (pointerRef.current === event.pointerId) end() }}
        onBlur={end}
        onClick={(event) => { event.preventDefault(); event.stopPropagation() }}
        onContextMenu={(event) => event.preventDefault()}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return
          event.preventDefault()
          if (!event.repeat && pointerRef.current === null && keyRef.current === null) {
            keyRef.current = event.key
            begin()
          }
        }}
        onKeyUp={(event) => {
          if (keyRef.current === event.key) {
            event.preventDefault()
            finish()
          }
        }}
      >
        <FiLock aria-hidden />
        <span className="grid" aria-live="polite">
          <span className={`col-start-1 row-start-1 ${ready ? 'invisible' : ''}`} aria-hidden={ready}>{t('player.unlockHint')}</span>
          <span className={`col-start-1 row-start-1 ${ready ? '' : 'invisible'}`} aria-hidden={!ready}>{t('player.unlockReleaseHint')}</span>
        </span>
      </Button>
    </div>
  )
}
