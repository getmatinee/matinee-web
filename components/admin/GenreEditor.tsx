// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Genre list of the metadata editor. Fixed-list types toggle choices, others add any name with suggestions from their library

'use client'

import { useId, useState } from 'react'
import { FiX } from 'react-icons/fi'
import type { GenreOption } from '@/components/libraries/GenreSelect'
import { Button, IconButton } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { useTranslation } from '@/lib/i18n'

interface GenreEditorProps {
  value: string[]
  onChange: (next: string[]) => void
  choices: string[] | null
  suggestions: GenreOption[]
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

export default function GenreEditor({ value, onChange, choices, suggestions }: GenreEditorProps) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState('')
  const listId = useId()

  if (choices) {
    return (
      <div className="flex flex-wrap gap-2">
        {choices.map((choice) => {
          const selected = value.some((name) => sameName(name, choice))
          return (
            <Button
              key={choice}
              size="sm"
              variant={selected ? 'primary' : 'secondary'}
              aria-pressed={selected}
              onClick={() => onChange(selected ? value.filter((name) => !sameName(name, choice)) : [...value, choice])}
            >
              {choice}
            </Button>
          )
        })}
      </div>
    )
  }

  const add = () => {
    const typed = draft.trim()
    if (!typed) return
    // Library spellings win, so a typed name the library already uses keeps its stored form
    const name = suggestions.find((genre) => sameName(genre.name, typed))?.name ?? typed
    if (!value.some((existing) => sameName(existing, name))) onChange([...value, name])
    setDraft('')
  }

  return (
    <div className="space-y-2">
      {value.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {value.map((name) => (
            <span key={name} className="inline-flex items-center gap-0.5 rounded-control bg-fill-2 py-0.5 pl-2.5 pr-0.5 text-sm">
              {name}
              <IconButton
                size="sm"
                aria-label={t('metadataEditor.removeGenre', { name })}
                onClick={() => onChange(value.filter((existing) => existing !== name))}
              >
                <FiX className="w-3 h-3" />
              </IconButton>
            </span>
          ))}
        </div>
      )}
      <div className="flex gap-2">
        <Input
          list={listId}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              add()
            }
          }}
        />
        <datalist id={listId}>
          {suggestions
            .filter((genre) => !value.some((name) => sameName(name, genre.name)))
            .map((genre) => (
              <option key={genre.id} value={genre.name} />
            ))}
        </datalist>
        <Button size="md" onClick={add} disabled={!draft.trim()}>
          {t('common.add')}
        </Button>
      </div>
    </div>
  )
}
