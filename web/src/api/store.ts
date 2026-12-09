// In-browser stand-in for the backend and database. It lives behind src/api so
// that pages never touch storage directly; replacing these modules with HTTP
// calls to /api/v1 is the planned swap once the backend exists.
import { ApiError } from '../domain/errors'
import { emptyDb, type DB, type ID } from '../domain/types'

const DB_KEY = 'ewpo.db.v1'
const SESSION_KEY = 'ewpo.session.v1'

export interface Session {
  userId: ID
  companyId?: ID
}

type Listener = () => void

function readDb(): DB {
  try {
    const raw = localStorage.getItem(DB_KEY)
    if (!raw) return emptyDb()
    return { ...emptyDb(), ...(JSON.parse(raw) as DB) }
  } catch {
    return emptyDb()
  }
}

function readSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    return raw ? (JSON.parse(raw) as Session) : null
  } catch {
    return null
  }
}

const hasStorage = typeof localStorage !== 'undefined'
let current: DB = hasStorage ? readDb() : emptyDb()
let session: Session | null = hasStorage ? readSession() : null
const listeners = new Set<Listener>()

function emit() {
  listeners.forEach((l) => l())
}

export function subscribe(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getDb(): DB {
  return current
}

export function getSession(): Session | null {
  return session
}

export function setSession(next: Session | null): void {
  session = next
  if (hasStorage) {
    if (next) localStorage.setItem(SESSION_KEY, JSON.stringify(next))
    else localStorage.removeItem(SESSION_KEY)
  }
  emit()
}

// All-or-nothing write (NFR-014): the change runs on a copy, and the copy only
// replaces the live data after it has been persisted.
export function transact<T>(fn: (draft: DB) => T): T {
  const draft = structuredClone(current)
  const result = fn(draft)
  if (hasStorage) {
    try {
      localStorage.setItem(DB_KEY, JSON.stringify(draft))
    } catch {
      throw new ApiError('STORAGE_FULL', 'Browser storage is full. Remove large attachments and try again.')
    }
  }
  current = draft
  emit()
  return result
}

// Test hook and "reset demo data" support.
export function replaceDb(next: DB): void {
  current = next
  if (hasStorage) localStorage.setItem(DB_KEY, JSON.stringify(next))
  emit()
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === DB_KEY) current = readDb()
    if (e.key === SESSION_KEY) session = readSession()
    if (e.key === DB_KEY || e.key === SESSION_KEY) emit()
  })
}
