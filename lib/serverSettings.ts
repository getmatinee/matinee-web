// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Read-modify-write access to the admin settings endpoints, where a save sends the whole blob with the patch merged into a fresh read

import { api } from '@/lib/api'

// Loose on purpose, since each caller knows its own blob and a save only merges it
export type SettingsBlob = Record<string, any>

export async function loadServerSettings(endpoint: string): Promise<SettingsBlob> {
  const { data } = await api.get(endpoint)
  return data
}

export async function saveServerSettings(endpoint: string, patch: SettingsBlob): Promise<void> {
  const current = await loadServerSettings(endpoint)
  await api.put(endpoint, { ...current, ...patch })
}
