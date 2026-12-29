// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Lists the files of one library that need a person, with what to do about each kind
'use client'

import { useCallback, useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { problemFolders, type FileProblem, type FileProblemKind } from '@/lib/fileProblems'
import { useTranslation } from '@/lib/i18n'
import { RetryAlert } from '@/components/ui/Alert'
import { Dialog } from '@/components/ui/Dialog'
import { EmptyState } from '@/components/ui/EmptyState'
import { SectionHeader } from '@/components/ui/Typography'

const GROUPS: Array<{ kind: FileProblemKind; title: string; hint: string }> = [
  { kind: 'unreadable', title: 'fileProblems.unreadableTitle', hint: 'fileProblems.unreadableHint' },
  { kind: 'duplicate', title: 'fileProblems.duplicatesTitle', hint: 'fileProblems.duplicatesHint' },
  { kind: 'unnumbered', title: 'fileProblems.unnumberedTitle', hint: 'fileProblems.unnumberedHint' },
]

export default function FileProblemsModal({ library, onClose }: { library: { id: string; name: string }; onClose: () => void }) {
  const { t } = useTranslation()
  const [problems, setProblems] = useState<FileProblem[] | null>(null)
  const [failed, setFailed] = useState(false)

  const load = useCallback(async () => {
    setFailed(false)
    try {
      const { data } = await api.get(`/libraries/${library.id}/file-problems`, { noCache: true })
      setProblems(data.files)
    } catch {
      setFailed(true)
    }
  }, [library.id])

  useEffect(() => {
    void load()
  }, [load])

  return (
    <Dialog open onClose={onClose} title={t('fileProblems.title')} subtitle={library.name} size="lg">
      {failed ? (
        <RetryAlert retryLabel={t('common.retry')} onRetry={() => void load()}>
          {t('fileProblems.loadFailed')}
        </RetryAlert>
      ) : problems === null ? (
        <p className="body-secondary">{t('common.loading')}</p>
      ) : problems.length === 0 ? (
        <EmptyState>{t('fileProblems.empty')}</EmptyState>
      ) : (
        <div className="space-y-8">
          {GROUPS.map(({ kind, title, hint }) => {
            const folders = problemFolders(problems, kind)
            if (folders.length === 0) return null
            return (
              <section key={kind}>
                <SectionHeader headingAs="h3" title={t(title)} subtitle={t(hint)} />
                <div className="mt-3 divide-y divide-line-subtle border-y border-line-subtle">
                  {folders.map(({ folder, files }) => (
                    <div key={folder} className="py-3">
                      {folder && <p className="caption break-words">{folder}</p>}
                      <ul className="mt-1 space-y-2">
                        {files.map((file) => (
                          <li key={file.name} className="text-sm break-words">
                            {file.name}
                            {file.plays && <p className="caption">{t('fileProblems.plays', { name: file.plays })}</p>}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </section>
            )
          })}
        </div>
      )}
    </Dialog>
  )
}
