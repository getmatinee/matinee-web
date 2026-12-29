// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Lints class strings against the design-system rules, from hand-written texts and so on

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const WEB_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ROOTS = ['app', 'components', 'contexts', 'lib']
const UI_DIR = 'components/ui/'
const MONO_ALLOWED = [
  'components/ui/LogPane.tsx',
  'components/settings/ScannerHelpModal.tsx',
  'components/settings/ServerLogsPanel.tsx',
  'components/files/FilePreview.tsx',
  'components/admin/MediaMetadataModal.tsx',
  'components/settings/MyDevices.tsx',
  'components/settings/ServerLanguageSettings.tsx',
]

const MUTED = /\btext-ink-(30|40|50|60|70)\b/
const SMALL = /\btext-(xs|sm)\b/
const RADIUS = /\brounded-(?:(?:t|b|l|r|tl|tr|bl|br)-)?(?:lg|xl|2xl|3xl)\b/

export const RULES = [
  { id: 'muted-size', scope: 'outside-ui', message: 'hand-written muted text, use hint, caption or body-secondary', test: (l) => SMALL.test(l) && MUTED.test(l) },
  { id: 'ink-spelling', scope: 'all', message: 'muted text uses text-ink-*', test: (l) => /\btext-white\/\d+\b/.test(l) },
  { id: 'card-recipe', scope: 'outside-ui', message: 'a boxed card, use the tile utility or a section instead', test: (l) => /\brounded-(xl|card|control)\b/.test(l) && /\bborder-line\b/.test(l) && /\bbg-fill\b/.test(l) },
  { id: 'chip', scope: 'outside-ui', message: 'a hand-rolled pill, use text or a primitive', test: (l) => /\brounded-full\b/.test(l) && /\bpx-\d/.test(l) && /\bbg-fill\b/.test(l) },
  { id: 'font-serif', scope: 'all', message: 'the serif is not part of the type system', test: (l) => /\bfont-serif\b/.test(l) },
  { id: 'font-mono', scope: 'mono', message: 'mono is for code, ids and paths only', test: (l) => /\bfont-mono\b/.test(l) },
  { id: 'eyebrow', scope: 'all', message: 'no hand-written uppercase labels, use group-label or caption', test: (l) => /\buppercase\b/.test(l) && /\btracking-(wide|wider|widest)\b/.test(l) },
  { id: 'field-recipe', scope: 'outside-ui', message: 'hand-rolled field, use Field or SettingRow', test: (l) => /<label className="block space-y-[12]\b/.test(l) },
  { id: 'radius', scope: 'outside-ui', message: 'use rounded-control, rounded-card or rounded-dialog', test: (l) => RADIUS.test(l) },
]

function applies(rule, rel) {
  if (rule.scope === 'outside-ui') return !rel.startsWith(UI_DIR)
  if (rule.scope === 'mono') return !MONO_ALLOWED.includes(rel)
  return true
}

// rel is relative to the web root with forward slashes
export function scanText(source, rel) {
  const findings = []
  const lines = source.split('\n')
  for (const rule of RULES) {
    if (!applies(rule, rel)) continue
    lines.forEach((line, i) => {
      if (rule.test(line)) findings.push({ line: i + 1, rule: rule.id, message: rule.message })
    })
  }
  return findings.sort((a, b) => a.line - b.line)
}

function sourceFiles() {
  try {
    const out = execFileSync('git', ['ls-files', '-z', '--', ...ROOTS], { cwd: WEB_ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    return out.split('\0').filter((f) => /\.tsx?$/.test(f))
  } catch {
    const files = []
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) walk(full)
        else if (/\.tsx?$/.test(entry.name)) files.push(path.relative(WEB_ROOT, full).split(path.sep).join('/'))
      }
    }
    for (const root of ROOTS) if (fs.existsSync(path.join(WEB_ROOT, root))) walk(path.join(WEB_ROOT, root))
    return files
  }
}

function main(argv) {
  const stats = argv.includes('--stats')
  const counts = {}
  let total = 0
  let scanned = 0
  for (const rel of sourceFiles()) {
    const abs = path.join(WEB_ROOT, rel)
    if (!fs.existsSync(abs)) continue
    scanned++
    const shown = path.relative(process.cwd(), abs)
    for (const f of scanText(fs.readFileSync(abs, 'utf8'), rel)) {
      counts[f.rule] = (counts[f.rule] ?? 0) + 1
      total++
      if (!stats) console.error(`check-ui: ${shown}:${f.line}: ${f.rule} ${f.message}`)
    }
  }
  if (stats) {
    for (const [rule, n] of Object.entries(counts).sort((a, b) => b[1] - a[1])) console.log(`${String(n).padStart(6)} ${rule}`)
  }
  if (total > 0) {
    console.error(`check-ui: ${total} findings in ${scanned} files`)
    process.exit(1)
  }
  console.log(`check-ui: ${scanned} files, all checks passed`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2))
