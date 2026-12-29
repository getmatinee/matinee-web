// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Chapters of a video on the timeline of the player

export interface Chapter {
  start: number
  end: number
  title: string
}

// start is global time across a stacked title's parts, localStart is the time inside the part's own file
export interface TimelineChapter extends Chapter {
  fileId: string
  localStart: number
}

// Within this many seconds of a chapter's start, "previous" goes to the chapter before rather than back to the same start
const RESTART_WINDOW_SECONDS = 3

// Reads the chapters of a /tracks or stream session answer and drops entries no seek bar could place
export function parseChapters(data: unknown): Chapter[] {
  if (!Array.isArray(data)) return []
  return data.flatMap((entry) => {
    const start = Number(entry?.start)
    const end = Number(entry?.end)
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) return []
    return [{ start, end, title: typeof entry?.title === 'string' ? entry.title.trim() : '' }]
  })
}

// Part chapters move by the runtime of the parts before them, and a lone chapter covering everything is no chapter at all
export function timelineChapters(parts: Array<{ fileId: string; offset: number; chapters: Chapter[] }>): TimelineChapter[] {
  const all = parts
    .flatMap(({ fileId, offset, chapters }) =>
      chapters.map((chapter) => ({
        ...chapter,
        start: offset + chapter.start,
        end: offset + chapter.end,
        fileId,
        localStart: chapter.start,
      })),
    )
    .sort((a, b) => a.start - b.start)
  return all.length > 1 ? all : []
}

// -1 before the first chapter starts
export function chapterIndexAt(chapters: Chapter[], time: number): number {
  let found = -1
  for (let i = 0; i < chapters.length; i++) {
    if (chapters[i].start <= time) found = i
    else break
  }
  return found
}

export function nextChapterStart(chapters: Chapter[], time: number): number | null {
  const next = chapters.find((chapter) => chapter.start > time + 0.5)
  return next ? next.start : null
}

export function previousChapterStart(chapters: Chapter[], time: number): number | null {
  const index = chapterIndexAt(chapters, time)
  if (index < 0) return null
  if (time - chapters[index].start > RESTART_WINDOW_SECONDS || index === 0) return chapters[index].start
  return chapters[index - 1].start
}

// Unnamed chapters are still numbered, so the caller passes the translated fallback
export function chapterTitle(chapters: Chapter[], index: number, numbered: (n: number) => string): string {
  return chapters[index]?.title || numbered(index + 1)
}

// The frame a few seconds in, since a chapter often opens on black
export function chapterThumbnailTime(chapter: TimelineChapter): number {
  return chapter.localStart + Math.min(10, (chapter.end - chapter.start) / 2)
}
