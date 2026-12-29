// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Lints source comments against the house rules, one line each and never inside a type body, behind code or detached from it

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const TYPOGRAPHIC = /[\u2018\u2019\u201A\u201C\u201D\u201E\u2013\u2014\u2022\u2026\u00A0\u202F\u2192]/g
const CHANGELOG = /\b(previously|(?<!\b(?:is|are|was|were|be|been|being|get|gets|got)\s)used to|no longer|renamed|legacy|as before|formerly|old (behaviou?r|implementation|code|way)|was (replaced|removed))\b/i

const SLASH_EXT = new Set(['.go', '.ts', '.tsx', '.js', '.mjs', '.cjs', '.kt', '.kts', '.gradle', '.java', '.swift', '.css', '.sql', '.jsonc'])
const HASH_EXT = new Set(['.sh', '.bash', '.ps1', '.py', '.yml', '.yaml', '.spec', '.service', '.container', '.volume', '.timer', '.conf', '.toml', '.properties'])
const HASH_NAMES = new Set(['Makefile', 'rules', 'postinst', 'prerm', 'postrm', 'preinst', 'Containerfile', 'Dockerfile', '.env.example', '.editorconfig'])
const XML_EXT = new Set(['.xml', '.plist', '.html', '.svg'])
const SKIP_DIRS = new Set(['capacitor-cordova-android-plugins', 'CapApp-SPM', 'node_modules', '.next', '.git', '.gradle', '.expo', 'build', 'build-area', 'rpmbuild', 'cache', 'dist', 'out', 'out-build', 'Pods', 'SOURCES', 'assets', 'matinee-ui', 'public', 'matinee-plugins', 'ffwork', 'DerivedData'])
const SKIP_FILES = new Set(['next-env.d.ts', 'i18n.catalogs.ts', 'package-lock.json', 'control', 'changelog', 'copyright', 'backgrounds.generated.json', 'check-comments.test.mjs'])
const SKIP_FILE_RE = /^capacitor\.(build|settings)\.gradle$|\.generated\.|\.min\.js$/
const TYPOGRAPHY_EXEMPT = ['metadata/music_providers.go', 'metadata/fetcher.go', 'api/media.go', 'lib/sortLetter.ts', 'src/sortLetter.ts']

const DIRECTIVE = /^(\/\*\*?\s*@\w+|\/\/go:|\/\/nolint|\/\/ \+build|\/\/export|\/\/(\s*)eslint|\/\/(\s*)@ts-|\/\*\s*eslint|#!|# shellcheck|\/\/ MARK:|\/\/ swiftlint|# noqa|# type:|#\s*pyright)/
const VERBATIM = [
  /`[^`]*`/g,
  /"[^"]*"/g,
  /'[^']*'/g,
  /\w+:\/\/\S*/g,
  /\b[hms]{1,2}:[ms]{2}(:s{2})?\b/g,
  /\/:\w+/g,
  /-\w+:[vasd]\b/g,
  /\b\d+:[vasd]:\d+\b/g,
  /\b\d:\d:\d\b/g,
  /\b\d{1,2}:\d{2}(:\d{2})?(\.\d+)?\b/g,
  /\buid:gid\b/g,
  /\b\d+:\d+\b/g,
  /\b[\w.-]+:\d{2,5}\b/g,
  /:(ro|rw|z|Z)\b/g,
  /::\w+/g,
  /\b(json|yaml|db|xml|toml):"[^"]*"/g,
  /\[[A-Z][A-Za-z]*\]/g,
]

export function kindFor(file) {
  const base = path.basename(file)
  const ext = path.extname(base)
  if (base.startsWith('Containerfile') || base.startsWith('Dockerfile') || HASH_NAMES.has(base)) return 'hash'
  if (base === '.gitignore') return null
  if (ext === '.iss') return 'iss'
  if (SLASH_EXT.has(ext)) return 'slash'
  if (HASH_EXT.has(ext)) return 'hash'
  if (XML_EXT.has(ext)) return 'xml'
  return null
}

// Blanks string literals with spaces so indexes into the result still address the original line
function stripStrings(code) {
  const blank = (m) => m[0] + ' '.repeat(m.length - 2) + m[m.length - 1]
  return code.replace(/`(?:\\.|[^`\\])*`/g, blank).replace(/"(?:\\.|[^"\\])*"/g, blank).replace(/'(?:\\.|[^'\\])*'/g, blank)
}

// Splits every line into its code part and its comment text, tracking block comments across lines
function extract(lines, kind) {
  const out = []
  let inBlock = false
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]
    const trimmed = raw.trim()
    let code = raw
    let text = null
    let marker = null
    if (kind === 'xml') {
      if (inBlock) {
        const end = raw.indexOf('-->')
        text = end >= 0 ? raw.slice(0, end) : raw
        code = end >= 0 ? raw.slice(end + 3) : ''
        if (end >= 0) inBlock = false
        marker = 'block'
      } else {
        const start = raw.indexOf('<!--')
        if (start >= 0) {
          const end = raw.indexOf('-->', start + 4)
          text = end >= 0 ? raw.slice(start + 4, end) : raw.slice(start + 4)
          code = raw.slice(0, start) + (end >= 0 ? raw.slice(end + 3) : '')
          inBlock = end < 0
          marker = 'block'
        }
      }
    } else if (kind === 'hash' || kind === 'iss') {
      const m = kind === 'hash' ? /^(\s*)(#)(.*)$/.exec(raw) : /^(\s*)(;|\/\/)(.*)$/.exec(raw)
      if (m && !(i === 0 && trimmed.startsWith('#!'))) {
        text = m[3]
        code = ''
        marker = m[2]
      }
    } else {
      if (inBlock) {
        const end = raw.indexOf('*/')
        text = end >= 0 ? raw.slice(0, end) : raw
        code = end >= 0 ? raw.slice(end + 2) : ''
        if (end >= 0) inBlock = false
        marker = 'block'
        text = text.replace(/^\s*\*\s?/, '')
      } else {
        const stripped = stripStrings(raw)
        const blockStart = stripped.indexOf('/*')
        const lineStart = stripped.indexOf('//')
        if (blockStart >= 0 && (lineStart < 0 || blockStart < lineStart)) {
          const end = stripped.indexOf('*/', blockStart + 2)
          text = end >= 0 ? raw.slice(blockStart + 2, end) : raw.slice(blockStart + 2)
          code = raw.slice(0, blockStart) + (end >= 0 ? raw.slice(end + 2) : '')
          inBlock = end < 0
          marker = 'block'
          text = text.replace(/^\*+\s?/, '')
        } else if (lineStart >= 0) {
          const before = stripped.slice(0, lineStart)
          const slashes = (before.replace(/\\./g, '').match(/\//g) ?? []).length
          if (before.trim() === '' || slashes % 2 === 0) {
            text = raw.slice(raw.indexOf('//') + 2)
            code = raw.slice(0, raw.indexOf('//'))
            marker = '//'
            if (text.startsWith('/')) text = text.slice(1)
          }
        }
      }
    }
    if (text !== null && marker === 'block' && /^\s*[{}]*\s*$/.test(code)) code = ''
    out.push({ line: i + 1, raw, code, text, marker, trimmed })
  }
  return out
}

function isDirective(entry) {
  const body = entry.trimmed.replace(/^\{/, '')
  return DIRECTIVE.test(body) || /^\/\/\s*(eslint|@ts-)/.test(entry.marker === 'block' ? '' : '//' + (entry.text ?? ''))
}

// Indented text, a commented-out config line or a list item is quoted code, not prose
function isCodeSnippet(text, marker) {
  const indented = marker !== 'block' && (/^\t/.test(text) || /^ {3,}/.test(text))
  return indented || /^\s*[\w.-]+:(\s+\S+)?\s*$/.test(text) || /^\s*-\s+\S+$/.test(text) || /^\s*[\w.]+\s*=\s*\S/.test(text)
}

function stripVerbatim(text) {
  let s = text
  for (const re of VERBATIM) s = s.replace(re, ' ')
  return s
}

function isDeclaration(codeLine) {
  const t = codeLine.trim()
  if (/^(if|for|return|switch|case|default|go|defer|select|else|range|break|continue|while|do|try|catch|throw|await|yield|new|delete|typeof)\b/.test(t)) return false
  return (
    /^[A-Za-z_]\w*\s+[^=:(\s]/.test(t) ||
    /^[A-Za-z_]\w*\s*=[^=]/.test(t) ||
    /^(readonly|private|public|protected|static|abstract|override|open|data|val|var|let|fun|func|init|lazy|weak|@)\b/.test(t) ||
    /^[\w$]+\??:\s/.test(t) ||
    /^[A-Za-z_]\w*\((\)|[^)]*\s[^)]*\))(\s*\S.*)?$/.test(t)
  )
}

function symbolName(codeLine) {
  const m =
    /^func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)\s*[(\[]/.exec(codeLine) ||
    /^(?:type|var|const)\s+([A-Za-z_]\w*)\b/.exec(codeLine) ||
    /^(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function\*?|class|interface|type|enum)\s+([A-Za-z_$][\w$]*)/.exec(codeLine) ||
    /^(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\b/.exec(codeLine)
  return m ? m[1] : null
}

// Line numbers of the full-line comments inside a Go struct or a TypeScript interface or type literal
function typeBodyComments(entries, lang) {
  const inside = new Set()
  if (lang !== 'go' && lang !== 'ts') return inside
  const stack = []
  let inRaw = false
  for (const e of entries) {
    const isComment = e.text !== null && e.code.trim() === ''
    if (isComment && stack.length > 0 && stack[stack.length - 1]) inside.add(e.line)
    const code = e.code
    const t = code.trim()
    const opensType =
      lang === 'go' ? /\bstruct\s*\{/.test(t) : /^(export\s+)?(declare\s+)?(interface\s+[\w$]+[^=]*|type\s+[\w$]+(<.*>)?\s*=\s*)\{\s*$/.test(t)
    let first = true
    for (let i = 0; i < code.length; i++) {
      const c = code[i]
      if (c === '`') inRaw = !inRaw
      if (inRaw) continue
      if (c === '"' || c === "'") {
        const end = code.indexOf(c, i + 1)
        if (end > i) i = end
        continue
      }
      if (c === '{') {
        const parentType = stack.length > 0 && stack[stack.length - 1]
        stack.push((opensType && first) || parentType)
        first = false
      } else if (c === '}') stack.pop()
    }
  }
  return inside
}

export function scanText(source, kind, options = {}) {
  const maxDoc = options.maxDoc ?? 1
  const maxBody = options.maxBody ?? 1
  const maxDescription = options.maxDescription ?? 1
  const typographyExempt = options.typographyExempt ?? false
  const findings = []
  const lines = source.split('\n')
  const entries = extract(lines, kind)
  const report = (line, rule, message) => findings.push({ line, rule, message })

  const runs = []
  let current = null
  for (const e of entries) {
    const isComment = e.text !== null && e.code.trim() === ''
    if (isComment) {
      const bare = (e.text ?? '').trim() === '' && e.marker !== 'block'
      if (bare && current && !current.entries.some((x) => (x.text ?? '').includes('Copyright (C)'))) {
        current.next = e
        runs.push(current)
        current = null
        continue
      }
      if (bare && !current) continue
      if (!current) current = { start: e.line, entries: [] }
      current.entries.push(e)
    } else {
      if (current) {
        current.next = e
        runs.push(current)
        current = null
      }
      if (e.text !== null && e.code.trim() !== '' && kind !== 'hash' && kind !== 'iss' && !isDirective(e)) {
        if (!/^\s*[)\]},;]*\s*$/.test(e.code) || e.marker === '//') report(e.line, 'same-line', 'comment behind code on the same line')
      }
      // Makefile help strings after a target are parsed by make help, so they are the one kind allowed behind code
      if (kind === 'hash' && e.text === null && /\S\s+#(\s|$)/.test(stripStrings(e.raw)) && !/^[\w.%/-]+(\s+[\w.%/-]+)*\s*:[^#]*##/.test(e.trimmed)) {
        report(e.line, 'same-line', 'comment behind code on the same line')
      }
    }
  }
  if (current) runs.push(current)

  const typeBody = typeBodyComments(entries, options.lang)
  let headerSeen = false
  runs.forEach((run, index) => {
    const texts = run.entries.map((e) => e.text ?? '')
    const isHeader = !headerSeen && index <= 1 && texts.some((t) => t.includes('Copyright (C)'))
    const bare = (t) => t.trim() === ''
    if (isHeader) {
      headerSeen = true
      const extra = texts.slice(4).filter((t) => !bare(t))
      if (extra.length > maxDescription) report(run.start, 'description-long', `file description of ${extra.length} lines, at most ${maxDescription}`)
      return
    }
    const directiveOnly = run.entries.every((e) => isDirective(e))
    if (directiveOnly) return
    const contentLines = run.entries.filter((e) => !isDirective(e) && !bare(e.text ?? '') && !isCodeSnippet(e.text ?? '', e.marker))
    const isDescription = index <= 1 && headerSeen && runs[index - 1] && texts.length > 0 && run.next && run.start - (runs[index - 1].start + runs[index - 1].entries.length) <= 2 && !run.next.code.startsWith(' ') && !run.next.code.startsWith('\t')
    if (contentLines.length > 0 && /^(A|a) /.test(contentLines[0].text.trim())) report(run.start, 'article-open', 'comment opens with the article A')
    if (contentLines.length > 0 && typeBody.has(run.start)) report(run.start, 'field-comment', 'comment inside a struct, interface or type body')
    const quotesCode = run.entries.some((e) => isCodeSnippet(e.text ?? '', e.marker))
    const detached = !run.next || (run.next.text === null && run.next.code.trim() === '') || /^[})\]]/.test(run.next.code.trim())
    if (!(isDescription && index === 1) && contentLines.length > 0 && !quotesCode && detached) report(run.start, 'orphan', 'comment is not attached to the code below it')
    if (isDescription && index === 1) {
      if (contentLines.length > maxDescription) report(run.start, 'description-long', `file description of ${contentLines.length} lines, at most ${maxDescription}`)
    } else if (contentLines.length > 0) {
      const nextCode = run.next ? run.next.code : ''
      const isDoc = nextCode.trim() !== '' && !/^[})\]]/.test(nextCode.trim()) && (!/^\s/.test(nextCode) || isDeclaration(nextCode))
      const limit = isDoc ? maxDoc : maxBody
      if (contentLines.length > limit) report(run.start, 'long-block', `${contentLines.length} comment lines, at most ${limit} ${isDoc ? 'above a symbol' : 'inside a body'}`)
      const name = run.next ? symbolName(nextCode.trim()) : null
      const first = contentLines[0].text.trim().split(/\s+/)[0]
      if (name && first === name) report(run.start, 'symbol-name-open', `doc comment opens with the symbol name ${name}`)
    }
    const last = [...run.entries].reverse().find((e) => !bare(e.text ?? '') && !isDirective(e))
    if (last && !isCodeSnippet(last.text, last.marker)) {
      const t = last.text.trim()
      if (/\.$/.test(t) && !/\.\.\.$/.test(t) && !/\w+:\/\/\S+$/.test(t) && !/\b(e\.g|i\.e|etc|vs)\.$/.test(t)) report(last.line, 'trailing-period', 'last comment line ends with a period')
    }
    for (const e of run.entries) {
      if (isDirective(e) || isCodeSnippet(e.text ?? '', e.marker)) continue
      const text = e.text ?? ''
      const clean = stripVerbatim(text)
      if (/[:;]/.test(clean)) report(e.line, 'punctuation', 'colon or semicolon inside a comment')
      if (/[()\[\]]/.test(clean)) report(e.line, 'punctuation', 'parentheses or brackets inside a comment')
      if (/\s-\s/.test(clean)) report(e.line, 'punctuation', 'spaced hyphen used as a connector')
      if (/\s->\s/.test(clean)) report(e.line, 'punctuation', 'arrow used as a connector')
      if (CHANGELOG.test(clean)) report(e.line, 'changelog', 'describes history instead of the code as it stands')
      if (!typographyExempt && TYPOGRAPHIC.test(text)) report(e.line, 'typography', 'non-ASCII typographic character')
      TYPOGRAPHIC.lastIndex = 0
    }
  })
  return findings
}

// Inside a git checkout the ignored build output is skipped by asking git for the file list
function gitFiles(root) {
  try {
    const out = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', root], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    return out.split('\0').filter(Boolean).map((f) => path.join(root, f))
  } catch {
    return null
  }
}

// Roots may name gitignored nested clones, so a root that is not checked out is skipped
export function walk(root, files) {
  const stat = fs.statSync(root, { throwIfNoEntry: false })
  if (!stat) return
  if (stat.isFile()) {
    files.push(root)
    return
  }
  const tracked = gitFiles(root)
  if (tracked) {
    for (const file of tracked) {
      const parts = path.relative(root, file).split(path.sep)
      if (parts.some((p) => SKIP_DIRS.has(p))) continue
      const base = path.basename(file)
      if (SKIP_FILES.has(base) || SKIP_FILE_RE.test(base)) continue
      if (fs.existsSync(file)) files.push(file)
    }
    return
  }
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name) || entry.name.startsWith('.')) continue
      walk(path.join(root, entry.name), files)
    } else if (entry.isFile()) {
      if (SKIP_FILES.has(entry.name) || SKIP_FILE_RE.test(entry.name)) continue
      files.push(path.join(root, entry.name))
    }
  }
}

function main(argv) {
  const roots = []
  const options = {}
  let stats = false
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--max-doc') options.maxDoc = Number(argv[++i])
    else if (a === '--max-body') options.maxBody = Number(argv[++i])
    else if (a === '--max-description') options.maxDescription = Number(argv[++i])
    else if (a === '--stats') stats = true
    else roots.push(a)
  }
  if (roots.length === 0) roots.push('.')
  const files = []
  for (const root of roots) walk(path.resolve(root), files)
  const counts = {}
  let total = 0
  let scanned = 0
  for (const file of files) {
    const kind = kindFor(file)
    if (!kind) continue
    scanned++
    const rel = path.relative(process.cwd(), file)
    const exempt = TYPOGRAPHY_EXEMPT.some((suffix) => rel.endsWith(suffix))
    const ext = path.extname(file)
    const lang = ext === '.go' ? 'go' : ext === '.ts' || ext === '.tsx' ? 'ts' : null
    const findings = scanText(fs.readFileSync(file, 'utf8'), kind, { ...options, typographyExempt: exempt, lang })
    for (const f of findings) {
      counts[f.rule] = (counts[f.rule] ?? 0) + 1
      total++
      if (!stats) console.error(`check-comments: ${rel}:${f.line}: ${f.rule} ${f.message}`)
    }
  }
  if (stats) {
    for (const [rule, n] of Object.entries(counts).sort((a, b) => b[1] - a[1])) console.log(`${String(n).padStart(6)} ${rule}`)
  }
  if (total > 0) {
    console.error(`check-comments: ${total} findings in ${scanned} files`)
    process.exit(1)
  }
  console.log(`check-comments: ${scanned} files, all checks passed`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2))
