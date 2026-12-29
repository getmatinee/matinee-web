// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Vertical A-Z jump bar next to library grids, with letters that have no items disabled

'use client'

import { JUMP_LETTERS } from '@/lib/sortLetter'
import { useTranslation } from '@/lib/i18n'

interface AlphabetJumpBarProps {
  availableLetters: Set<string>
  onJump: (letter: string) => void
}

export default function AlphabetJumpBar({ availableLetters, onJump }: AlphabetJumpBarProps) {
  const { t } = useTranslation()
  return (
    <nav
      className="hidden lg:flex flex-col items-center gap-px py-1 select-none"
      aria-label={t('alphabetJump.jumpToLetter')}
    >
      {JUMP_LETTERS.map((letter) => {
        const enabled = availableLetters.has(letter)
        return (
          <button
            key={letter}
            type="button"
            disabled={!enabled}
            onClick={() => enabled && onJump(letter)}
            className={`text-[11px] font-semibold leading-none w-5 h-5 flex items-center justify-center rounded-sm transition-colors focus-visible:outline-1 focus-visible:outline-primary-300 ${
              enabled ? 'text-ink-60 hover:text-primary-300 cursor-pointer' : 'text-ink-30 cursor-default'
            }`}
          >
            {letter}
          </button>
        )
      })}
    </nav>
  )
}
