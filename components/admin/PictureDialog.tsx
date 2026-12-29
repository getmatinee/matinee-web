// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Replaces or removes the poster or the backdrop of a title

'use client'

import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { getApiErrorMessage } from '@/lib/apiError'
import { useTranslation } from '@/lib/i18n'
import { useToast } from '@/lib/useToast'
import { useConfirm } from '@/contexts/ConfirmContext'
import { ImageCandidatePicker, type ImageCandidate } from '@/components/admin/ImageCandidatePicker'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'

export type PictureType = 'poster' | 'backdrop'

export function PictureDialog({
  mediaId,
  type,
  square,
  removable,
  needsMatch,
  onClose,
  onChanged,
}: {
  mediaId: string
  type: PictureType
  square: boolean
  removable: boolean
  needsMatch: boolean
  onClose: () => void
  onChanged: (warnings: string[]) => void
}) {
  const { t } = useTranslation()
  const confirm = useConfirm()
  const toast = useToast()
  const [images, setImages] = useState<ImageCandidate[] | null>(null)
  const [error, setError] = useState('')
  const [applying, setApplying] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    api
      .get(`/admin/media/${mediaId}/images`, { params: { type } })
      .then(({ data }) => alive && setImages(data.images || []))
      .catch((err) => {
        if (!alive) return
        setImages([])
        if (!needsMatch) setError(getApiErrorMessage(err, t('metadataEditor.imagesLoadFailed')))
      })
    return () => { alive = false }
  }, [mediaId, type, needsMatch, t])

  const apply = async (url: string) => {
    setApplying(url)
    try {
      const { data } = await api.post(`/admin/media/${mediaId}/images`, { type, image_url: url })
      const warnings: string[] = data?.warnings || []
      if (warnings.length > 0) toast.warningMessage(t('mediaMetadata.imageWarningMsg', { warning: warnings[0] }))
      else toast.success('metadataEditor.imageApplied')
      onChanged(warnings)
    } catch (err) {
      toast.errorMessage(getApiErrorMessage(err, t('metadataEditor.imageFailed')))
      setApplying(null)
    }
  }

  const remove = async () => {
    if (!(await confirm({ title: t('mediaMetadata.removeImageConfirm'), message: t('mediaMetadata.removeImageConfirmHint'), confirmLabel: t('common.remove'), tone: 'danger' }))) return
    try {
      await api.delete(`/admin/media/${mediaId}/images`, { params: { type } })
      toast.success('mediaMetadata.imageRemoved')
      onChanged([])
    } catch (err) {
      toast.errorMessage(getApiErrorMessage(err, t('common.saveFailed')))
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={t(type === 'poster' ? 'metadataEditor.poster' : 'metadataEditor.backdrop')}
      headerActions={removable && <Button size="sm" variant="danger" onClick={() => void remove()}>{t('mediaMetadata.removeImage')}</Button>}
    >
      <ImageCandidatePicker
        images={images ?? []}
        aspect={type === 'backdrop' ? 'video' : square ? 'square' : 'poster'}
        applying={applying}
        loading={images === null}
        error={error || undefined}
        emptyText={t(needsMatch ? 'metadataEditor.imagesNeedMatch' : 'metadataEditor.noImages')}
        onApply={(url) => void apply(url)}
      />
    </Dialog>
  )
}
