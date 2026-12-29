// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Shared overlay dialog, top-anchored over the blurred app and full screen on a phone, with Escape, back and a focus trap
'use client'

import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { FiX } from 'react-icons/fi'
import { cn } from '@/lib/cn'
import { SectionHeading } from '@/components/ui/Typography'
import { IconButton } from '@/components/ui/Button'
import { useBackHandler } from '@/lib/native/backHandler'
import { useTranslation } from '@/lib/i18n'

const SIZES = {
  sm: 'max-w-sm',
  md: 'max-w-2xl',
  lg: 'max-w-4xl',
  xl: 'max-w-6xl',
  full: 'sm:max-w-[95vw]',
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

const escapeStack: Array<() => void> = []

function handleEscapeKey(event: KeyboardEvent) {
  if (event.key !== 'Escape' || escapeStack.length === 0) return
  event.stopPropagation()
  escapeStack[escapeStack.length - 1]()
}

// Escape closes the most recently opened overlay only, so a dialog over a sheet closes first
export function useEscapeClose(open: boolean, onClose: () => void) {
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  useEffect(() => {
    if (!open) return
    const close = () => onCloseRef.current()
    escapeStack.push(close)
    if (escapeStack.length === 1) window.addEventListener('keydown', handleEscapeKey)
    return () => {
      const index = escapeStack.indexOf(close)
      if (index >= 0) escapeStack.splice(index, 1)
      if (escapeStack.length === 0) window.removeEventListener('keydown', handleEscapeKey)
    }
  }, [open])
}

function focusableIn(panel: HTMLElement): HTMLElement[] {
  return Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => el.offsetParent !== null || el === document.activeElement,
  )
}

// Hands focus back to the opener on close. A surface with its own keys starts on the panel, since Enter on a focused first control would press it
export function useFocusTrap(open: boolean, panelRef: { current: HTMLElement | null }, start: 'first' | 'panel' = 'first') {
  useEffect(() => {
    if (!open) return
    const opener = document.activeElement as HTMLElement | null
    const panel = panelRef.current
    if (!panel) return
    const initial = start === 'first' ? focusableIn(panel) : []
    ;(initial[0] ?? panel).focus({ preventScroll: true })

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return
      const items = focusableIn(panel)
      if (items.length === 0) {
        event.preventDefault()
        panel.focus()
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement
      if (event.shiftKey && (active === first || active === panel || !panel.contains(active))) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && (active === last || !panel.contains(active))) {
        event.preventDefault()
        first.focus()
      }
    }
    panel.addEventListener('keydown', onKeyDown)
    return () => {
      panel.removeEventListener('keydown', onKeyDown)
      if (opener && document.contains(opener)) opener.focus({ preventScroll: true })
    }
  }, [open, panelRef, start])
}

// Header and footer draw their rule only while content actually passes under them
function useScrollEdges(open: boolean, bodyRef: { current: HTMLElement | null }) {
  const [edges, setEdges] = useState({ above: false, below: false })
  useEffect(() => {
    const body = bodyRef.current
    if (!open || !body) return
    const measure = () => {
      const above = body.scrollTop > 0
      const below = body.scrollTop + body.clientHeight < body.scrollHeight - 1
      setEdges((prev) => (prev.above === above && prev.below === below ? prev : { above, below }))
    }
    measure()
    body.addEventListener('scroll', measure, { passive: true })
    const observer = new ResizeObserver(measure)
    observer.observe(body)
    if (body.firstElementChild) observer.observe(body.firstElementChild)
    return () => {
      body.removeEventListener('scroll', measure)
      observer.disconnect()
    }
  }, [open, bodyRef])
  return edges
}

// Questions have no close button, because one of the two answers does the same. Titles that are not plain text need a label
export function Dialog({
  open,
  onClose,
  onBack,
  title,
  subtitle,
  size = 'lg',
  closeLabel,
  headerActions,
  footer,
  flush = false,
  compact = false,
  question = false,
  label,
  backdropCloses = true,
  children,
  className = '',
}: {
  open: boolean
  onClose: () => void
  onBack?: () => void
  title?: ReactNode
  subtitle?: ReactNode
  size?: keyof typeof SIZES
  closeLabel?: string
  headerActions?: ReactNode
  footer?: ReactNode
  flush?: boolean
  compact?: boolean
  question?: boolean
  label?: string
  backdropCloses?: boolean
  children?: ReactNode
  className?: string
}) {
  const { t } = useTranslation()
  useBackHandler(open, onBack ?? onClose)
  const panelRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  useFocusTrap(open, panelRef)
  useEscapeClose(open, onClose)
  const edges = useScrollEdges(open, bodyRef)

  if (!open || typeof document === 'undefined') return null

  return createPortal(
    <div className={cn('fixed inset-0 z-50 flex justify-center', compact ? 'items-center dialog-compact-frame' : 'items-start dialog-frame')} style={{ marginTop: 0 }}>
      <div className="fixed inset-0 bg-scrim-80" onClick={backdropCloses ? onClose : undefined} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal
        aria-label={label ?? (typeof title === 'string' ? title : undefined)}
        tabIndex={-1}
        className={cn(
          'relative w-full flex flex-col bg-surface overflow-hidden outline-none transform-gpu',
          question || compact ? 'max-h-full rounded-control border border-line shadow-2xl' : 'dialog-panel sm:rounded-control sm:border sm:border-line sm:shadow-2xl',
          SIZES[size],
          className,
        )}
      >
        {title && (
          <div
            className={cn(
              'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-4 sm:px-6 sm:py-5 border-b shrink-0 transition-colors',
              edges.above ? 'border-line' : 'border-transparent',
            )}
          >
            {label ? <div className="min-w-0">{title}</div> : <SectionHeading className="min-w-0 break-words">{title}</SectionHeading>}
            <div className="flex items-center gap-3 shrink-0">
              {headerActions}
              {!question && (
                <IconButton onClick={onClose} aria-label={closeLabel ?? t('common.close')}>
                  <FiX />
                </IconButton>
              )}
            </div>
            {subtitle && <p className="col-span-2 body-secondary">{subtitle}</p>}
          </div>
        )}
        {(children || !question) && (
          <div ref={bodyRef} className={cn('min-h-0 flex-1 overflow-y-auto overscroll-contain', !flush && 'px-4 py-4 sm:px-6 sm:py-5', !flush && title ? 'pt-1 sm:pt-1' : '')}>
            {children}
          </div>
        )}
        {footer && (
          <div
            className={cn(
              'flex flex-wrap items-center justify-end gap-3 px-4 py-3 sm:px-6 sm:py-4 border-t shrink-0 transition-colors',
              edges.below ? 'border-line' : 'border-transparent',
            )}
          >
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}
