// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Groups the settings of a plugin under the section entries of its manifest

export interface ConfigSection<T> {
  head?: T
  rows: T[]
}

// Rows before the first section stand without a heading
export function configSections<T extends { type?: string }>(fields: T[]): ConfigSection<T>[] {
  const sections: ConfigSection<T>[] = []
  for (const field of fields) {
    if (field.type === 'section') sections.push({ head: field, rows: [] })
    else if (sections.length === 0) sections.push({ rows: [field] })
    else sections[sections.length - 1].rows.push(field)
  }
  return sections
}
