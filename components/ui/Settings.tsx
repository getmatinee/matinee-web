// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Settings building blocks, the page and dialog sections, the plain body for tiles and charts and the label-left row
import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { SectionHeader } from '@/components/ui/Typography'

// Without a title the section is the first one under a tab bar that already names it, so only its description and controls show
export function SettingsSection({
  title,
  description,
  actions,
  headingAs,
  plain = false,
  children,
  className = '',
}: {
  title?: ReactNode
  description?: ReactNode
  actions?: ReactNode
  headingAs?: 'h2' | 'h3'
  plain?: boolean
  children?: ReactNode
  className?: string
}) {
  const header = title ? (
    <SectionHeader title={title} subtitle={description} actions={actions} headingAs={headingAs} />
  ) : description || actions ? (
    <div className="flex flex-wrap items-center justify-between gap-3">
      {description && <p className="body-secondary">{description}</p>}
      {actions}
    </div>
  ) : null
  const spacing = !header ? '' : plain || headingAs === 'h3' ? 'mt-4' : 'mt-2'
  const layout = !plain && headingAs === 'h3' ? 'space-y-4' : ''
  return (
    <section className={cn('border-t border-line pt-6 first:border-t-0 first:pt-0', className)}>
      {header}
      {children && <div className={cn(spacing, layout) || undefined}>{children}</div>}
    </section>
  )
}

export function SettingRow({
  label,
  hint,
  as: Tag = 'div',
  layout = 'inline',
  compact = false,
  disabled = false,
  className = '',
  children,
}: {
  label: ReactNode
  hint?: ReactNode
  as?: 'div' | 'label'
  layout?: 'inline' | 'stacked'
  compact?: boolean
  disabled?: boolean
  className?: string
  children: ReactNode
}) {
  const inline = layout === 'inline'
  return (
    <Tag
      className={cn(
        'flex flex-col gap-2',
        compact ? 'py-2' : 'py-4',
        inline && 'sm:flex-row sm:items-center sm:justify-between sm:gap-8',
        inline && !disabled && 'setting-row',
        Tag === 'label' && !disabled && 'cursor-pointer',
        disabled && 'cursor-not-allowed',
        className,
      )}
    >
      {/* Disabled controls fade themselves, so only the label half takes the opacity */}
      <span className={cn('min-w-0 flex-1', disabled && 'opacity-50')}>
        <span className="block text-sm font-medium">{label}</span>
        {hint && <span className="block hint">{hint}</span>}
      </span>
      <span className={cn('flex flex-wrap items-center gap-2', inline ? 'shrink-0 sm:w-80 sm:max-w-[50%] sm:justify-end' : 'w-full')}>
        {children}
      </span>
    </Tag>
  )
}
