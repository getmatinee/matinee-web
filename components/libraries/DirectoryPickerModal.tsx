// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Lets an admin pick a library folder below the configured media path

'use client'

import { useEffect, useState } from 'react'
import { FiFolder } from 'react-icons/fi'
import { api } from '@/lib/api'
import { getApiErrorMessage } from '@/lib/apiError'
import { pathBelowRoot } from '@/lib/fileList'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { PathTitle } from '@/components/files/PathTitle'
import { useTranslation } from '@/lib/i18n'

interface DirectoryPickerModalProps {
  open: boolean
  initialPath: string
  onClose: () => void
  onSelect: (path: string) => void
}

// Stored library paths are absolute or start with a slash that stands for the media root, like mediapath.Resolve reads them
function relativeTo(root: string, path: string): string {
  const trimmed = path.trim().replace(/\/+$/, '')
  if (root && (trimmed === root || trimmed.startsWith(`${root}/`))) return trimmed.slice(root.length).replace(/^\/+/, '')
  return trimmed.replace(/^\/+/, '')
}

export default function DirectoryPickerModal({ open, initialPath, onClose, onSelect }: DirectoryPickerModalProps) {
  const { t } = useTranslation()
  const [relPath, setRelPath] = useState<string | null>(null)
  const [root, setRoot] = useState('')
  const [entries, setEntries] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setRelPath(null)
    setError(null)
    setLoading(true)
    // The root is unknown until the first answer, so the picker starts there and then opens the initial folder
    api
      .get('/admin/files', { params: { path: '', dirs: 1 } })
      .then(({ data }) => {
        const mediaRoot = String(data.root || '').replace(/\/+$/, '')
        setRoot(mediaRoot)
        setRelPath(relativeTo(mediaRoot, initialPath || ''))
      })
      .catch((err) => {
        setRelPath('')
        setError(getApiErrorMessage(err, t('libraryWizard.dirPicker.loadFailed'), t))
      })
  }, [open, initialPath, t])

  useEffect(() => {
    if (!open || relPath === null) return
    let cancelled = false
    setLoading(true)
    setError(null)
    api
      .get('/admin/files', { params: { path: relPath, dirs: 1 } })
      .then(({ data }) => {
        if (cancelled) return
        setEntries((data.entries || []).map((entry: { name: string }) => entry.name))
      })
      .catch((err) => {
        if (cancelled) return
        setEntries([])
        setError(getApiErrorMessage(err, t('libraryWizard.dirPicker.loadFailed'), t))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, relPath, t])

  const current = relPath ?? ''
  const absolutePath = current ? `${root}/${current}` : root || '/'
  const folders = current ? current.split('/') : []
  const rootLabel = root.split('/').filter(Boolean).pop() || '/'

  const openTyped = async (typed: string) => {
    try {
      const { data } = await api.get('/admin/files/locate', { params: { path: pathBelowRoot(rootLabel, typed) } })
      setRelPath(data.path || '')
      return true
    } catch {
      return false
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      label={t('libraryWizard.dirPicker.mediaPath')}
      title={
        <PathTitle
          crumbs={[rootLabel, ...folders]}
          onCrumb={(index) => setRelPath(folders.slice(0, index).join('/'))}
          onNavigate={openTyped}
        />
      }
      size="md"
      flush
      className="sm:h-[min(34rem,80vh)]"
      footer={
        <>
          {!loading && !error && entries.length > 0 && (
            <span className="caption mr-auto">
              {entries.length === 1 ? t('common.folderCountOne') : t('common.folderCount', { count: String(entries.length) })}
            </span>
          )}
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              onSelect(absolutePath)
              onClose()
            }}
          >
            {t('libraryWizard.dirPicker.useFolder')}
          </Button>
        </>
      }
    >
      {loading ? (
        <p className="px-4 py-3 sm:px-6 body-secondary">{t('libraryWizard.dirPicker.loading')}</p>
      ) : error ? (
        <p className="px-4 py-3 sm:px-6 text-danger-300 text-sm break-words">{error}</p>
      ) : entries.length === 0 ? (
        <p className="px-4 py-3 sm:px-6 body-secondary">{t('libraryWizard.dirPicker.noSubdirs')}</p>
      ) : (
        <ul className="px-2 pb-3 sm:px-3">
          {entries.map((name) => (
            <li key={name}>
              <button
                type="button"
                onClick={() => setRelPath(current ? `${current}/${name}` : name)}
                className="flex w-full items-center gap-3 rounded-control px-3 py-2 text-left text-sm hover:bg-fill"
              >
                <FiFolder className="size-4 shrink-0 text-primary-300" />
                <span className="truncate">{name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  )
}
