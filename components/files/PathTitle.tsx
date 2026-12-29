// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Folder path as a dialog title, with an up button, a link per folder and a field to type a path
'use client'

import { Fragment, useState } from 'react'
import { FiArrowUp, FiEdit2 } from 'react-icons/fi'
import { cn } from '@/lib/cn'
import { useTranslation } from '@/lib/i18n'
import { IconButton } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'

// crumbs holds the folders from the root down, and onNavigate resolves false when the typed path leads nowhere
export function PathTitle({ crumbs, onCrumb, onNavigate }: { crumbs: string[]; onCrumb: (index: number) => void; onNavigate: (typed: string) => Promise<boolean> }) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState<string | null>(null)
  const [notFound, setNotFound] = useState(false)
  const last = crumbs.length - 1

  const close = () => {
    setDraft(null)
    setNotFound(false)
  }
  const submit = async () => {
    if (draft === null) return
    if (await onNavigate(draft)) close()
    else setNotFound(true)
  }

  if (draft !== null) {
    return (
      <form
        className="flex items-center gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <Input
          autoFocus
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value)
            setNotFound(false)
          }}
          onFocus={(e) => e.target.select()}
          onBlur={close}
          onKeyDown={(e) => {
            if (e.key !== 'Escape') return
            e.stopPropagation()
            close()
          }}
          aria-label={t('fileBrowser.pathHint')}
          aria-invalid={notFound}
          spellCheck={false}
          autoComplete="off"
          className="py-1.5 text-sm"
        />
        {notFound && <span className="shrink-0 text-sm text-danger-300">{t('fileBrowser.pathNotFound')}</span>}
      </form>
    )
  }

  return (
    <div className="flex items-center gap-2">
      <IconButton size="sm" onClick={() => onCrumb(last - 1)} disabled={last === 0} title={t('fileBrowser.up')}>
        <FiArrowUp />
      </IconButton>
      <h2 className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 text-lg leading-snug tracking-tight">
        {crumbs.map((crumb, i) => (
          <Fragment key={i}>
            {i > 0 && <span className="text-ink-30">/</span>}
            <button
              type="button"
              onClick={() => onCrumb(i)}
              aria-current={i === last ? 'location' : undefined}
              className={cn('min-w-0 break-words text-left', i === last ? 'font-semibold' : 'text-ink-60 hover:text-white')}
            >
              {crumb}
            </button>
          </Fragment>
        ))}
      </h2>
      <IconButton size="sm" onClick={() => setDraft(crumbs.join('/'))} title={t('fileBrowser.pathHint')}>
        <FiEdit2 />
      </IconButton>
    </div>
  )
}
