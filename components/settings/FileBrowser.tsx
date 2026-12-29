// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// File browser for the media folder, read-only until an admin allows changes
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { FiChevronDown, FiChevronUp, FiFile, FiFileText, FiFilm, FiFolder, FiImage, FiMoreHorizontal } from 'react-icons/fi'
import { api } from '@/lib/api'
import { copyText } from '@/lib/clipboard'
import { cn } from '@/lib/cn'
import { downloadRootFile } from '@/lib/fileDownload'
import { arrangeEntries, fileKind, pathBelowRoot, type FileEntry, type FileSortKey } from '@/lib/fileList'
import { formatBytes } from '@/lib/format'
import { useDateTimeFormat, useTranslation } from '@/lib/i18n'
import { mediaDetailPath } from '@/lib/mediaRoutes'
import { createRequestSequence } from '@/lib/requestSequence'
import { useToast } from '@/lib/useToast'
import { IconButton } from '@/components/ui/Button'
import { RetryAlert } from '@/components/ui/Alert'
import { CheckboxField } from '@/components/ui/CheckboxField'
import { Dialog } from '@/components/ui/Dialog'
import { Input } from '@/components/ui/Input'
import { FileDetails } from '@/components/files/FileDetails'
import { PathTitle } from '@/components/files/PathTitle'
import FileDeleteDialog from './FileDeleteDialog'

const KIND_ICONS = { image: FiImage, text: FiFileText, video: FiFilm, other: FiFile }

function EntryIcon({ entry }: { entry: FileEntry }) {
  if (entry.is_dir) return <FiFolder className="h-4 w-4 shrink-0 text-primary-300" />
  const Icon = KIND_ICONS[fileKind(entry.name)]
  return <Icon className="h-4 w-4 shrink-0 text-ink-50" />
}

const parentOf = (path: string) => path.split('/').slice(0, -1).join('/')

// locate is any path the server can place under the media root, a file included, and is read when the browser mounts
interface FileBrowserProps {
  open: boolean
  onClose: () => void
  locate?: string
}

export default function FileBrowser({ open, onClose, locate }: FileBrowserProps) {
  const { t, languageTag } = useTranslation()
  const router = useRouter()
  const toast = useToast()
  const { formatDateTime } = useDateTimeFormat()
  const [path, setPath] = useState<string | null>(locate ? null : '')
  const [marked, setMarked] = useState('')
  const [pickedName, setPickedName] = useState('')
  // What the list said about the open folder, unknown after a jump
  const [folder, setFolder] = useState<FileEntry | null>(null)
  // Narrow screens show either the list or the details
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [entries, setEntries] = useState<FileEntry[]>([])
  const [root, setRoot] = useState('')
  const [filter, setFilter] = useState('')
  const [sort, setSort] = useState<{ key: FileSortKey; descending: boolean }>({ key: 'name', descending: false })
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const listingRef = useRef(createRequestSequence())
  const navigationRef = useRef(createRequestSequence())
  const [writeMode, setWriteMode] = useState(false)
  const [deleting, setDeleting] = useState<{ path: string; isDir: boolean } | null>(null)

  const load = useCallback(() => {
    if (path === null) return
    const listing = listingRef.current
    const ticket = listing.next()
    setLoading(true)
    setFailed(false)
    api
      .get('/admin/files', { params: { path } })
      .then(({ data }) => {
        // Rows of another folder under this path would let a delete hit the wrong file
        if (!listing.isCurrent(ticket)) return
        setEntries(data.entries || [])
        setRoot(data.root || '')
        setLoading(false)
      })
      .catch(() => {
        if (!listing.isCurrent(ticket)) return
        setEntries([])
        setFailed(true)
        setLoading(false)
      })
  }, [path])

  const openFolder = useCallback((next: string, { mark = '', entry = null }: { mark?: string; entry?: FileEntry | null } = {}) => {
    navigationRef.current.next()
    setPath(next)
    setMarked(mark)
    setPickedName(mark)
    setFolder(entry)
    setDetailsOpen(false)
    setFilter('')
  }, [])

  const jumpTo = useCallback(async (typed: string): Promise<boolean> => {
    const ticket = navigationRef.current.next()
    try {
      const { data } = await api.get('/admin/files/locate', { params: { path: typed } })
      if (navigationRef.current.isCurrent(ticket)) openFolder(data.path || '', { mark: data.file || '' })
      return true
    } catch {
      return false
    }
  }, [openFolder])

  // Paths that lead nowhere open the root, so the browser is never left without a listing
  useEffect(() => {
    if (!locate) return
    void jumpTo(locate).then((found) => {
      if (!found) setPath('')
    })
  }, [locate, jumpTo])

  const rootLabel = t('fileBrowser.root')
  const markedRow = useCallback((row: HTMLLIElement | null) => {
    row?.scrollIntoView({ block: 'center' })
  }, [])

  useEffect(() => {
    if (!open) return
    load()
  }, [open, load])

  // Write mode is deliberately not sticky, so it resets whenever the browser closes
  useEffect(() => {
    if (!open) setWriteMode(false)
  }, [open])

  const parts = (path ?? '').split('/').filter(Boolean)
  const openLevel = (depth: number) => openFolder(parts.slice(0, depth).join('/'))

  const entryPath = (entry: FileEntry) => (path ? `${path}/${entry.name}` : entry.name)
  const picked = entries.find((entry) => entry.name === pickedName)

  const pick = (entry: FileEntry) => {
    setPickedName(entry.name)
    setDetailsOpen(true)
  }

  const copyPath = async (relative: string) => {
    if (await copyText(relative ? `${root}/${relative}` : root)) toast.success('common.copied')
    else toast.error('common.copyFailed')
  }

  const download = async (relative: string) => {
    if (!(await downloadRootFile(relative))) toast.error('fileBrowser.downloadFailed')
  }

  const openTitle = (entry: FileEntry) => {
    onClose()
    router.push(mediaDetailPath(entry.media_type ?? '', entry.media_id ?? ''))
  }

  // The open folder leaves the list with its own deletion, so its parent takes over
  const deleted = (gone: string) => {
    setDeleting(null)
    if (gone === path) openFolder(parentOf(gone))
    else load()
  }

  const renamed = (from: string, to: string) => {
    if (from === path) return openFolder(to)
    setPickedName(to.slice(to.lastIndexOf('/') + 1))
    load()
  }

  const shown = useMemo(() => arrangeEntries(entries, filter, sort.key, sort.descending), [entries, filter, sort])
  const sortBy = (key: FileSortKey) => setSort((now) => ({ key, descending: now.key === key && !now.descending }))
  const columnHeading = (key: FileSortKey, label: string, className: string) => (
    <button type="button" onClick={() => sortBy(key)} className={cn('flex items-center gap-1 hover:text-white', className)}>
      <span className="truncate">{label}</span>
      {sort.key === key && (sort.descending ? <FiChevronDown className="h-3 w-3 shrink-0" /> : <FiChevronUp className="h-3 w-3 shrink-0" />)}
    </button>
  )

  const filterField = (className: string) => (
    <Input
      type="search"
      fullWidth={false}
      value={filter}
      onChange={(e) => setFilter(e.target.value)}
      placeholder={t('fileBrowser.filter')}
      aria-label={t('fileBrowser.filter')}
      autoComplete="off"
      className={cn('py-1.5 text-sm', className)}
    />
  )

  const detailed: FileEntry = picked ?? folder ?? { name: parts[parts.length - 1] ?? rootLabel, is_dir: true }
  const detailedPath = picked ? entryPath(picked) : (path ?? '')

  return (
    <Dialog
      open={open}
      onClose={onClose}
      onBack={detailsOpen ? () => setDetailsOpen(false) : undefined}
      label={t('fileBrowser.title')}
      title={<PathTitle crumbs={[rootLabel, ...parts]} onCrumb={openLevel} onNavigate={(typed) => jumpTo(pathBelowRoot(rootLabel, typed))} />}
      size="xl"
      flush
      className="sm:h-[min(46rem,86vh)]"
      backdropCloses={false}
      headerActions={filterField('w-56 max-md:hidden')}
      footer={
        <div className="flex w-full items-center justify-between gap-4">
          <CheckboxField
            control="switch"
            className="select-none"
            labelClassName={writeMode ? 'text-danger-300' : ''}
            label={t(writeMode ? 'fileBrowser.writeModeWarning' : 'fileBrowser.writeMode')}
            checked={writeMode}
            onChange={(e) => setWriteMode(e.target.checked)}
          />
          {!loading && !failed && (
            <span className="caption shrink-0 tabular-nums">
              {shown.length === 1 ? t('fileBrowser.entryCountOne') : t('fileBrowser.entryCount', { count: new Intl.NumberFormat(languageTag).format(shown.length) })}
            </span>
          )}
        </div>
      }
    >
      <div className="h-full md:grid md:grid-cols-[minmax(0,1fr)_21rem]">
        <div className={cn('min-w-0 overflow-y-auto px-2 pb-3 sm:px-3', detailsOpen && 'max-md:hidden')}>
          <div className="sticky top-0 z-10 bg-surface">
            <div className="px-2 pb-2 md:hidden">{filterField('w-full')}</div>
            <div className="flex items-center gap-3 px-3 py-2 caption font-medium">
              <span className="w-4 shrink-0" />
              {columnHeading('name', t('common.name'), 'min-w-0 flex-1')}
              {columnHeading('size', t('common.size'), 'w-20 shrink-0 justify-end')}
              {columnHeading('mod_time', t('fileBrowser.colModified'), 'w-40 shrink-0 pl-4 max-md:hidden')}
            </div>
          </div>
          {loading ? (
            <p className="px-3 py-2 body-secondary">{t('common.loading')}</p>
          ) : failed ? (
            <RetryAlert className="mx-3 my-2" retryLabel={t('common.retry')} onRetry={load}>{t('fileBrowser.loadFailed')}</RetryAlert>
          ) : entries.length === 0 ? (
            <p className="px-3 py-2 body-secondary">{t('fileBrowser.empty')}</p>
          ) : shown.length === 0 ? (
            <p className="px-3 py-2 body-secondary">{t('fileBrowser.noMatch')}</p>
          ) : (
            <ul>
              {shown.map((entry) => (
                <li
                  key={entry.name}
                  ref={entry.name === marked ? markedRow : undefined}
                  className={cn('flex items-center rounded-control', entry === picked ? 'bg-fill-2' : 'hover:bg-fill')}
                >
                  <button
                    type="button"
                    aria-pressed={entry.is_dir ? undefined : entry === picked}
                    onClick={() => (entry.is_dir ? openFolder(entryPath(entry), { entry }) : pick(entry))}
                    className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2 text-left text-sm"
                  >
                    <EntryIcon entry={entry} />
                    <span className="min-w-0 flex-1 truncate">{entry.name}</span>
                    <span className="caption w-20 shrink-0 text-right tabular-nums">{entry.is_dir ? '' : formatBytes(entry.size, { fallback: '', locale: languageTag })}</span>
                    <span className="caption w-40 shrink-0 pl-4 tabular-nums max-md:hidden">{entry.mod_time ? formatDateTime(entry.mod_time) : ''}</span>
                  </button>
                  {entry.is_dir && (
                    <IconButton size="sm" className="mr-1 md:hidden" aria-label={`${t('common.moreActions')}: ${entry.name}`} onClick={() => pick(entry)}>
                      <FiMoreHorizontal />
                    </IconButton>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
        <aside className={cn('overflow-y-auto px-4 py-2 md:border-l md:border-line md:px-5 md:py-4', !detailsOpen && 'max-md:hidden')}>
          <FileDetails
            key={detailedPath}
            path={detailedPath}
            entry={detailed}
            onBack={() => setDetailsOpen(false)}
            onOpenFolder={picked?.is_dir ? () => openFolder(entryPath(picked), { entry: picked }) : undefined}
            onOpenTitle={detailed.media_id ? () => openTitle(detailed) : undefined}
            onDownload={detailed.is_dir ? undefined : () => void download(detailedPath)}
            onCopyPath={() => void copyPath(detailedPath)}
            onRenamed={writeMode && detailedPath ? (next) => renamed(detailedPath, next) : undefined}
            onDelete={writeMode && detailedPath ? () => setDeleting({ path: detailedPath, isDir: detailed.is_dir }) : undefined}
          />
        </aside>
      </div>

      {deleting && (
        <FileDeleteDialog
          path={deleting.path}
          name={`${root}/${deleting.path}`}
          isDir={deleting.isDir}
          onClose={() => setDeleting(null)}
          onDeleted={() => deleted(deleting.path)}
        />
      )}
    </Dialog>
  )
}
