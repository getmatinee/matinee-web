// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Dialog with a list of pages on the left, which becomes a row of tabs on a phone
'use client'

import { useEffect, useRef, type ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Tabs } from '@/components/ui/Tabs'
import { cn } from '@/lib/cn'
import { useTranslation } from '@/lib/i18n'

export interface DialogPage {
  id: string
  label: string
  note?: ReactNode
}

export function PagedDialog({
  open,
  onClose,
  title,
  headerActions,
  pages,
  page,
  onPage,
  footer,
  className = 'sm:h-[min(42rem,84vh)]',
  children,
}: {
  open: boolean
  onClose: () => void
  title: string
  headerActions?: ReactNode
  pages: DialogPage[]
  page: string
  onPage: (id: string) => void
  footer?: ReactNode
  className?: string
  children: ReactNode
}) {
  return (
    <Dialog open={open} onClose={onClose} title={title} headerActions={headerActions} footer={footer} size="lg" flush className={className}>
      <div className="flex h-full flex-col md:flex-row">
        <div className="shrink-0 border-b border-line px-4 sm:px-6 md:hidden">
          <Tabs rule={false} items={pages} active={page} onChange={onPage} />
        </div>
        <nav className="hidden w-56 shrink-0 space-y-0.5 border-r border-line px-3 pb-3 pt-1 md:block">
          {pages.map((entry) => (
            <button
              key={entry.id}
              type="button"
              aria-current={entry.id === page ? 'page' : undefined}
              onClick={() => onPage(entry.id)}
              className={cn(
                'flex w-full items-center justify-between gap-3 rounded-control px-3 py-2 text-left text-sm font-medium transition-colors',
                entry.id === page ? 'bg-fill-2 text-white' : 'text-ink-70 hover:bg-fill hover:text-white',
              )}
            >
              <span className="min-w-0 truncate">{entry.label}</span>
              {entry.note && <span className="shrink-0 text-xs text-ink-50">{entry.note}</span>}
            </button>
          ))}
        </nav>
        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6 pt-5 sm:px-6 md:pt-2">{children}</div>
      </div>
    </Dialog>
  )
}

export function RowGroup({
  title,
  hint,
  actions,
  list = false,
  children,
}: {
  title?: string
  hint?: ReactNode
  actions?: ReactNode
  list?: boolean
  children: ReactNode
}) {
  return (
    <section className="mt-6 first:mt-0">
      {(title || actions) && (
        <div className="flex items-end justify-between gap-4 border-b border-line-subtle pb-2">
          <div className="min-w-0">
            <h3 className="group-label">{title}</h3>
            {hint && <p className="hint">{hint}</p>}
          </div>
          {actions}
        </div>
      )}
      <div className={list ? 'divide-y divide-line-subtle' : title ? 'pt-2' : ''}>{children}</div>
    </section>
  )
}

// Label and hint with a small control that stays beside them on a phone
export function ActionRow({ label, hint, children }: { label: ReactNode; hint?: ReactNode; children?: ReactNode }) {
  return (
    <div className="setting-row flex items-center justify-between gap-4 py-2 sm:gap-8">
      <div className="min-w-0">
        <p className="text-sm font-medium">{label}</p>
        {hint && <p className="hint max-w-prose">{hint}</p>}
      </div>
      {children && <div className="flex shrink-0 items-center gap-3">{children}</div>}
    </div>
  )
}

// Row whose button opens a form below it, with the state of the setting beside the button
export function FormRow({
  label,
  hint,
  status,
  action,
  danger = false,
  open,
  onToggle,
  children,
}: {
  label: ReactNode
  hint?: ReactNode
  status?: ReactNode
  action: string
  danger?: boolean
  open: boolean
  onToggle: () => void
  children: ReactNode
}) {
  const { t } = useTranslation()
  const form = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (open) form.current?.scrollIntoView({ block: 'nearest' })
  }, [open])

  return (
    <div>
      <ActionRow label={label} hint={hint}>
        {status && <span className="text-sm text-ink-50">{status}</span>}
        <Button variant={danger && !open ? 'danger' : 'secondary'} size="sm" aria-expanded={open} onClick={onToggle}>
          {open ? t('common.cancel') : action}
        </Button>
      </ActionRow>
      {open && (
        <div ref={form} className="space-y-3 pb-5 pt-1">
          {children}
        </div>
      )}
    </div>
  )
}

// Label on the left and a wide field on the right, with the hint below the field
export function FieldRow({ label, hint, children }: { label: ReactNode; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="grid gap-x-6 gap-y-2 py-2 sm:grid-cols-[11rem_minmax(0,1fr)]">
      <span className="text-sm font-medium sm:pt-2.5">{label}</span>
      <span className="min-w-0">
        {children}
        {hint && <span className="hint block">{hint}</span>}
      </span>
    </label>
  )
}
