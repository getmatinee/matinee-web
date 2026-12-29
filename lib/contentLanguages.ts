// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// The languages a viewer can prefer for audio and subtitles
'use client'

import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { ADDITIONAL_LIBRARY_LANGUAGES, PINNED_LIBRARY_LANGUAGES } from '@/lib/libraryLanguages'
import { languageKey, languageName } from '@/lib/languageNames'

// The audio preference asking for whatever language a title was made in
export const ORIGINAL_AUDIO = 'original'

export interface LanguageOption {
  code: string
  label: string
  count?: number
}

interface LanguageCount {
  language: string
  count: number
}

function buildOptions(present: LanguageCount[]): LanguageOption[] {
  const seen = new Set<string>()
  const options: LanguageOption[] = []
  for (const entry of present) {
    const key = languageKey(entry.language)
    if (!key || seen.has(key)) continue
    seen.add(key)
    options.push({ code: entry.language, label: languageName(entry.language), count: entry.count })
  }
  const rest = [...PINNED_LIBRARY_LANGUAGES, ...ADDITIONAL_LIBRARY_LANGUAGES]
    .map((code) => code.split('-')[0])
    .filter((code) => {
      const key = languageKey(code)
      if (!key || seen.has(key)) return false
      seen.add(key)
      return true
    })
    .map((code) => ({ code, label: languageName(code) }))
    .sort((a, b) => a.label.localeCompare(b.label))
  return [...options, ...rest]
}

export function useContentLanguages(enabled: boolean): { audio: LanguageOption[]; subtitle: LanguageOption[]; loading: boolean } {
  const [state, setState] = useState<{ audio: LanguageOption[]; subtitle: LanguageOption[]; loading: boolean }>({
    audio: [],
    subtitle: [],
    loading: true,
  })
  const loaded = !state.loading

  useEffect(() => {
    if (!enabled || loaded) return
    let cancelled = false
    api
      .get('/media/languages')
      .then(({ data }) => {
        if (cancelled) return
        setState({
          audio: buildOptions(data?.audio ?? []),
          subtitle: buildOptions(data?.subtitle ?? []),
          loading: false,
        })
      })
      .catch(() => {
        if (!cancelled) setState({ audio: buildOptions([]), subtitle: buildOptions([]), loading: false })
      })
    return () => {
      cancelled = true
    }
  }, [enabled, loaded])

  return state
}
