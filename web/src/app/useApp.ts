import { useCallback, useMemo, useSyncExternalStore } from 'react'
import { getDb, getSession, subscribe } from '../api/store'
import { formatDate, formatTimestamp, todayISO } from '../domain/dates'
import { formatMoney } from '../domain/money'
import { can as canDo, type Permission } from '../domain/permissions'
import type { Company, DB, Membership, Money, Role, User } from '../domain/types'
import type Decimal from 'decimal.js'

export function useDb(): DB {
  return useSyncExternalStore(subscribe, getDb, getDb)
}

export function useSession() {
  return useSyncExternalStore(subscribe, getSession, getSession)
}

export interface AppCtx {
  db: DB
  user?: User
  company?: Company
  membership?: Membership
  role?: Role
  companyId: string
  today: string
  can: (p: Permission) => boolean
  money: (v: Money | Decimal, opts?: { blankZero?: boolean }) => string
  date: (d?: string) => string
  timestamp: (ts: string) => string
}

// Every page reads data through this hook, already narrowed to the session's
// company; lists are filtered with scoped() so no row from another company
// can reach the screen (BR-09).
export function useApp(): AppCtx {
  const db = useDb()
  const session = useSession()
  const user = session ? db.users.find((u) => u.id === session.userId) : undefined
  const company = session?.companyId ? db.companies.find((c) => c.id === session.companyId) : undefined
  const membership = company && user ? db.memberships.find((m) => m.companyId === company.id && m.userId === user.id && m.isActive) : undefined
  const role = membership?.role
  const numberFormat = company?.numberFormat ?? 'id'
  const dateFormat = company?.dateFormat ?? 'dd/MM/yyyy'
  const tz = company?.timezone ?? 'Asia/Jakarta'
  const can = useCallback((p: Permission) => canDo(role, p), [role])
  const money = useCallback((v: Money | Decimal, opts?: { blankZero?: boolean }) => formatMoney(v, numberFormat, opts), [numberFormat])
  const date = useCallback((d?: string) => formatDate(d, dateFormat), [dateFormat])
  const timestamp = useCallback((ts: string) => formatTimestamp(ts, dateFormat, tz), [dateFormat, tz])
  const today = todayISO(tz)
  return useMemo(
    () => ({ db, user, company, membership, role, companyId: company?.id ?? '', today, can, money, date, timestamp }),
    [db, user, company, membership, role, today, can, money, date, timestamp],
  )
}

export function scoped<T extends { companyId: string }>(list: T[], companyId: string): T[] {
  return list.filter((x) => x.companyId === companyId)
}
