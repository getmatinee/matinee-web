// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Age the people pages show beside the birth and death dates

// Whole years between a birthday and the day of death, or today. Null when either date is not a date
export function ageOn(birthday: string, until?: string, today: Date = new Date()): number | null {
  const born = new Date(birthday)
  const end = until ? new Date(until) : today
  if (Number.isNaN(born.getTime()) || Number.isNaN(end.getTime()) || end < born) return null
  let age = end.getUTCFullYear() - born.getUTCFullYear()
  const beforeBirthday =
    end.getUTCMonth() < born.getUTCMonth() ||
    (end.getUTCMonth() === born.getUTCMonth() && end.getUTCDate() < born.getUTCDate())
  if (beforeBirthday) age -= 1
  return age
}
