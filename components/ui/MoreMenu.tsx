// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// The "More" button of a page's action row with its menu of the rarer actions
'use client'

import { useRef, useState, type RefObject } from 'react'
import { FiChevronDown, FiMoreHorizontal } from 'react-icons/fi'
import AnchoredMenu from '@/components/ui/AnchoredMenu'
import { Button, IconButton, type ButtonProps } from '@/components/ui/Button'
import { MenuItem, type MenuItemProps } from '@/components/ui/MenuItem'
import { useTranslation } from '@/lib/i18n'

export interface MoreMenuAction {
  label: string
  onSelect: () => void
  tone?: MenuItemProps['tone']
}

type Width = 'wide' | 'narrow'

function Trigger({
  actions,
  size,
  icon,
  open,
  triggerRef,
  onToggle,
}: {
  actions: MoreMenuAction[]
  size: ButtonProps['size']
  icon: boolean
  open: boolean
  triggerRef: RefObject<HTMLButtonElement | null>
  onToggle: () => void
}) {
  const { t } = useTranslation()
  if (actions.length === 0) return null
  if (icon && actions.length > 1) {
    return (
      <IconButton
        ref={triggerRef}
        aria-label={t('common.moreActions')}
        title={t('common.moreActions')}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={onToggle}
      >
        <FiMoreHorizontal className="size-5" />
      </IconButton>
    )
  }
  if (actions.length === 1) {
    const [action] = actions
    return (
      <Button variant={action.tone === 'danger' ? 'danger' : 'ghost'} size={size} onClick={action.onSelect}>
        {action.label}
      </Button>
    )
  }
  return (
    <Button ref={triggerRef} variant="ghost" size={size} aria-haspopup="menu" aria-expanded={open} onClick={onToggle}>
      {t('common.moreActions')}
      <FiChevronDown />
    </Button>
  )
}

export function MoreMenu({
  actions,
  narrowActions = [],
  size = 'md',
  iconTrigger = false,
}: {
  actions: MoreMenuAction[]
  narrowActions?: MoreMenuAction[]
  size?: ButtonProps['size']
  iconTrigger?: boolean
}) {
  const [openFrom, setOpenFrom] = useState<Width | null>(null)
  const wideRef = useRef<HTMLButtonElement>(null)
  const narrowRef = useRef<HTMLButtonElement>(null)
  const narrowItems = [...narrowActions, ...actions]
  const items = openFrom === 'narrow' ? narrowItems : actions
  const toggle = (from: Width) => setOpenFrom((current) => (current === from ? null : from))

  return (
    <>
      {narrowActions.length === 0 ? (
        <Trigger actions={actions} size={size} icon={iconTrigger} open={openFrom === 'wide'} triggerRef={wideRef} onToggle={() => toggle('wide')} />
      ) : (
        <>
          <span className="hidden sm:contents">
            <Trigger actions={actions} size={size} icon={iconTrigger} open={openFrom === 'wide'} triggerRef={wideRef} onToggle={() => toggle('wide')} />
          </span>
          <span className="contents sm:hidden">
            <Trigger
              actions={narrowItems}
              size={size}
              icon={iconTrigger}
              open={openFrom === 'narrow'}
              triggerRef={narrowRef}
              onToggle={() => toggle('narrow')}
            />
          </span>
        </>
      )}
      <AnchoredMenu
        open={openFrom !== null}
        onClose={() => setOpenFrom(null)}
        anchorRef={openFrom === 'narrow' ? narrowRef : wideRef}
        width={200}
        align={iconTrigger ? 'right' : 'left'}
        menu
      >
        {items.map((action, i) => (
          <MenuItem
            key={action.label}
            role="menuitem"
            tone={action.tone}
            className={i > 0 && action.tone === 'danger' && items[i - 1].tone !== 'danger' ? 'mt-1 border-t border-line' : ''}
            onClick={() => {
              setOpenFrom(null)
              action.onSelect()
            }}
          >
            {action.label}
          </MenuItem>
        ))}
      </AnchoredMenu>
    </>
  )
}
