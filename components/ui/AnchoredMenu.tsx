// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Portalled dropdown positioned from its trigger rect, below or beside it and flipping upward near the viewport bottom
'use client'

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/cn'
import { useEscapeClose, useFocusTrap } from '@/components/ui/Dialog'

const ITEM_SELECTOR = '[role="menuitem"]:not([disabled])'

export default function AnchoredMenu({
  open,
  onClose,
  anchorRef,
  width = 240,
  align = 'right',
  menu = false,
  trapFocus = false,
  className = '',
  children,
}: {
  open: boolean
  onClose: () => void
  anchorRef: RefObject<HTMLElement | null>
  width?: number
  align?: 'left' | 'right' | 'center' | 'side'
  menu?: boolean
  trapFocus?: boolean
  className?: string
  children: ReactNode
}) {
  const menuRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ top?: number; bottom?: number; left: number } | null>(null)
  useEscapeClose(open, onClose)
  useFocusTrap(open && pos !== null && trapFocus, menuRef)

  useEffect(() => {
    if (!menu || !open || !pos) return
    menuRef.current?.querySelector<HTMLElement>(ITEM_SELECTOR)?.focus()
  }, [menu, open, pos])

  useEffect(() => {
    if (!menu || !open) return
    const anchor = anchorRef.current
    // Focus inside the removed menu falls to the body, a click elsewhere keeps its own target
    return () => {
      if (document.activeElement === document.body) anchor?.focus({ preventScroll: true })
    }
  }, [menu, open, anchorRef])

  const moveFocus = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!menu || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>(ITEM_SELECTOR) ?? [])
    if (items.length === 0) return
    e.preventDefault()
    const at = items.indexOf(document.activeElement as HTMLElement)
    const step = e.key === 'ArrowDown' ? 1 : -1
    items[(at + step + items.length) % items.length].focus()
  }

  useLayoutEffect(() => {
    if (!open) {
      setPos(null)
      return
    }
    const anchor = anchorRef.current
    if (!anchor || typeof window === 'undefined') return
    const rect = anchor.getBoundingClientRect()
    if (align === 'side') {
      const sideUp = rect.bottom > window.innerHeight - 180
      setPos({
        ...(sideUp ? { bottom: window.innerHeight - rect.bottom } : { top: Math.max(8, rect.top) }),
        left: Math.min(rect.right + 8, window.innerWidth - width - 8),
      })
      return
    }
    const openUp = rect.bottom > window.innerHeight - 260
    const left =
      align === 'left'
        ? Math.min(rect.left, window.innerWidth - width - 12)
        : align === 'center'
          ? Math.min(Math.max(8, rect.left + rect.width / 2 - width / 2), window.innerWidth - width - 8)
          : Math.min(Math.max(8, rect.right - width), window.innerWidth - width - 8)
    setPos({
      ...(openUp ? { bottom: window.innerHeight - rect.top + 8 } : { top: rect.bottom + 8 }),
      left,
    })
  }, [open, anchorRef, width, align])

  useEffect(() => {
    if (!open) return
    const startWidth = window.innerWidth
    const onResize = () => {
      if (window.innerWidth === startWidth && menuRef.current?.contains(document.activeElement)) return
      onClose()
    }
    const onScroll = (e: Event) => {
      if (e.target instanceof Node && menuRef.current?.contains(e.target)) return
      if (menuRef.current?.contains(document.activeElement)) return
      onClose()
    }
    const onClick = (e: MouseEvent) => {
      const target = e.target as Node
      if (anchorRef.current?.contains(target) || menuRef.current?.contains(target)) return
      onClose()
    }
    document.addEventListener('mousedown', onClick)
    window.addEventListener('resize', onResize)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      document.removeEventListener('mousedown', onClick)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [open, onClose, anchorRef])

  if (!open || !pos || typeof document === 'undefined') return null
  return createPortal(
    <div
      ref={menuRef}
      role={menu ? 'menu' : undefined}
      onKeyDown={moveFocus}
      style={{ position: 'fixed', top: pos.top, bottom: pos.bottom, left: pos.left, width }}
      className={cn('z-60 menu-float', className)}
    >
      {children}
    </div>,
    document.body,
  )
}
