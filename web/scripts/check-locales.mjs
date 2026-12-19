// Checks the translations:
//   1. en, de and hr have exactly the same keys in every namespace;
//   2. every key the code asks for exists (plural keys count through their _one/_few/_other forms);
//   3. nothing is translated that the code never uses.
// Run with `npm run check-locales`. Exits non-zero on any problem.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'src')
const LANGS = ['en', 'de', 'hr']
const NAMESPACES = ['common', 'auth', 'inbox', 'archive', 'document', 'settings', 'status']
const PLURAL = /_(zero|one|two|few|many|other)$/

function flatten(obj, prefix = '') {
  return Object.entries(obj).flatMap(([key, value]) =>
    value && typeof value === 'object' ? flatten(value, `${prefix}${key}.`) : [`${prefix}${key}`],
  )
}

const keys = {}
for (const lang of LANGS) {
  keys[lang] = new Set()
  for (const ns of NAMESPACES) {
    const json = JSON.parse(readFileSync(join(root, 'locales', lang, `${ns}.json`), 'utf8'))
    for (const key of flatten(json)) keys[lang].add(`${ns}:${key}`)
  }
}

const problems = []

// 1. identical key sets
for (const lang of LANGS.slice(1)) {
  for (const key of keys.en) if (!keys[lang].has(key)) problems.push(`${lang}: missing ${key}`)
  for (const key of keys[lang]) if (!keys.en.has(key)) problems.push(`${lang}: extra ${key} (not in en)`)
}

// 2. keys used in code
function sources(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return name === 'locales' ? [] : sources(path)
    return /\.tsx?$/.test(name) ? [path] : []
  })
}
const literal = new RegExp(`['\`]((?:${NAMESPACES.join('|')}):[A-Za-z0-9_.\${}]+)['\`]`, 'g')
const used = new Set()
const usedPrefixes = new Set()
for (const file of sources(root)) {
  for (const [, key] of readFileSync(file, 'utf8').matchAll(literal)) {
    // `common:kinds.${kind}` and `common:flags.${code}.label` are checked by their fixed prefix.
    if (key.includes('${')) usedPrefixes.add(key.slice(0, key.indexOf('${')))
    else used.add(key)
  }
}
const base = (key) => key.replace(PLURAL, '')
const enBases = new Set([...keys.en].map(base))
for (const key of used) if (!enBases.has(key)) problems.push(`code uses ${key}, which is not translated`)
for (const prefix of usedPrefixes) {
  if (![...keys.en].some((key) => key.startsWith(prefix))) problems.push(`code uses ${prefix}…, which has no translations`)
}

// 3. unused translations
for (const key of keys.en) {
  if (!used.has(base(key)) && ![...usedPrefixes].some((prefix) => key.startsWith(prefix))) {
    problems.push(`unused: ${key}`)
  }
}

// Croatian needs all three plural forms wherever any is given.
for (const key of keys.hr) {
  if (!PLURAL.test(key)) continue
  for (const form of ['one', 'few', 'other']) {
    if (!keys.hr.has(`${base(key)}_${form}`)) problems.push(`hr: ${base(key)} lacks the _${form} form`)
  }
}

if (problems.length > 0) {
  console.error(problems.join('\n'))
  console.error(`\n${problems.length} problem(s).`)
  process.exit(1)
}
console.log(`Locales OK: ${keys.en.size} keys in each of ${LANGS.join(', ')}; ${used.size} keys used in code.`)
