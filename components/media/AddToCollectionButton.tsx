// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Dropdown trigger that toggles the current item in and out of a user collection, optimistically and with inline create

'use client'

import { ReactNode, RefObject, useEffect, useRef, useState } from 'react'
import { FiCheck, FiPlus } from 'react-icons/fi'
import { IconButton } from '@/components/ui/Button'
import { MenuItem } from '@/components/ui/MenuItem'
import { Input } from '@/components/ui/Input'
import AnchoredMenu from '@/components/ui/AnchoredMenu'
import { useToast } from '@/lib/useToast'

export interface CollectionEntry {
  id: string
  name: string
  contains: boolean
}

interface AddToCollectionButtonProps {
  fetchEntries: () => Promise<CollectionEntry[]>
  addItem: (entryId: string) => Promise<unknown>
  removeItem: (entryId: string) => Promise<unknown>
  createEntry: (name: string) => Promise<{ id: string; name: string }>
  onMembershipChange?: (entries: CollectionEntry[]) => void
  trigger: (props: {
    ref: RefObject<HTMLButtonElement | null>
    onClick: () => void
    inAny: boolean
  }) => ReactNode
  inAny?: boolean
  labels: {
    empty: string
    placeholder: string
    added: (name: string) => string
    updateFailed: string
    createFailed: string
    createTitle?: string
  }
  menuWidth: number
  menuAlign?: 'left' | 'right'
  trapFocus?: boolean
  listMaxHeightClass: string
  open?: boolean
  onOpenChange?: (open: boolean) => void
  fallbackAnchorRef?: RefObject<HTMLElement | null>
}

export default function AddToCollectionButton({
  fetchEntries,
  addItem,
  removeItem,
  createEntry,
  onMembershipChange,
  trigger,
  inAny,
  labels,
  menuWidth,
  menuAlign,
  trapFocus,
  listMaxHeightClass,
  open: controlledOpen,
  onOpenChange,
  fallbackAnchorRef,
}: AddToCollectionButtonProps) {
  const toast = useToast()
  const [ownOpen, setOwnOpen] = useState(false)
  const open = controlledOpen ?? ownOpen
  const setOpen = (next: boolean) => (onOpenChange ? onOpenChange(next) : setOwnOpen(next))
  const [entries, setEntries] = useState<CollectionEntry[]>([])
  const [newName, setNewName] = useState('')
  const buttonRef = useRef<HTMLButtonElement>(null)
  const fetchRef = useRef(fetchEntries)
  fetchRef.current = fetchEntries

  const inAnyEntry = inAny ?? entries.some((e) => e.contains)
  // Hidden triggers have no box to hang the dropdown from
  const anchorRef = !buttonRef.current?.offsetParent && fallbackAnchorRef ? fallbackAnchorRef : buttonRef

  useEffect(() => {
    if (!open) return
    let alive = true
    fetchRef
      .current()
      .then((next) => alive && setEntries(next))
      .catch(() => alive && setEntries([]))
    return () => {
      alive = false
    }
  }, [open])

  const applyContains = (entryId: string, contains: boolean) => {
    const next = entries.map((e) => (e.id === entryId ? { ...e, contains } : e))
    setEntries(next)
    onMembershipChange?.(next)
  }

  const toggleMembership = async (entry: CollectionEntry) => {
    try {
      if (entry.contains) {
        await removeItem(entry.id)
        applyContains(entry.id, false)
      } else {
        await addItem(entry.id)
        applyContains(entry.id, true)
        toast.successMessage(labels.added(entry.name))
      }
    } catch {
      toast.errorMessage(labels.updateFailed)
    }
  }

  const createAndAdd = async () => {
    if (!newName.trim()) return
    try {
      const created = await createEntry(newName.trim())
      setNewName('')
      const next = [...entries, { id: created.id, name: created.name, contains: true }]
      setEntries(next)
      onMembershipChange?.(next)
      toast.successMessage(labels.added(created.name))
    } catch {
      toast.errorMessage(labels.createFailed)
    }
  }

  return (
    <>
      {trigger({ ref: buttonRef, onClick: () => setOpen(!open), inAny: inAnyEntry })}
      <AnchoredMenu open={open} onClose={() => setOpen(false)} anchorRef={anchorRef} width={menuWidth} align={menuAlign} trapFocus={trapFocus}>
        <div className={`${listMaxHeightClass} overflow-y-auto`}>
          {entries.length === 0 && <p className="caption px-4 py-2">{labels.empty}</p>}
          {entries.map((entry) => (
            <MenuItem
              key={entry.id}
              onClick={() => toggleMembership(entry)}
              className="flex items-center justify-between gap-2"
            >
              <span className="truncate">{entry.name}</span>
              {entry.contains && <FiCheck className="text-primary-300 shrink-0" />}
            </MenuItem>
          ))}
        </div>
        <div className="flex gap-1 border-t border-line p-2 mt-1">
          <Input
            fullWidth={false}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && createAndAdd()}
            placeholder={labels.placeholder}
            className="flex-1 min-w-0 text-sm"
          />
          <IconButton variant="primary" size="sm" onClick={createAndAdd} title={labels.createTitle}>
            <FiPlus />
          </IconButton>
        </div>
      </AnchoredMenu>
    </>
  )
}
