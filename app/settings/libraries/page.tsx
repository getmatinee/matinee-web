// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Library management with scan actions, folder access and scheduled maintenance

'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { FiRefreshCw } from 'react-icons/fi'
import { api } from '@/lib/api'
import { getApiErrorMessage } from '@/lib/apiError'
import { useAuth } from '@/contexts/AuthContext'
import { useConfirm } from '@/contexts/ConfirmContext'
import { useDateTimeFormat, useTranslation } from '@/lib/i18n'
import { useToast } from '@/lib/useToast'
import { useLibraryJobEnd, useLibraryJobs, useScanRequest } from '@/lib/useLibraryJobs'
import { useDragReorder, type DragHandleProps, type DragRowProps } from '@/lib/useDragReorder'
import { libraryDetailPath } from '@/lib/mediaRoutes'
import { libraryTypeLabelKey } from '@/lib/mediaTypes'
import { fileProblemsLabel, lastScanLabel } from '@/lib/jobLabels'
import { languageNameIn } from '@/lib/languageNames'
import LibraryWizard from '@/components/libraries/LibraryWizard'
import LibrarySettingsModal from '@/components/libraries/LibrarySettingsModal'
import FileProblemsModal from '@/components/settings/FileProblemsModal'
import FileBrowser from '@/components/settings/FileBrowser'
import ScannerHelpModal from '@/components/settings/ScannerHelpModal'
import ChangeDetectionPanel from '@/components/settings/ChangeDetectionPanel'
import ScheduledJobsPanel from '@/components/settings/ScheduledJobsPanel'
import { SettingsSection } from '@/components/ui/Settings'
import { Button } from '@/components/ui/Button'
import { DragHandle } from '@/components/ui/DragHandle'
import { MoreMenu } from '@/components/ui/MoreMenu'
import { RetryAlert } from '@/components/ui/Alert'

// Owns its jobs-feed subscription, so scan progress re-renders the rows and never the page or an open settings modal
function LibraryRow({
  library,
  isAdmin,
  dragging,
  drag,
  handle,
  onScan,
  onScanned,
  onShowProblems,
  onEdit,
  onDelete,
}: {
  library: any
  isAdmin: boolean
  dragging: boolean
  drag: DragRowProps
  handle: DragHandleProps
  onScan: () => void
  onScanned: () => void
  onShowProblems: () => void
  onEdit: () => void
  onDelete: () => void
}) {
  const { t, languageTag } = useTranslation()
  const router = useRouter()
  const activeJobs = useLibraryJobs(isAdmin)
  const job = activeJobs[library.id]
  useLibraryJobEnd(library.id, onScanned)
  const { formatDateTime } = useDateTimeFormat()
  const folders = library.paths?.length ?? 0
  const problems = fileProblemsLabel(library.file_problems, t)
  const type = t(libraryTypeLabelKey(library.library_type))
  const caption = [
    type === library.name ? null : type,
    languageNameIn(library.language, languageTag) || library.language,
    folders === 1 ? t('common.folderCountOne') : folders > 1 ? t('common.folderCount', { count: String(folders) }) : null,
  ]
    .filter(Boolean)
    .join(', ')
  return (
    <div
      {...drag}
      className={`tile flex min-w-0 items-center gap-3 transition-opacity ${dragging ? 'opacity-50' : ''}`}
    >
      <DragHandle {...handle} />
      <div className="min-w-0 flex-1">
        <button type="button" onClick={onEdit} className="block max-w-full truncate text-left font-semibold hover:text-primary-300">
          {library.name}
        </button>
        <p className="caption truncate">{caption}</p>
        <p className={`caption ${job ? 'truncate' : library.last_scan?.status === 'failed' ? 'text-danger-300' : ''}`}>
          {job?.job_type === 'scan' ? job.current_item || t('libraryActivity.status.running') : lastScanLabel(library.last_scan, formatDateTime, t)}
        </p>
        {problems && (
          <button type="button" onClick={onShowProblems} className="caption text-left underline decoration-line-strong underline-offset-4 hover:text-primary-300">
            {problems}
          </button>
        )}
      </div>
      <span className="hidden sm:contents">
        <Button variant="ghost" size="sm" onClick={onScan} disabled={Boolean(job)}>
          {job?.job_type === 'scan' && <FiRefreshCw className="animate-spin" />}
          {t('libraryActions.scan')}
        </Button>
      </span>
      <MoreMenu
        size="sm"
        narrowActions={[{ label: t('libraryActions.scan'), onSelect: onScan }]}
        actions={[
          { label: t('libraryActions.view'), onSelect: () => router.push(libraryDetailPath(library.id)) },
          { label: t('common.edit'), onSelect: onEdit },
          ...(library.plugin_active ? [] : [{ label: t('common.delete'), tone: 'danger' as const, onSelect: onDelete }]),
        ]}
      />
    </div>
  )
}

export default function LibrariesSettingsPage() {
  const { user } = useAuth()
  const { t } = useTranslation()
  const confirm = useConfirm()
  const toast = useToast()
  const requestScan = useScanRequest()
  const [libraries, setLibraries] = useState<any[]>([])
  const [loadingLibraries, setLoadingLibraries] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [wizardOpen, setWizardOpen] = useState(false)
  const [fileBrowserOpen, setFileBrowserOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [settingsLibrary, setSettingsLibrary] = useState<any | null>(null)
  const [problemsLibrary, setProblemsLibrary] = useState<any | null>(null)
  const fetchingLibrariesRef = useRef(false)
  const drag = useDragReorder(
    libraries,
    (library) => library.id,
    setLibraries,
    (ordered) => {
      void (async () => {
        try {
          await api.put('/libraries/order', { library_ids: ordered.map((l) => l.id) })
          window.dispatchEvent(new CustomEvent('libraryChanged'))
        } catch (err) {
          toast.errorMessage(getApiErrorMessage(err, t('toast.librarySaveFailed'), t))
        }
      })()
    },
  )

  const fetchLibraries = async () => {
    if (fetchingLibrariesRef.current) return
    fetchingLibrariesRef.current = true
    try {
      const { data } = await api.get('/libraries')
      setLibraries(data || [])
      setLoadFailed(false)
    } catch {
      setLoadFailed(true)
    } finally {
      setLoadingLibraries(false)
      fetchingLibrariesRef.current = false
    }
  }

  useEffect(() => {
    if (!user?.is_admin) return
    fetchLibraries()
    const handleLibraryChange = () => fetchLibraries()
    window.addEventListener('libraryChanged', handleLibraryChange)
    return () => window.removeEventListener('libraryChanged', handleLibraryChange)
  }, [user?.is_admin])

  return (
    <>
      <SettingsSection
        plain
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" size="sm" className="min-h-11 sm:min-h-0" onClick={() => setWizardOpen(true)}>
              {t('home.addLibrary')}
            </Button>
            <Button variant="ghost" size="sm" className="min-h-11 sm:min-h-0" onClick={() => setFileBrowserOpen(true)}>
              {t('fileBrowser.title')}
            </Button>
            <Button variant="ghost" size="sm" className="min-h-11 sm:min-h-0" onClick={() => setHelpOpen(true)}>
              {t('scanner.matchingHelp')}
            </Button>
          </div>
        }
      >
        {loadingLibraries ? (
          <p className="body-secondary py-4">{t('common.loading')}</p>
        ) : loadFailed && libraries.length === 0 ? (
          <div className="py-4">
            <RetryAlert retryLabel={t('common.retry')} onRetry={() => void fetchLibraries()}>
              {t('libraryActions.loadFailed')}
            </RetryAlert>
          </div>
        ) : libraries.length === 0 ? (
          <p className="body-secondary py-4">{t('nav.noLibraries')}</p>
        ) : (
          libraries.map((library) => (
            <LibraryRow
              key={library.id}
              library={library}
              isAdmin={Boolean(user?.is_admin)}
              dragging={drag.draggingId === library.id}
              drag={drag.rowProps(library.id)}
              handle={drag.handleProps(library.id)}
              onScan={() => void requestScan(library.id)}
              onScanned={() => void fetchLibraries()}
              onShowProblems={() => setProblemsLibrary(library)}
              onEdit={() => setSettingsLibrary(library)}
              onDelete={async () => {
                if (await confirm({ title: t('libraryActions.deleteConfirm', { name: library.name }), message: t('libraryActions.deleteConfirmHint'), confirmLabel: t('libraryActions.delete'), tone: 'danger' })) {
                  try {
                    await api.delete(`/libraries/${library.id}`)
                  } catch (err) {
                    toast.errorMessage(getApiErrorMessage(err, t('toast.libraryDeleteFailed'), t))
                    return
                  }
                  fetchLibraries()
                  window.dispatchEvent(new CustomEvent('libraryChanged'))
                }
              }}
            />
          ))
        )}
      </SettingsSection>

      <ChangeDetectionPanel />

      <ScheduledJobsPanel />

      <FileBrowser open={fileBrowserOpen} onClose={() => setFileBrowserOpen(false)} />
      <ScannerHelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />

      <LibraryWizard open={wizardOpen} onClose={() => setWizardOpen(false)} onCreated={() => fetchLibraries()} />
      {problemsLibrary && <FileProblemsModal library={problemsLibrary} onClose={() => setProblemsLibrary(null)} />}
      <LibrarySettingsModal
        open={Boolean(settingsLibrary)}
        library={settingsLibrary}
        onClose={() => setSettingsLibrary(null)}
        onSaved={() => fetchLibraries()}
      />
    </>
  )
}
