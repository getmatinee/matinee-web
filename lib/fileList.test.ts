// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Tests for sorting and filtering a folder

import assert from 'node:assert/strict'
import test from 'node:test'

import { arrangeEntries, changesExtension, fileKind, pathBelowRoot, stemLength, type FileEntry } from '@/lib/fileList'

const entries: FileEntry[] = [
  { name: 'Season 10', is_dir: true, mod_time: '2026-01-03T00:00:00Z' },
  { name: 'big.mkv', is_dir: false, size: 900, mod_time: '2026-01-01T00:00:00Z' },
  { name: 'Season 2', is_dir: true, mod_time: '2026-01-02T00:00:00Z' },
  { name: 'small.nfo', is_dir: false, size: 10, mod_time: '2026-01-05T00:00:00Z' },
  { name: 'Poster.jpg', is_dir: false, size: 10, mod_time: '2026-01-04T00:00:00Z' },
]

const names = (list: FileEntry[]) => list.map((entry) => entry.name)

test('names sort the way a person counts, folders first', () => {
  assert.deepEqual(names(arrangeEntries(entries, '', 'name', false)), ['Season 2', 'Season 10', 'big.mkv', 'Poster.jpg', 'small.nfo'])
})

test('folders stay first when the order is reversed', () => {
  assert.deepEqual(names(arrangeEntries(entries, '', 'name', true)), ['Season 10', 'Season 2', 'small.nfo', 'Poster.jpg', 'big.mkv'])
})

test('files of one size fall back to their names', () => {
  assert.deepEqual(names(arrangeEntries(entries, '', 'size', true)), ['Season 10', 'Season 2', 'big.mkv', 'small.nfo', 'Poster.jpg'])
  assert.deepEqual(names(arrangeEntries(entries, '', 'size', false)), ['Season 2', 'Season 10', 'Poster.jpg', 'small.nfo', 'big.mkv'])
})

test('dates sort folders and files each among themselves', () => {
  assert.deepEqual(names(arrangeEntries(entries, '', 'mod_time', true)), ['Season 10', 'Season 2', 'small.nfo', 'Poster.jpg', 'big.mkv'])
})

test('the filter ignores case and leaves the listing itself alone', () => {
  assert.deepEqual(names(arrangeEntries(entries, ' SEASON ', 'name', false)), ['Season 2', 'Season 10'])
  assert.deepEqual(names(arrangeEntries(entries, 'poster', 'name', false)), ['Poster.jpg'])
  assert.equal(entries[0].name, 'Season 10')
})

test('the kind follows the last ending, whatever its case', () => {
  assert.deepEqual(['poster.JPG', 'tvshow.nfo', 'a.b.mkv', 'README', 'archive.nfo.zip'].map(fileKind), ['image', 'text', 'video', 'other', 'other'])
})

test('renaming selects the name in front of the last ending', () => {
  assert.deepEqual(['Sintel (2010).de.srt', 'README', '.hidden'].map(stemLength), [16, 6, 7])
})

test('only another ending counts as a changed extension, not its case', () => {
  assert.equal(changesExtension('a.mkv', 'b.MKV'), false)
  assert.equal(changesExtension('a.mkv', 'a.mp4'), true)
  assert.equal(changesExtension('a.mkv', 'a'), true)
})

test('a typed path may start with the label the title shows for the media root', () => {
  assert.equal(pathBelowRoot('/media', '/media'), '')
  assert.equal(pathBelowRoot('/media', ' /media/Films/Dark '), 'Films/Dark')
  assert.equal(pathBelowRoot('/media', 'Films'), 'Films')
  assert.equal(pathBelowRoot('/media', '/mediathek/Films'), '/mediathek/Films')
})
