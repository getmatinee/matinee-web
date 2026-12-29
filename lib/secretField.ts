// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// State rules of a secret input, kept out of the component so they are testable

import { isMaskedSecret } from '@/lib/maskedSecret'

export interface SecretFieldView {
  dots: boolean
  badge: boolean
  reveal: boolean
  clear: boolean
}

// Untouched field shows the dots, badge and clear button for a stored secret, and typing swaps all three for the reveal toggle
export function secretFieldView(stored: boolean, value: string, clearable: boolean): SecretFieldView {
  const typing = value.length > 0
  const untouched = stored && !typing
  return { dots: untouched, badge: untouched, reveal: typing, clear: untouched && clearable }
}

// Erasing a replacement hands the field back to the stored secret, since an empty string keeps the old value
export function nextSecretValue(typed: string, saved: string | null | undefined): string {
  return typed === '' && saved && isMaskedSecret(saved) ? saved : typed
}

// Tests a typed value or, with nothing typed, the stored secret. Null is a clear in flight and leaves nothing
export function canTestSecret(value: string | null | undefined, stored: boolean): boolean {
  if (value === null) return false
  if (value && !isMaskedSecret(value)) return true
  return stored
}
