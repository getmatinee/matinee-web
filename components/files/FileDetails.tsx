// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Details and actions of the picked file, or of the open folder while nothing is picked
'use client'

import { Fragment, useState, type ReactNode } from 'react'
import { FiArrowLeft, FiCopy, FiDownload, FiEdit2, FiFilm, FiFolder, FiTrash2 } from 'react-icons/fi'
import { fileKind, type FileEntry } from '@/lib/fileList'
import { formatBytes } from '@/lib/format'
import { useDateTimeFormat, useTranslation } from '@/lib/i18n'
import { Button, IconButton } from '@/components/ui/Button'
import { SubHeading } from '@/components/ui/Typography'
import { FilePreview } from '@/components/files/FilePreview'
import { RenameField } from '@/components/files/RenameField'

// Every action is left out where it does not apply, such as renaming and deletion outside of write mode
export function FileDetails({
  path,
  entry,
  onBack,
  onOpenFolder,
  onOpenTitle,
  onDownload,
  onCopyPath,
  onRenamed,
  onDelete,
}: {
  path: string
  entry: FileEntry
  onBack: () => void
  onOpenFolder?: () => void
  onOpenTitle?: () => void
  onDownload?: () => void
  onCopyPath: () => void
  onRenamed?: (path: string) => void
  onDelete?: () => void
}) {
  const { t, languageTag } = useTranslation()
  const { formatDateTime } = useDateTimeFormat()
  const [renaming, setRenaming] = useState(false)
  const kind = entry.is_dir ? 'other' : fileKind(entry.name)
  const facts: Array<[string, ReactNode]> = [
    [t('common.size'), entry.size ? formatBytes(entry.size, { locale: languageTag }) : ''],
    [t('fileBrowser.colModified'), entry.mod_time ? formatDateTime(entry.mod_time) : ''],
    [t('fileBrowser.colCreated'), entry.birth_time ? formatDateTime(entry.birth_time) : ''],
    [t('fileBrowser.colPermissions'), entry.mode],
    [t('fileBrowser.colOwner'), entry.owner ? [entry.owner, entry.group].filter(Boolean).join(':') : ''],
  ]
  const shown = facts.filter(([, value]) => value)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start gap-2">
        <IconButton size="sm" className="-ml-1.5 md:hidden" aria-label={t('common.back')} onClick={onBack}>
          <FiArrowLeft />
        </IconButton>
        {renaming && onRenamed ? (
          <RenameField path={path} name={entry.name} isDir={entry.is_dir} onCancel={() => setRenaming(false)} onRenamed={onRenamed} />
        ) : (
          <SubHeading className="min-w-0 break-words">{entry.name}</SubHeading>
        )}
      </div>
      {(kind === 'image' || kind === 'text') && <FilePreview path={path} name={entry.name} />}
      {shown.length > 0 && (
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5">
          {shown.map(([label, value]) => (
            <Fragment key={label}>
              <dt className="body-secondary">{label}</dt>
              <dd className="break-words text-sm tabular-nums">{value}</dd>
            </Fragment>
          ))}
        </dl>
      )}
      <div className="flex flex-col items-start gap-1 [&>button]:-ml-4 [&>button]:max-w-[calc(100%+1rem)] [&>button]:text-left">
        {onOpenFolder && <Button variant="ghost" onClick={onOpenFolder}><FiFolder />{t('fileBrowser.openFolder')}</Button>}
        {onOpenTitle && <Button variant="ghost" onClick={onOpenTitle}><FiFilm />{t('fileBrowser.openTitle', { title: entry.media_title ?? '' })}</Button>}
        {onDownload && <Button variant="ghost" onClick={onDownload}><FiDownload />{t('common.download')}</Button>}
        <Button variant="ghost" onClick={onCopyPath}><FiCopy />{t('fileBrowser.copyPath')}</Button>
        {onRenamed && !renaming && <Button variant="ghost" onClick={() => setRenaming(true)}><FiEdit2 />{t('common.rename')}</Button>}
        {onDelete && <Button variant="ghost" className="text-danger-300 hover:text-danger-300" onClick={onDelete}><FiTrash2 />{t('common.delete')}</Button>}
      </div>
    </div>
  )
}
