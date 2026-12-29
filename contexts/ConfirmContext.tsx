// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Promise-based confirm dialog context, with the question as title and its consequence as text
'use client'

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import { Dialog } from '@/components/ui/Dialog'
import { Button } from '@/components/ui/Button'
import { useTranslation } from '@/lib/i18n'

export interface ConfirmOptions {
  title: string
  message?: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  tone?: 'danger' | 'primary'
}

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>

const ConfirmContext = createContext<ConfirmFn | null>(null)

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const [options, setOptions] = useState<ConfirmOptions | null>(null)
  const resolveRef = useRef<((value: boolean) => void) | null>(null)

  const confirm = useCallback<ConfirmFn>((opts) => {
    return new Promise<boolean>((resolve) => {
      resolveRef.current = resolve
      setOptions(opts)
    })
  }, [])

  const settle = useCallback((value: boolean) => {
    resolveRef.current?.(value)
    resolveRef.current = null
    setOptions(null)
  }, [])

  const tone = options?.tone ?? 'danger'

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <Dialog
        open={Boolean(options)}
        onClose={() => settle(false)}
        title={options?.title}
        size="sm"
        compact
        question
        footer={
          options ? (
            <>
              <Button variant="secondary" onClick={() => settle(false)}>
                {options.cancelLabel ?? t('common.cancel')}
              </Button>
              <Button variant={tone === 'danger' ? 'danger-solid' : 'primary'} onClick={() => settle(true)}>
                {options.confirmLabel ?? t('common.confirm')}
              </Button>
            </>
          ) : undefined
        }
      >
        {options?.message ? <p className="text-sm text-ink-80">{options.message}</p> : null}
      </Dialog>
    </ConfirmContext.Provider>
  )
}

export function useConfirm(): ConfirmFn {
  const ctx = useContext(ConfirmContext)
  if (!ctx) throw new Error('useConfirm must be used within ConfirmProvider')
  return ctx
}
