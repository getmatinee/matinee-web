// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Accounts for actual download storage without exposing another account's catalog

import { getFilesystem, getDataDirectory, OFFLINE_MEDIA_DIR, OFFLINE_ART_DIR } from '@/lib/native/capacitor'
import { BackgroundDownloader, isNativeDownloaderAvailable } from '@/lib/native/backgroundDownloader'
import { discardUnassignedItems, getStoredItems, hasDownloadOwner, itemLocalPaths, loadCatalog } from '@/lib/offline/catalog'

export interface DownloadStorage {
  totalBytes: number
  unassignedBytes: number
  unassignedPaths: string[]
  paths: Set<string>
}

export async function inspectDownloadStorage(): Promise<DownloadStorage> {
  await loadCatalog()
  const jobs = isNativeDownloaderAvailable() ? (await BackgroundDownloader.getState()).jobs : []
  const activeIds = jobs.filter((job) => !['completed', 'failed', 'cancelled'].includes(job.state)).map((job) => job.id)
  const files: { path: string; name: string; size: number }[] = []
  for (const path of [OFFLINE_MEDIA_DIR, OFFLINE_ART_DIR]) {
    try {
      const directory = await getFilesystem().readdir({ path, directory: getDataDirectory() })
      files.push(...directory.files.filter((file) => file.type === 'file').map((file) => ({
        path: path + '/' + file.name, name: file.name, size: file.size,
      })))
    } catch (error) {
      if ((error as { code?: string })?.code !== 'OS-PLUG-FILE-0008') throw error
    }
  }
  const owned = getStoredItems().filter(hasDownloadOwner)
  const referenced = new Set(owned.flatMap(itemLocalPaths))
  const prefixes = [...owned.map((item) => item.storageId).filter(Boolean), ...activeIds]
  const unassigned = files.filter((file) => !referenced.has(file.path) && !prefixes.some((prefix) =>
    file.name.startsWith(prefix + '-') || file.name.startsWith(prefix + '.')))
  return {
    totalBytes: files.reduce((sum, file) => sum + file.size, 0),
    unassignedBytes: unassigned.reduce((sum, file) => sum + file.size, 0),
    unassignedPaths: unassigned.map((file) => file.path),
    paths: new Set(files.map((file) => file.path)),
  }
}

export async function removeUnassignedDownloads(): Promise<void> {
  const storage = await inspectDownloadStorage()
  for (const path of storage.unassignedPaths) {
    try {
      await getFilesystem().deleteFile({ path, directory: getDataDirectory() })
    } catch (error) {
      if ((error as { code?: string })?.code !== 'OS-PLUG-FILE-0008') throw error
    }
    storage.paths.delete(path)
  }
  await discardUnassignedItems(storage.paths)
}
