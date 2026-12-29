// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Fixture tests for the comment checker rules

import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { kindFor, scanText, walk } from './check-comments.mjs'

const header = `// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael Andre Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee
`

const rules = (source, kind = 'slash', options) => scanText(source, kind, options).map((f) => f.rule)

test('a header and a one line description pass', () => {
  const src = header + '\n// One\n\npackage x\n'
  assert.deepEqual(rules(src), [])
})

test('a description wrapped onto a second line is too long', () => {
  const src = header + '\n// One that goes on\n// onto a second line\n\npackage x\n'
  assert.deepEqual(rules(src), ['description-long'])
})

test('a URL colon and an ffmpeg stream spec are verbatim', () => {
  assert.deepEqual(rules('// See https://example.com/a:b and -c:v copy and 0:a:0 at 4:2:0\nfunc a() {}\n'), [])
})

test('a label colon is reported', () => {
  assert.deepEqual(rules('// Fallback: the cache is empty\nfunc a() {}\n'), ['punctuation'])
})

test('a regex literal containing two slashes is not a comment', () => {
  assert.deepEqual(rules("const re = /^\\/\\//\n"), [])
})

test('code followed by a comment is a same-line comment', () => {
  assert.deepEqual(rules('x := 1 // the answer\n'), ['same-line'])
})

test('directives and Makefile help strings pass', () => {
  assert.deepEqual(rules('//go:build linux\n//nolint:errcheck\nfunc a() {}\n'), [])
  assert.deepEqual(rules('build: ## Build all images\n\t@echo hi\n', 'hash'), [])
})

test('a JSX block comment and a CSS block are counted', () => {
  assert.deepEqual(rules('  {/* one\n   * two */}\n  <div />\n'), ['long-block'])
  assert.deepEqual(rules('/* one.\n   two.\n   three. */\n.a {}\n', 'slash'), ['long-block', 'trailing-period'])
})

test('a quoted previously on stays legal while bare history wording does not', () => {
  assert.deepEqual(rules('// The "previously on" recap ends here\nfunc a() {}\n'), [])
  assert.deepEqual(rules('// This no longer resets the writer\nfunc a() {}\n'), ['changelog'])
})

test('a trailing period on a one liner is reported', () => {
  assert.deepEqual(rules('// Done.\nfunc a() {}\n'), ['trailing-period'])
})

test('every comment is one line, above a symbol and inside a body alike', () => {
  assert.deepEqual(rules('// One\nfunc a() {}\n'), [])
  assert.deepEqual(rules('// One that goes on\n// onto a second line\nfunc a() {}\n'), ['long-block'])
  assert.deepEqual(rules('func a() {\n\t// One.\n\t// Two\n\tx := 1\n}\n'), ['long-block'])
})

test('a struct field or an interface member takes no comment', () => {
  assert.deepEqual(rules('type T struct {\n\t// Zero means unlimited\n\tMax int\n}\n', 'slash', { lang: 'go' }), ['field-comment'])
  assert.deepEqual(rules('export interface T {\n  // Seconds\n  max: number\n}\n', 'slash', { lang: 'ts' }), ['field-comment'])
  assert.deepEqual(rules('// Zero means unlimited\ntype T struct {\n\tMax int\n}\n', 'slash', { lang: 'go' }), [])
})

test('a raw string with braces does not confuse the type body tracking', () => {
  assert.deepEqual(rules('var q = `{\n"a": {\n`\n\n// Doc\nfunc a() {}\n', 'slash', { lang: 'go' }), [])
})

test('a comment left behind by removed code is an orphan', () => {
  assert.deepEqual(rules('func a() {\n\tx := 1\n\t// the rest went away\n}\n'), ['orphan'])
  assert.deepEqual(rules('// Section of helpers\n\nfunc a() {}\n'), ['orphan'])
  assert.deepEqual(rules('# Proxies to trust\n# TRUSTED_PROXIES=127.0.0.1\n\n', 'hash'), [])
})

test('a comment behind code is reported in shell, YAML and XML too', () => {
  assert.deepEqual(rules('RUN make && make install # build it\n', 'hash'), ['same-line'])
  assert.deepEqual(rules('image: "registry/app:#1"\nport: 8080\n', 'hash'), [])
  assert.deepEqual(rules('[ $# -eq 0 ] && exit 1\n', 'hash'), [])
  assert.deepEqual(rules('<a> <!-- inline --></a>\n', 'xml'), ['same-line'])
})

test('a comment does not open with the article A', () => {
  assert.deepEqual(rules('// A token for the session\nfunc a() {}\n'), ['article-open'])
  assert.deepEqual(rules('// Tokens for the session\nfunc a() {}\n'), [])
})

test('a doc comment must not open with the symbol name', () => {
  assert.deepEqual(rules('// Fetch returns things\nfunc Fetch() {}\n'), ['symbol-name-open'])
})

test('typographic characters are reported', () => {
  assert.deepEqual(rules('// wait – then go\nfunc a() {}\n'), ['punctuation', 'typography'].slice(1))
})

test('xml comments are checked', () => {
  assert.deepEqual(rules('<a>\n  <!-- Deep link: matinee scheme. -->\n</a>\n', 'xml'), ['trailing-period', 'punctuation'])
})

test('a root that is not checked out is skipped while its siblings are still walked', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-comments-'))
  try {
    const present = path.join(dir, 'present.go')
    fs.writeFileSync(present, 'package x\n')
    const files = []
    walk(path.join(dir, 'missing-clone'), files)
    walk(present, files)
    assert.deepEqual(files, [present])
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('file kinds', () => {
  assert.equal(kindFor('a/b.go'), 'slash')
  assert.equal(kindFor('debian/rules'), 'hash')
  assert.equal(kindFor('x/Containerfile.gpu'), 'hash')
  assert.equal(kindFor('setup.iss'), 'iss')
  assert.equal(kindFor('README.md'), null)
})

test('configuration comments are checked', () => {
  for (const file of ['knip.jsonc', 'android/gradle.properties', '.env.example', '.editorconfig']) {
    const kind = kindFor(file)
    assert.equal(kind, file.endsWith('.jsonc') ? 'slash' : 'hash', file)
    const marker = kind === 'slash' ? '//' : '#'
    assert.deepEqual(rules(`${marker} This no longer applies\nkey=value\n`, kind), ['changelog'], file)
  }
})
