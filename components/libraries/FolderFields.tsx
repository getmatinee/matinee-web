// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Rows of library folders, each typed or picked from the server

'use client'

import { useState } from 'react'
import { FiTrash2 } from 'react-icons/fi'
import { useTranslation } from '@/lib/i18n'
import { Button, IconButton } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import DirectoryPickerModal from './DirectoryPickerModal'

export default function FolderFields({ paths, onChange }: { paths: string[]; onChange: (paths: string[]) => void }) {
  const { t } = useTranslation()
  const [picking, setPicking] = useState<number | null>(null)
  const replace = (index: number, value: string) => onChange(paths.map((path, i) => (i === index ? value : path)))

  return (
    <div className="space-y-3">
      {paths.map((path, index) => (
        <div key={index} className="flex items-stretch gap-2">
          <Input
            value={path}
            onChange={(e) => replace(index, e.target.value)}
            placeholder={t('libraryWizard.folderPlaceholder')}
            className="min-w-0 flex-1"
          />
          <Button variant="secondary" className="shrink-0" onClick={() => setPicking(index)}>
            {t('common.browse')}
          </Button>
          {paths.length > 1 && (
            <IconButton variant="danger" onClick={() => onChange(paths.filter((_, i) => i !== index))} aria-label={t('common.remove')}>
              <FiTrash2 />
            </IconButton>
          )}
        </div>
      ))}
      <Button variant="ghost" size="sm" onClick={() => onChange([...paths, ''])}>
        {t('libraryWizard.addFolder')}
      </Button>
      <DirectoryPickerModal
        open={picking !== null}
        initialPath={(picking !== null && paths[picking]) || '/'}
        onClose={() => setPicking(null)}
        onSelect={(path) => {
          if (picking !== null) replace(picking, path)
        }}
      />
    </div>
  )
}
