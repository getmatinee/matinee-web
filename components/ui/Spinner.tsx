// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Circular loading spinner in a few sizes and tones
import { cn } from '@/lib/cn'

const SIZES = {
  sm: 'w-4 h-4 border-2',
  md: 'w-6 h-6 border-2',
  lg: 'w-12 h-12 border-4',
}

const TONES = {
  default: 'border-line-strong border-t-white',
  accent: 'border-primary-400 border-t-transparent',
}

export function Spinner({
  size = 'md',
  tone = 'default',
  className = '',
}: {
  size?: keyof typeof SIZES
  tone?: keyof typeof TONES
  className?: string
}) {
  return <span className={cn('inline-block rounded-full animate-spin', SIZES[size], TONES[tone], className)} />
}
