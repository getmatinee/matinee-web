// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Decides what the boot does with a stored session once the account fetch has answered

export type SessionRestore = 'restore' | 'clear' | 'ignore'

// Scope is the identity the fetch started with, current the stored one now. Tokens stored without an identity are cleared unless a login replaced them
export function sessionRestoreOutcome(
  scope: string | null,
  current: string | null,
  tokenStored: boolean,
  failure: { status: number | null; fromServer: boolean } | null,
): SessionRestore {
  if (!scope) return tokenStored && !current ? 'clear' : 'ignore'
  if (scope !== current || !tokenStored) return 'ignore'
  if (!failure) return 'restore'
  const { status, fromServer } = failure
  // Downloads are listed per signed-in account, so a refusal Matinee did not write must not sign the phone out
  if (status == null || status === 429 || status >= 500 || !fromServer) return 'restore'
  return 'clear'
}
