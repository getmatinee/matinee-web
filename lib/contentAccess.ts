// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Whether the user may see metadata editing, library scans and the server panels. The server refuses them in kids mode, so the buttons hide with it

export function canManageContent(
  user: { is_admin?: boolean } | null | undefined,
  account: { kidsModeActive: boolean },
): boolean {
  return Boolean(user?.is_admin) && !account.kidsModeActive
}
