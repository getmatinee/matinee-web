// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Reads the per-library flags in advanced_settings with the defaults the settings dialog shows

type AdvancedSettings = Record<string, unknown> | undefined

export function libraryFlag(settings: AdvancedSettings, key: string, fallback: boolean): boolean {
  const value = settings?.[key]
  return typeof value === 'boolean' ? value : fallback
}

// Music stays out of Continue listening unless the library opts in, and an unknown library counts as opted in
export function showsInContinue(library?: { library_type?: string; advanced_settings?: AdvancedSettings }): boolean {
  return libraryFlag(library?.advanced_settings, 'show_in_continue', library?.library_type !== 'music')
}
