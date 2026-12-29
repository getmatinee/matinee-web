// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Bridge to the Capacitor plugins, imported statically because lazy chunk imports have hung silently inside the shell

import { App } from '@capacitor/app'
import { registerPlugin } from '@capacitor/core'
import { Filesystem, Directory } from '@capacitor/filesystem'
import { Network } from '@capacitor/network'
import { isNativeApp } from '@/lib/runtimeConfig'

export const OFFLINE_DIR = 'matinee'
export const OFFLINE_MEDIA_DIR = `${OFFLINE_DIR}/media`
export const OFFLINE_ART_DIR = `${OFFLINE_DIR}/art`

export function getFilesystem() {
  return Filesystem
}

export function getDataDirectory() {
  return Directory.Data
}

export function getNetwork() {
  return Network
}

export function getCapApp() {
  return App
}

export function convertFileSrc(uri: string): string {
  if (typeof window === 'undefined') return uri
  const convert = window.Capacitor?.convertFileSrc
  return convert ? convert(uri) : uri
}

// Only a missing file returns null
export async function readJsonFile<T>(path: string): Promise<T | null> {
  if (!isNativeApp()) return null
  if (stalledWrites.has(path)) throw new Error(`write ${path} is still pending`)
  try {
    const result = await Filesystem.readFile({ path, directory: Directory.Data, encoding: 'utf8' as never })
    const data = typeof result.data === 'string' ? result.data : await (result.data as Blob).text()
    return JSON.parse(data) as T
  } catch (error) {
    if ((error as { code?: string })?.code === 'OS-PLUG-FILE-0008') return null
    throw error
  }
}

const OfflineStorage = registerPlugin<{ writeDocument(options: { path: string; data: string }): Promise<void> }>('OfflineStorage')

const stalledWrites = new Map<string, Promise<void>>()

// Callers serialize writes per file, and a write that outlived its timeout blocks its path until the plugin settles it
export async function writeJsonFile(path: string, value: unknown): Promise<void> {
  if (!isNativeApp()) return
  if (stalledWrites.has(path)) throw new Error(`write ${path} is still pending`)
  const data = JSON.stringify(value)
  const operation = OfflineStorage.writeDocument({ path, data })
    .then(() => undefined)
  let settled = false
  const finished = () => {
    settled = true
    if (stalledWrites.get(path) === operation) stalledWrites.delete(path)
  }
  void operation.then(finished, finished)
  try {
    await withTimeout(operation, 15_000, `write ${path}`)
  } catch (error) {
    if (!settled) stalledWrites.set(path, operation)
    throw error
  }
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms / 1000}s`)), ms)
  })
  // Late settlement of the losing promise must not become an unhandled rejection
  promise.catch(() => {})
  try {
    return await Promise.race([promise, timeout])
  } finally {
    clearTimeout(timer)
  }
}

export async function deleteFileQuiet(path: string): Promise<void> {
  if (!isNativeApp()) return
  try {
    await Filesystem.deleteFile({ path, directory: Directory.Data })
  } catch {}
}

export async function getFileUri(path: string): Promise<string | null> {
  if (!isNativeApp()) return null
  try {
    const { uri } = await Filesystem.getUri({ path, directory: Directory.Data })
    return uri
  } catch {
    return null
  }
}
