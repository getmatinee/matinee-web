// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for grouping files with problems

import assert from 'node:assert/strict'
import test from 'node:test'

import { problemFolders, type FileProblem } from '@/lib/fileProblems'

const problems: FileProblem[] = [
  { kind: 'duplicate', path: 'tv/Show/Season 1/Show S01E01 720p.mkv', plays: 'tv/Show/Season 1/Show S01E01 1080p.mkv' },
  { kind: 'unreadable', path: 'tv/Show/Season 1/Show S01E02.mkv' },
  { kind: 'duplicate', path: 'tv/Show/Season 1/Show S01E03.avi', plays: 'tv/Show (2020)/Show S01E03.mkv' },
  { kind: 'duplicate', path: 'Show S01E04.mkv' },
]

test('files of one folder stand together and other kinds stay out', () => {
  assert.deepEqual(problemFolders(problems, 'duplicate'), [
    {
      folder: 'tv/Show/Season 1',
      files: [
        { name: 'Show S01E01 720p.mkv', plays: 'Show S01E01 1080p.mkv' },
        { name: 'Show S01E03.avi', plays: 'tv/Show (2020)/Show S01E03.mkv' },
      ],
    },
    { folder: '', files: [{ name: 'Show S01E04.mkv' }] },
  ])
  assert.deepEqual(problemFolders(problems, 'unnumbered'), [])
})
