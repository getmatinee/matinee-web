// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Typography primitives, one component per text role
import type { ReactNode } from 'react'

export function PageTitle({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <h1 className={`text-xl sm:text-2xl font-bold tracking-tight leading-tight ${className}`}>{children}</h1>
}

const HERO_SIZES = {
  lg: 'text-4xl sm:text-5xl xl:text-[3.5rem]',
  md: 'text-3xl sm:text-4xl',
}

// The large step heads a film or series band, the medium one sits beside an album cover or a book
export function HeroTitle({
  children,
  size = 'lg',
  className = '',
}: {
  children: ReactNode
  size?: keyof typeof HERO_SIZES
  className?: string
}) {
  return (
    <h1 className={`font-bold tracking-tight ${HERO_SIZES[size]} leading-[1.05] text-balance ${className}`}>
      {children}
    </h1>
  )
}

// The title of a library, a playlist or a watchlist, one step below a detail page's title
export function DisplayTitle({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <h1 className={`text-2xl font-bold tracking-tight leading-tight ${className}`}>{children}</h1>
}

const DISPLAY_TEXT = {
  sm: 'text-base font-semibold leading-snug',
  md: 'text-lg font-semibold leading-snug',
}

export function DisplayText({
  children,
  size = 'md',
  className = '',
}: {
  children: ReactNode
  size?: keyof typeof DISPLAY_TEXT
  className?: string
}) {
  return <span className={`tracking-tight ${DISPLAY_TEXT[size]} ${className}`}>{children}</span>
}

export function EntityTitle({
  children,
  as: Tag = 'h1',
  className = '',
}: {
  children: ReactNode
  as?: 'h1' | 'h2'
  className?: string
}) {
  return (
    <Tag className={`text-lg sm:text-2xl font-semibold tracking-tight leading-tight line-clamp-1 ${className}`}>
      {children}
    </Tag>
  )
}

export function SectionHeading({
  children,
  as: Tag = 'h2',
  className = '',
}: {
  children: ReactNode
  as?: 'h2' | 'h3' | 'h4'
  className?: string
}) {
  return <Tag className={`text-lg font-semibold tracking-tight ${className}`}>{children}</Tag>
}

export function SubHeading({
  children,
  as: Tag = 'h3',
  className = '',
}: {
  children: ReactNode
  as?: 'h3' | 'h4'
  className?: string
}) {
  return <Tag className={`text-sm font-semibold ${className}`}>{children}</Tag>
}

// Headed by an h2 at the large size on a page, or by an h3 or h4 at the SubHeading size inside a dialog
export function SectionHeader({
  title,
  subtitle,
  actions,
  headingAs,
  className = '',
}: {
  title: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  headingAs?: 'h2' | 'h3' | 'h4'
  className?: string
}) {
  const small = headingAs === 'h3' || headingAs === 'h4'
  return (
    <div className={`flex flex-wrap items-center justify-between gap-3 ${className}`}>
      <div>
        {headingAs === 'h3' || headingAs === 'h4' ? (
          <SubHeading as={headingAs}>{title}</SubHeading>
        ) : (
          <SectionHeading>{title}</SectionHeading>
        )}
        {subtitle && <p className={small ? 'hint' : 'body-secondary mt-1'}>{subtitle}</p>}
      </div>
      {actions}
    </div>
  )
}

export function Hint({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <p className={`hint ${className}`}>{children}</p>
}

// Composite controls take the div wrapper, since a label cannot hold other labels
export function Field({
  label,
  hint,
  as: Tag = 'label',
  children,
  className = '',
}: {
  label?: ReactNode
  hint?: ReactNode
  as?: 'label' | 'div'
  children: ReactNode
  className?: string
}) {
  return (
    <Tag className={`block ${className}`}>
      {label && <span className="mb-2 block text-sm font-medium">{label}</span>}
      {children}
      {hint && <Hint>{hint}</Hint>}
    </Tag>
  )
}
