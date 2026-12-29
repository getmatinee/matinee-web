// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// The free-space rule a phone applies before it queues a download

// Left free after the download lands so the phone keeps room for its own caches
export const FREE_SPACE_MARGIN_BYTES = 500 * 1024 * 1024

// Unknown free space or size passes, since refusing on a guess would block every download
export function downloadFits(freeBytes: number | null, neededBytes: number | null): boolean {
  if (freeBytes == null || neededBytes == null) return true
  return freeBytes - neededBytes >= FREE_SPACE_MARGIN_BYTES
}

interface ReservingItem {
  storageId: string
  status: string
  files: { mediaFileId: string; sizeBytes: number }[]
  estimate?: { bytes: number; fileIds: string[] }
}

interface ReservingJob {
  id: string
  state: string
  bytesDownloaded?: number
}

// Bytes that queued and running downloads still have to write. Their partial files already count against the free space
export function reservedDownloadBytes(items: ReservingItem[], jobs: ReservingJob[]): number {
  let reserved = 0
  for (const item of items) {
    if ((item.status !== 'queued' && item.status !== 'downloading') || !item.estimate) continue
    const prefix = item.storageId + '-'
    const landedFiles = item.files.filter((file) => item.estimate!.fileIds.includes(file.mediaFileId))
    const landed = landedFiles.reduce((sum, file) => sum + (file.sizeBytes || 0), 0)
    const partial = jobs
      .filter((job) => job.id.startsWith(prefix) && job.state !== 'failed' && job.state !== 'cancelled' &&
        !landedFiles.some((file) => prefix + file.mediaFileId === job.id))
      .reduce((sum, job) => sum + (Number(job.bytesDownloaded) || 0), 0)
    reserved += Math.max(0, item.estimate.bytes - landed - partial)
  }
  return reserved
}
