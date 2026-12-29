// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Two-step wizard for creating a library that triggers the first scan on create

'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '@/lib/api'
import { getApiErrorMessage } from '@/lib/apiError'
import { requestLibraryScan } from '@/lib/libraryScan'
import { libraryTypeLabelKey } from '@/lib/mediaTypes'
import { useTranslation } from '@/lib/i18n'
import { useToast } from '@/lib/useToast'
import { Button } from '@/components/ui/Button'
import { RadioRow } from '@/components/ui/RadioRow'
import { Input, Select } from '@/components/ui/Input'
import { Dialog } from '@/components/ui/Dialog'
import { Field } from '@/components/ui/Typography'
import FolderFields from './FolderFields'
import {
  ADDITIONAL_LIBRARY_LANGUAGES,
  PINNED_LIBRARY_LANGUAGES,
  libraryLanguageFor,
} from '@/lib/libraryLanguages'
import { languageNameIn } from '@/lib/languageNames'

const libraryTypes = [
  { id: 'movie', descKey: 'libraryWizard.typeDesc.movie' },
  { id: 'documentary', descKey: 'libraryWizard.typeDesc.documentary' },
  { id: 'tv', descKey: 'libraryWizard.typeDesc.tv' },
  { id: 'music', descKey: 'libraryWizard.typeDesc.music' },
  { id: 'audiobooks', descKey: 'libraryWizard.typeDesc.audiobooks' },
  { id: 'other', descKey: 'libraryWizard.typeDesc.other' },
]

const STEP_KEYS = [
  'libraryWizard.stepChooseType',
  'libraryWizard.stepNameFolders',
] as const

interface LibraryWizardProps {
  open: boolean
  onClose: () => void
  onCreated: () => void
}

export default function LibraryWizard({ open, onClose, onCreated }: LibraryWizardProps) {
  const { t, languageTag } = useTranslation()
  const toast = useToast()
  const [step, setStep] = useState(0)
  const [loading, setLoading] = useState(false)
  const emptyForm = useCallback(
    () => ({ library_type: 'movie', name: t(libraryTypeLabelKey('movie')), language: libraryLanguageFor(languageTag), paths: [''] }),
    [t, languageTag],
  )
  const [form, setForm] = useState(emptyForm)

  useEffect(() => {
    if (open) {
      setForm(emptyForm())
      setStep(0)
    }
  }, [open, emptyForm])

  const pinnedLanguageOptions = useMemo(
    () => PINNED_LIBRARY_LANGUAGES.map((code) => ({ code, label: languageNameIn(code, languageTag) })),
    [languageTag],
  )

  const otherLanguageOptions = useMemo(() => {
    return ADDITIONAL_LIBRARY_LANGUAGES
      .filter((code) => !PINNED_LIBRARY_LANGUAGES.includes(code))
      .map((code) => ({
        code,
        label: languageNameIn(code, languageTag),
      }))
      .sort((a, b) => a.label.localeCompare(b.label, languageTag))
  }, [languageTag])

  const nextStep = () => setStep((prev) => Math.min(prev + 1, 1))
  const prevStep = () => setStep((prev) => Math.max(prev - 1, 0))

  // The name follows the type until somebody writes one of their own
  const chooseType = (type: string) =>
    setForm((prev) => ({ ...prev, library_type: type, name: prev.name === t(libraryTypeLabelKey(prev.library_type)) ? t(libraryTypeLabelKey(type)) : prev.name }))

  const filledPaths = form.paths.filter((path) => path.trim().length > 0)

  const handleSubmit = async () => {
    setLoading(true)
    try {
      const payload = { ...form, paths: filledPaths }
      const response = await api.post('/libraries', payload)
      toast.success('toast.libraryCreated')

      try {
        await requestLibraryScan(response.data.id)
        toast.info('toast.libraryScanStarted')
      } catch {
        toast.warning('toast.libraryScanFailed')
      }

      window.dispatchEvent(new CustomEvent('libraryChanged'))
      onCreated()
      onClose()
      setStep(0)
      setForm(emptyForm())
    } catch (err) {
      toast.errorMessage(getApiErrorMessage(err, t('toast.librarySaveFailed'), t))
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="md"
      title={t('home.addLibrary')}
      footer={
        <>
          <Button variant="secondary" className="mr-auto" onClick={step === 0 ? onClose : prevStep}>
            {step === 0 ? t('common.cancel') : t('common.back')}
          </Button>
          {step < 1 ? (
            <Button variant="primary" onClick={nextStep}>
              {t('register.continue')}
            </Button>
          ) : (
            <Button variant="primary" onClick={handleSubmit} loading={loading} disabled={filledPaths.length === 0 || !form.name.trim()}>
              {loading ? t('libraryWizard.creating') : t('home.addLibrary')}
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-6">
        <ol className="flex flex-wrap items-baseline gap-x-6 gap-y-1 text-sm font-medium">
          {STEP_KEYS.map((stepKey, index) => (
            <li key={stepKey}>
              <button
                type="button"
                onClick={() => setStep(index)}
                aria-current={step === index ? 'step' : undefined}
                className={`flex items-baseline gap-2 transition-colors ${
                  step === index ? 'text-primary-300' : 'text-ink-50 hover:text-white'
                }`}
              >
                <span className="tabular-nums">{index + 1}</span>
                {t(stepKey)}
              </button>
            </li>
          ))}
        </ol>

        {step === 0 && (
          <div role="radiogroup" aria-label={t(STEP_KEYS[0])} className="divide-y divide-line-subtle">
            {libraryTypes.map((type) => (
              <RadioRow
                key={type.id}
                name="library-type"
                checked={form.library_type === type.id}
                onChange={() => chooseType(type.id)}
                title={t(libraryTypeLabelKey(type.id))}
                hint={t(type.descKey)}
              />
            ))}
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <Field label={t('libraryWizard.libraryName')}>
              <Input
                type="text"
                value={form.name}
                onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                placeholder={t('libraryWizard.libraryNamePlaceholder')}
              />
            </Field>
            <Field label={t('common.language')}>
              <Select
                value={form.language}
                onChange={(e) => setForm((prev) => ({ ...prev, language: e.target.value }))}
              >
                <optgroup label={t('libraryWizard.pinnedLanguages')}>
                  {pinnedLanguageOptions.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.label}
                    </option>
                  ))}
                </optgroup>
                <optgroup label={t('libraryWizard.allLanguages')}>
                  {otherLanguageOptions.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.label}
                    </option>
                  ))}
                </optgroup>
              </Select>
            </Field>
            <Field as="div" label={t('libraryWizard.stepContentFolders')}>
              <FolderFields paths={form.paths} onChange={(paths) => setForm((prev) => ({ ...prev, paths }))} />
            </Field>
          </div>
        )}
      </div>
    </Dialog>
  )
}
