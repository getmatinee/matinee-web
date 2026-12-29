// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Fallback id of a form control, since browsers flag a field with neither id nor name and leave it out of autofill
import { useId } from 'react'

export function useFieldId(id?: string) {
  const fallback = useId()
  return id ?? fallback
}
