// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// PIN prompt to exit kids mode
'use client'

import { useEffect, useRef, useState } from 'react'
import { deactivateKidsMode, KIDS_PIN_MAX, KIDS_PIN_MIN } from '@/lib/kidsMode'
import { useTranslation } from '@/lib/i18n'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'

interface KidsPinModalProps {
  open: boolean
  onClose: () => void
  onUnlocked: () => void
}

export default function KidsPinModal({ open, onClose, onUnlocked }: KidsPinModalProps) {
  const { t } = useTranslation()
  const inputRef = useRef<HTMLInputElement>(null)
  const [pin, setPin] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [shake, setShake] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (open) {
      setPin('')
      setError(null)
      setShake(false)
      // Focus after the modal painted so the keyboard opens on mobile
      setTimeout(() => inputRef.current?.focus(), 50)
    }
  }, [open])

  const submit = async (value?: string) => {
    const candidate = value ?? pin
    if (candidate.length < KIDS_PIN_MIN || busy) return
    setBusy(true)
    setError(null)
    try {
      await deactivateKidsMode(candidate)
      onUnlocked()
      onClose()
    } catch (err: any) {
      setError(err?.response?.status === 429 ? t('kids.tooManyAttempts') : t('kids.wrongPin'))
      setPin('')
      setShake(true)
      setTimeout(() => setShake(false), 500)
      inputRef.current?.focus()
    } finally {
      setBusy(false)
    }
  }

  const onChange = (raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, KIDS_PIN_MAX)
    setPin(digits)
    setError(null)
    if (digits.length === KIDS_PIN_MAX) submit(digits)
  }

  return (
    <Dialog open={open} onClose={onClose} title={t('kids.exitMode')} size="sm" compact>
      <style>{`
        @keyframes matinee-pin-shake {
          0%, 100% { transform: translateX(0); }
          20% { transform: translateX(-8px); }
          40% { transform: translateX(8px); }
          60% { transform: translateX(-5px); }
          80% { transform: translateX(5px); }
        }
      `}</style>
      <div className="flex flex-col items-center gap-5 py-2">
        <p className="body-secondary text-center max-w-sm">{t('kids.exitPinHint')}</p>

        {/* Hidden input owns focus and the keyboard, the boxes only draw it */}
        <div
          className="relative cursor-text"
          style={shake ? { animation: 'matinee-pin-shake 0.4s ease' } : undefined}
          onClick={() => inputRef.current?.focus()}
        >
          <input
            ref={inputRef}
            type="password"
            name="pin"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={pin}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submit()
            }}
            className="absolute inset-0 opacity-0"
            aria-label={t('common.pin')}
          />
          <div className="flex gap-2 pointer-events-none">
            {Array.from({ length: KIDS_PIN_MAX }).map((_, idx) => {
              const filled = idx < pin.length
              const active = idx === pin.length
              return (
                <div
                  key={idx}
                  className={`w-11 h-14 sm:w-12 rounded-control border flex items-center justify-center text-2xl transition ${
                    error
                      ? 'border-danger-edge-60 bg-danger-tint-10'
                      : active
                        ? 'border-primary-400 bg-fill-2 ring-[3px] ring-primary-tint-30'
                        : 'border-line bg-fill'
                  } ${idx >= KIDS_PIN_MIN ? 'opacity-80' : ''}`}
                >
                  {filled ? <span className="w-3 h-3 rounded-full bg-white" /> : null}
                </div>
              )
            })}
          </div>
        </div>

        <p className={error ? 'text-sm min-h-[1.25rem] text-danger-300' : 'caption min-h-[1.25rem]'}>
          {error ?? t('kids.pinDigitsHint')}
        </p>

        <div className="flex gap-3 w-full max-w-sm">
          <Button
            variant="ghost"
            onClick={onClose}
            className="flex-1"
          >
            {t('common.cancel')}
          </Button>
          <Button
            variant="primary"
            onClick={() => submit()}
            disabled={busy || pin.length < KIDS_PIN_MIN}
            className="flex-1"
          >
            {busy ? t('common.loading') : t('kids.leave')}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
