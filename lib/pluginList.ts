// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Rules for the entries of a plugin config list, which autosave as one value

export type ListEntry = Record<string, unknown> & { id: string }

export function listEntries(value: unknown): ListEntry[] {
  return Array.isArray(value) ? value.filter((entry) => typeof entry?.id === 'string') : []
}

export function patchEntry(entries: ListEntry[], id: string, patch: Record<string, unknown>): ListEntry[] {
  return entries.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry))
}

function isEmpty(value: unknown): boolean {
  return value === undefined || value === null || value === '' || value === false
}

// Entries somebody only added are kept back until a field is filled in, so the server never stores an empty one
export function savableEntries(entries: ListEntry[], saved: ListEntry[]): ListEntry[] {
  const known = new Set(saved.map((entry) => entry.id))
  return entries.filter((entry) => known.has(entry.id) || Object.keys(entry).some((key) => key !== 'id' && !isEmpty(entry[key])))
}

export function entryTitle(entry: ListEntry, fields: { key: string; type?: string }[]): string {
  const first = fields.find((field) => !field.type || field.type === 'text')
  const value = first && entry[first.key]
  return typeof value === 'string' ? value.trim() : ''
}
