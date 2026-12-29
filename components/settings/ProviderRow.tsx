// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// One provider in the priority list with its handle, key status, configure button and switch
'use client'

import { useId } from 'react'
import { FiSettings } from 'react-icons/fi'
import { cn } from '@/lib/cn'
import { useTranslation } from '@/lib/i18n'
import type { KeyStatusKind } from '@/lib/metadataProviders'
import type { DragHandleProps, DragRowProps } from '@/lib/useDragReorder'
import { Switch } from '@/components/ui/Switch'
import { IconButton } from '@/components/ui/Button'
import { DragHandle } from '@/components/ui/DragHandle'

const KEY_STATUS_LABELS: Record<KeyStatusKind, string> = {
  shared: 'metadataSettings.keyShared',
  stored: 'metadataSettings.keyStored',
  configured: 'metadataSettings.keyConfigured',
  missing: 'metadataSettings.keyMissing',
  none: 'metadataSettings.noKeyRequired',
}

const DOT: Partial<Record<KeyStatusKind, string>> = {
  configured: 'bg-success-400',
  stored: 'bg-success-400',
  missing: 'bg-warning-400',
  shared: 'bg-warning-400',
}

export function KeyStatusCaption({ kind }: { kind: KeyStatusKind }) {
  const { t } = useTranslation()
  if (kind === 'none') return null
  return (
    <span className="caption inline-flex min-w-0 items-center gap-1.5">
      {DOT[kind] && <span aria-hidden className={cn('h-1.5 w-1.5 shrink-0 rounded-full', DOT[kind])} />}
      {t(KEY_STATUS_LABELS[kind])}
    </span>
  )
}

// In a sorted list a row without a handle keeps its place free, so the names stay in one line
export function ProviderRow({
  label,
  status = 'none',
  enabled,
  disabled = false,
  sorted = false,
  dragging = false,
  drag,
  handle,
  onToggle,
  onConfigure,
}: {
  label: string
  status?: KeyStatusKind
  enabled: boolean
  disabled?: boolean
  sorted?: boolean
  dragging?: boolean
  drag?: DragRowProps
  handle?: DragHandleProps
  onToggle: () => void
  onConfigure?: () => void
}) {
  const { t } = useTranslation()
  const id = useId()
  return (
    <li {...drag} className={cn('tile flex items-center gap-3 transition-opacity', dragging && 'opacity-50')}>
      {handle ? <DragHandle {...handle} /> : sorted && <span aria-hidden className="w-4 shrink-0" />}
      <label htmlFor={id} className="flex min-w-0 flex-1 cursor-pointer flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <span className={cn('truncate text-sm font-medium', !enabled && 'opacity-50')}>{label}</span>
        <KeyStatusCaption kind={status} />
      </label>
      {onConfigure && (
        <IconButton size="sm" onClick={onConfigure} title={t('metadataSettings.configureProvider', { provider: label })}>
          <FiSettings className="w-4 h-4" />
        </IconButton>
      )}
      <label htmlFor={id} className="flex shrink-0 cursor-pointer">
        <Switch id={id} checked={enabled} disabled={disabled} onChange={onToggle} />
      </label>
    </li>
  )
}
