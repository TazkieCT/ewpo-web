// Every string passed to t() and every API error message needs an Indonesian
// translation, because Indonesian is the default language (NFR-040).
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { id } from './id'

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    if (statSync(p).isDirectory()) return files(p)
    return /\.tsx?$/.test(f) && !f.endsWith('.test.ts') ? [p] : []
  })
}

const STR = String.raw`'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"`
const patterns = [String.raw`\bt\(\s*(?:${STR})`, String.raw`\bfail\(\s*'[A-Z_]+',\s*(?:${STR})`, String.raw`\b(?:message|label): (?:${STR})`]

describe('Indonesian dictionary', () => {
  it('translates every UI string and error message', () => {
    const root = join(__dirname, '..')
    const missing = new Set<string>()
    for (const file of files(root)) {
      if (file.endsWith('id.ts') || file.endsWith('enSingular.ts')) continue
      const src = readFileSync(file, 'utf8')
      for (const p of patterns) {
        for (const m of src.matchAll(new RegExp(p, 'g'))) {
          const key = (m[1] ?? m[2]).replace(/\\'/g, "'")
          if (/[A-Za-z]/.test(key) && !(key in id)) missing.add(key)
        }
      }
    }
    expect([...missing]).toEqual([])
  })
})
