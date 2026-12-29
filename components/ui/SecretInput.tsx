// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Password input for secrets the server only reports as stored, with a stored badge, a reveal toggle and a clear button
'use client'

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type InputHTMLAttributes } from 'react'
import { FiEye, FiEyeOff, FiX } from 'react-icons/fi'
import { Badge } from '@/components/ui/Badge'
import { IconButton } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { useConfirm } from '@/contexts/ConfirmContext'
import { cn } from '@/lib/cn'
import { useTranslation } from '@/lib/i18n'
import { secretFieldView } from '@/lib/secretField'

const MASK_DOTS = 8

// Covers the right-1 inset of the overlay and a gap so a long secret does not run into the badge
const OVERLAY_GAP = 12

type SecretInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value'> & {
  value: string
  stored: boolean
  onClear?: () => void
}

export function SecretInput({
  value,
  stored,
  onClear,
  placeholder,
  className = '',
  style,
  disabled,
  readOnly,
  autoComplete = 'off',
  ...props
}: SecretInputProps) {
  const { t } = useTranslation()
  const confirm = useConfirm()
  const [revealed, setRevealed] = useState(false)
  const [reserve, setReserve] = useState<number | null>(null)
  const overlayRef = useRef<HTMLDivElement>(null)
  const view = secretFieldView(stored, value, Boolean(onClear))
  const overlay = view.badge || view.reveal || view.clear

  // Emptying the field from outside must not leave the next typed secret revealed
  useEffect(() => {
    if (value === '') setRevealed(false)
  }, [value])

  // The badge width follows the locale, so the reserve is measured and the class below only covers the first paint
  useLayoutEffect(() => {
    const node = overlayRef.current
    if (!node || !overlay) {
      setReserve(null)
      return
    }
    const measure = () => setReserve(node.offsetWidth + OVERLAY_GAP)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [overlay])

  const clear = async () => {
    const ok = await confirm({
      title: t('common.clearSecretConfirm'),
      message: t('common.clearSecretConfirmHint'),
      confirmLabel: t('common.clearSecret'),
      tone: 'danger',
    })
    if (ok) onClear?.()
  }

  const inputStyle: CSSProperties | undefined =
    reserve === null ? style : { ...style, paddingRight: `${reserve}px` }

  return (
    <div className="relative w-full">
      <Input
        type={revealed && view.reveal ? 'text' : 'password'}
        value={value}
        placeholder={view.dots ? undefined : placeholder}
        autoComplete={autoComplete}
        disabled={disabled}
        readOnly={readOnly}
        className={cn(view.badge ? 'pr-36' : view.reveal && 'pr-10', className)}
        style={inputStyle}
        {...props}
      />
      {view.dots && (
        <div
          aria-hidden="true"
          className="pointer-events-none select-none absolute left-3 top-1/2 transform-[translateY(-50%)] flex items-center gap-1"
        >
          {Array.from({ length: MASK_DOTS }, (_, i) => (
            <span key={i} className="w-1.5 h-1.5 rounded-full bg-ink-40" />
          ))}
        </div>
      )}
      <div ref={overlayRef} className="absolute right-1 top-1/2 transform-[translateY(-50%)] flex items-center gap-1">
        {view.badge && <Badge tone="success" className="whitespace-nowrap">{t('common.secretStored')}</Badge>}
        {view.reveal && (
          <IconButton
            size="sm"
            disabled={disabled}
            onClick={() => setRevealed((v) => !v)}
            aria-label={t('common.revealSecret')}
            aria-pressed={revealed}
          >
            {revealed ? <FiEyeOff className="w-4 h-4" /> : <FiEye className="w-4 h-4" />}
          </IconButton>
        )}
        {view.clear && (
          <IconButton
            size="sm"
            variant="danger"
            disabled={disabled || readOnly}
            onClick={() => void clear()}
            aria-label={t('common.clearSecret')}
          >
            <FiX className="w-4 h-4" />
          </IconButton>
        )}
      </div>
    </div>
  )
}
