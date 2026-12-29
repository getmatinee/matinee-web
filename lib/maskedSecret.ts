// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Settings API answers a stored secret with eight asterisks, so an update drops the mask and the server keeps the original

// Echoed back on an update. The field draws its own dots, so this string never reaches the UI
export const SECRET_MASK = '********'

export function isMaskedSecret(value: string | null | undefined): boolean {
  return value === SECRET_MASK
}
