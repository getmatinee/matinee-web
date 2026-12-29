// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// The pair of buttons that moves one entry of a manually ordered list a place up or down

'use client'

import { FiChevronDown, FiChevronUp } from 'react-icons/fi'
import { IconButton } from '@/components/ui/Button'
import { useTranslation } from '@/lib/i18n'

interface MoveButtonsProps {
  canMoveUp: boolean
  canMoveDown: boolean
  onMove: (step: -1 | 1) => void
  className?: string
}

export function MoveButtons({ canMoveUp, canMoveDown, onMove, className }: MoveButtonsProps) {
  const { t } = useTranslation()
  return (
    <>
      <IconButton size="sm" className={className} disabled={!canMoveUp} onClick={() => onMove(-1)} title={t('common.moveUp')}>
        <FiChevronUp className="w-4 h-4" />
      </IconButton>
      <IconButton size="sm" className={className} disabled={!canMoveDown} onClick={() => onMove(1)} title={t('common.moveDown')}>
        <FiChevronDown className="w-4 h-4" />
      </IconButton>
    </>
  )
}
