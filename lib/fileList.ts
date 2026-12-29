// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Filter, sort order and file kinds of one folder listing in the admin file browser

export interface FileEntry {
  name: string
  is_dir: boolean
  size?: number
  mode?: string
  mod_time?: string
  birth_time?: string
  owner?: string
  group?: string
  media_id?: string
  media_type?: string
  media_title?: string
}

export type FileSortKey = 'name' | 'size' | 'mod_time'

type FileKind = 'image' | 'text' | 'video' | 'other'

// Images and texts are the kinds the preview endpoint answers for
const KINDS: Record<Exclude<FileKind, 'other'>, string[]> = {
  image: ['jpg', 'jpeg', 'png', 'webp', 'gif'],
  text: ['nfo', 'xml', 'srt', 'vtt', 'ass', 'lrc', 'txt', 'json', 'log', 'md', 'yaml', 'yml'],
  video: ['mkv', 'mp4', 'avi', 'm4v', 'webm', 'mov', 'ts'],
}

export function fileExtension(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot === -1 ? '' : name.slice(dot + 1).toLowerCase()
}

// Length of the name without its extension, and of the whole name when it has none
export function stemLength(name: string): number {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? dot : name.length
}

export function changesExtension(from: string, to: string): boolean {
  return fileExtension(from) !== fileExtension(to)
}

export function fileKind(name: string): FileKind {
  const extension = fileExtension(name)
  if (KINDS.image.includes(extension)) return 'image'
  if (KINDS.text.includes(extension)) return 'text'
  return KINDS.video.includes(extension) ? 'video' : 'other'
}

function compareNames(a: FileEntry, b: FileEntry): number {
  return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
}

// Folders stay ahead of files under every sort, and entries that tie on the sorted column fall back to their names
export function arrangeEntries(entries: FileEntry[], filter: string, key: FileSortKey, descending: boolean): FileEntry[] {
  const needle = filter.trim().toLowerCase()
  const shown = needle ? entries.filter((entry) => entry.name.toLowerCase().includes(needle)) : [...entries]
  const direction = descending ? -1 : 1
  return shown.sort((a, b) => {
    if (a.is_dir !== b.is_dir) return a.is_dir ? -1 : 1
    let order = 0
    if (key === 'size') order = (a.size ?? 0) - (b.size ?? 0)
    else if (key !== 'name') order = (a[key] ?? '').localeCompare(b[key] ?? '')
    return (order || compareNames(a, b)) * direction
  })
}

// The path title shows the media root under its label, so a typed path may start with that label
export function pathBelowRoot(rootLabel: string, typed: string): string {
  const path = typed.trim()
  if (path === rootLabel) return ''
  return path.startsWith(`${rootLabel}/`) ? path.slice(rootLabel.length + 1) : path
}
