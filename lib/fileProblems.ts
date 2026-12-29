// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Groups the files of a library that need a person by what is wrong with them and by folder

export type FileProblemKind = 'unreadable' | 'duplicate' | 'unnumbered'

export interface FileProblem {
  kind: FileProblemKind
  path: string
  plays?: string
}

export interface ProblemFolder {
  folder: string
  files: Array<{ name: string; plays?: string }>
}

function splitPath(path: string): [folder: string, name: string] {
  const at = path.lastIndexOf('/')
  return [path.slice(0, Math.max(at, 0)), path.slice(at + 1)]
}

/** The file that plays instead is named alone when it lies in the same folder, and with its whole path otherwise */
export function problemFolders(problems: FileProblem[], kind: FileProblemKind): ProblemFolder[] {
  const folders = new Map<string, ProblemFolder>()
  for (const problem of problems) {
    if (problem.kind !== kind) continue
    const [folder, name] = splitPath(problem.path)
    const group = folders.get(folder) ?? { folder, files: [] }
    folders.set(folder, group)
    if (!problem.plays) {
      group.files.push({ name })
      continue
    }
    const [playsFolder, playsName] = splitPath(problem.plays)
    group.files.push({ name, plays: playsFolder === folder ? playsName : problem.plays })
  }
  return [...folders.values()]
}
