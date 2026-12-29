// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Drag and drop for a manually ordered list, with the order following the pointer and one save when the entry is dropped

'use client'

import { useRef, useState, type DragEvent, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { edgeScroll, startDrag, type DragOrder } from '@/lib/dragOrder'
import { moveItem } from '@/lib/reorder'

export interface DragRowProps {
  'data-drag-id': string
  draggable: true
  onDragStart: (event: DragEvent) => void
  onDragOver: (event: DragEvent) => void
  onDragEnd: () => void
}

export interface DragHandleProps {
  onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void
}

interface DragReorder {
  draggingId: string | null
  rowProps: (id: string) => DragRowProps
  handleProps: (id: string) => DragHandleProps
}

const KEY_STEPS: Record<string, -1 | 1> = { ArrowUp: -1, ArrowDown: 1 }
const TOUCH_SLOP_PX = 8

function scrollAreaOf(element: HTMLElement): HTMLElement | null {
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    if (parent.scrollHeight > parent.clientHeight && /auto|scroll/.test(getComputedStyle(parent).overflowY)) return parent
  }
  return null
}

// onPreview takes the order while the entry is dragged, and onDrop takes the final one, only when it differs from the first
export function useDragReorder<T>(items: T[], idOf: (item: T) => string, onPreview: (next: T[]) => void, onDrop: (next: T[]) => void): DragReorder {
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const latest = useRef(items)
  const drag = useRef<DragOrder | null>(null)
  const touching = useRef(false)
  latest.current = items

  const ids = () => latest.current.map(idOf)

  const start = (id: string) => {
    drag.current = startDrag(id, ids())
    setDraggingId(id)
  }

  const moveTo = (id: string, to: number) => {
    const from = ids().indexOf(id)
    if (from < 0 || to < 0 || to >= latest.current.length || from === to) return false
    latest.current = moveItem(latest.current, from, to)
    onPreview(latest.current)
    return true
  }

  const passOver = (id: string, overId: string | undefined) => moveTo(id, drag.current?.placeOver(ids(), overId) ?? -1)

  const drop = () => {
    setDraggingId(null)
    if (drag.current?.isNew(ids())) onDrop(latest.current)
    drag.current = null
  }

  return {
    draggingId,
    rowProps: (id) => ({
      'data-drag-id': id,
      draggable: true,
      onDragStart: (event) => {
        if (touching.current) event.preventDefault()
        else start(id)
      },
      onDragOver: (event) => {
        event.preventDefault()
        if (draggingId) passOver(draggingId, id)
      },
      onDragEnd: () => {
        if (draggingId) drop()
      },
    }),
    handleProps: (id) => ({
      // The row changes its place in the document while it is dragged, which ends a pointer capture, so the document listens
      onPointerDown: (event) => {
        if (event.pointerType === 'mouse' || touching.current) return
        const handle = event.currentTarget
        const { pointerId, clientY: startY } = event
        const scrollArea = scrollAreaOf(handle)
        const listening = new AbortController()
        const { signal } = listening
        let y = startY
        const follow = () => {
          const { left, width } = handle.getBoundingClientRect()
          passOver(id, document.elementFromPoint(left + width / 2, y)?.closest<HTMLElement>('[data-drag-id]')?.dataset.dragId)
        }
        // Runs every frame, because a finger resting at the edge sends no more moves
        const scrollAtEdge = () => {
          if (signal.aborted) return
          requestAnimationFrame(scrollAtEdge)
          if (!scrollArea || Math.abs(y - startY) < TOUCH_SLOP_PX) return
          const { top, bottom } = scrollArea.getBoundingClientRect()
          const step = edgeScroll(y, top, bottom)
          const place = ids().indexOf(id)
          if (step === 0 || place === (step > 0 ? latest.current.length - 1 : 0)) return
          scrollArea.scrollTop += step
          follow()
        }
        const finish = (ended: PointerEvent) => {
          if (ended.pointerId !== pointerId) return
          listening.abort()
          touching.current = false
          drop()
        }
        touching.current = true
        start(id)
        requestAnimationFrame(scrollAtEdge)
        document.addEventListener(
          'pointermove',
          (moved) => {
            if (moved.pointerId !== pointerId) return
            y = moved.clientY
            follow()
          },
          { signal },
        )
        document.addEventListener('pointerup', finish, { signal })
        document.addEventListener('pointercancel', finish, { signal })
      },
      onKeyDown: (event) => {
        const step = KEY_STEPS[event.key]
        if (!step) return
        event.preventDefault()
        const handle = event.currentTarget
        if (event.repeat || !moveTo(id, ids().indexOf(id) + step)) return
        onDrop(latest.current)
        requestAnimationFrame(() => {
          handle.focus({ preventScroll: true })
          handle.scrollIntoView({ block: 'nearest' })
        })
      },
    }),
  }
}
