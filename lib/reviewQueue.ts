// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Moves through the metadata review one title after the other

// When a title left the list, the nearest one below it opens, and after the last one the nearest above
export function openAfter<T extends { id: string }>(before: T[], after: T[], id: string | null): string | null {
  const left = new Set(after.map((item) => item.id))
  if (id && left.has(id)) return id
  const at = before.findIndex((item) => item.id === id)
  const nearest = [...before.slice(at + 1), ...before.slice(0, Math.max(at, 0)).reverse()]
  return nearest.find((item) => left.has(item.id))?.id ?? after[0]?.id ?? null
}

export function firstFilled<T extends string>(order: T[], counts: Record<T, number>): T {
  return order.find((name) => counts[name] > 0) ?? order[0]
}

export function fileNameOf(item: { file_path: string | null; title: string }): string {
  return item.file_path?.split('/').filter(Boolean).pop() ?? item.title
}

export function folderOf(item: { file_path: string | null }): string {
  return item.file_path?.split('/').slice(0, -1).join('/') ?? ''
}
