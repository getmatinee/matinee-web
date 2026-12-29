// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Editor for a grouped book series that renames it across its books and pins its cover in the library grid

'use client'

import { useCallback, useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { getApiErrorMessage } from '@/lib/apiError'
import { useTranslation } from '@/lib/i18n'
import { useToast } from '@/lib/useToast'
import { Dialog } from '@/components/ui/Dialog'
import MediaCover from '@/components/media/MediaCover'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Field } from '@/components/ui/Typography'

interface BookSeriesEditModalProps {
  open: boolean
  onClose: () => void
  seriesName: string
  libraryId?: string
  onUpdated?: () => void
}

export default function BookSeriesEditModal({
  open,
  onClose,
  seriesName,
  libraryId,
  onUpdated,
}: BookSeriesEditModalProps) {
  const { t } = useTranslation()
  const toast = useToast()
  const [name, setName] = useState(seriesName)
  const [books, setBooks] = useState<any[]>([])
  const [selectedPoster, setSelectedPoster] = useState('')
  const [saving, setSaving] = useState(false)

  const loadBooks = useCallback(async () => {
    try {
      const params: Record<string, string> = { book_series: seriesName, sort: 'book_number', order: 'asc', limit: '200' }
      if (libraryId) params.library_id = libraryId
      const metaParams: Record<string, string> = { name: seriesName }
      if (libraryId) metaParams.library_id = libraryId
      const [{ data }, meta] = await Promise.all([
        api.get('/audiobooks', { params }),
        api.get('/audiobooks/series-meta', { params: metaParams }).catch(() => ({ data: {} })),
      ])
      setBooks(data?.media || [])
      setSelectedPoster(meta?.data?.poster_url || '')
    } catch {
      setBooks([])
    }
  }, [seriesName, libraryId])

  useEffect(() => {
    if (!open) return
    setName(seriesName)
    loadBooks()
  }, [open, seriesName, loadBooks])

  const save = async () => {
    if (!libraryId) return
    setSaving(true)
    try {
      await api.patch('/admin/book-series', {
        library_id: libraryId,
        name: seriesName,
        new_name: name,
        poster_url: selectedPoster,
      })
      toast.successMessage(t('mediaMetadata.metadataSaved'))
      onUpdated?.()
      onClose()
    } catch (err) {
      toast.errorMessage(getApiErrorMessage(err, t('common.saveFailed')))
    } finally {
      setSaving(false)
    }
  }

  const covers = books.filter((book) => book.poster_url)

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('bookSeries.editSeries')}
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" onClick={save} disabled={saving || !name.trim() || !libraryId}>
            {t('common.save')}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <Field label={t('audiobooks.series')}>
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <div>
          <p className="body-secondary mb-2">{t('metadataEditor.poster')}</p>
          <div className="grid grid-cols-4 sm:grid-cols-6 gap-3">
            <button
              type="button"
              onClick={() => setSelectedPoster('')}
              className={`aspect-square rounded-card border caption px-1 ${
                selectedPoster === '' ? 'border-primary-400 ring-2 ring-primary-edge-50' : 'border-line hover:border-line-strong'
              }`}
            >
              {t('bookSeries.autoCover')}
            </button>
            {covers.map((book) => (
              <button
                key={book.id}
                type="button"
                onClick={() => setSelectedPoster(book.poster_url)}
                title={book.title}
                className={`rounded-card overflow-hidden border ${
                  selectedPoster === book.poster_url
                    ? 'border-primary-400 ring-2 ring-primary-edge-50'
                    : 'border-transparent hover:border-line-strong'
                }`}
              >
                <MediaCover src={book.poster_url} alt={book.title} aspect="square" className="w-full" />
              </button>
            ))}
          </div>
        </div>
      </div>
    </Dialog>
  )
}
