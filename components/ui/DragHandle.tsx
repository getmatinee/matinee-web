// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Handle that moves one row of a manually ordered list by mouse, by finger or with the up and down keys

'use client'

import { FiMenu } from 'react-icons/fi'
import type { DragHandleProps } from '@/lib/useDragReorder'
import { useTranslation } from '@/lib/i18n'

// Not a button element, because Firefox starts no drag of the row on one
export function DragHandle(props: DragHandleProps) {
  const { t } = useTranslation()
  return (
    <span
      role="button"
      tabIndex={0}
      title={t('common.dragToReorder')}
      aria-label={t('common.dragToReorder')}
      aria-keyshortcuts="ArrowUp ArrowDown"
      className="-my-3.5 -ml-2 -mr-3 shrink-0 cursor-grab touch-none scroll-my-24 select-none rounded-control py-3.5 pl-2 pr-3 text-ink-30 hover:text-ink-60 active:cursor-grabbing"
      {...props}
    >
      <FiMenu className="size-4" />
    </span>
  )
}
