import { todayISO } from '../domain/dates'
import { fail } from '../domain/errors'
import { newId, nowTs } from '../domain/ids'
import type { Ctx } from '../domain/ledger'
import { can, type Permission } from '../domain/permissions'
import type { Company, DB, ID, Membership, OutboxEmail, Role } from '../domain/types'
import { getSession } from './store'

export interface FullCtx extends Ctx {
  role: Role
  company: Company
  membership: Membership
}

// The company scope always comes from the session, never from page input
// (docs/06 API conventions, BR-09).
export function ctxFor(db: DB, permission?: Permission): FullCtx {
  const session = getSession()
  if (!session) fail('UNAUTHENTICATED', 'Your session has ended. Log in again.')
  if (!session.companyId) fail('NO_COMPANY', 'Create or join a company first.')
  const membership = db.memberships.find((m) => m.userId === session.userId && m.companyId === session.companyId && m.isActive)
  if (!membership) fail('FORBIDDEN', 'You no longer have access to this company.')
  const company = db.companies.find((c) => c.id === session.companyId)
  if (!company) fail('NO_COMPANY', 'Company not found.')
  if (permission && !can(membership.role, permission)) fail('FORBIDDEN', 'Your role does not allow this action.')
  return { companyId: company.id, userId: session.userId, role: membership.role, company, membership }
}

export function companyToday(db: DB, companyId: ID): string {
  const company = db.companies.find((c) => c.id === companyId)
  return todayISO(company?.timezone)
}

export function findIn<T extends { id: ID; companyId: ID }>(list: T[], companyId: ID, id: ID, label: string): T {
  const item = list.find((x) => x.id === id && x.companyId === companyId)
  if (!item) fail('NOT_FOUND', '{label} not found.', { label })
  return item
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function isEmail(value: string): boolean {
  return EMAIL_RE.test(value.trim())
}

// Simulated email service: delivers into the outbox page. An empty or invalid
// address fails, which exercises the "send failed, retry" path of UC-08.
export function sendEmail(db: DB, email: Omit<OutboxEmail, 'id' | 'status' | 'createdAt' | 'error'>): OutboxEmail {
  const ok = isEmail(email.to)
  const record: OutboxEmail = {
    ...email,
    id: newId(),
    status: ok ? 'delivered' : 'failed',
    error: ok ? undefined : 'Recipient address is missing or invalid',
    createdAt: nowTs(),
  }
  db.outbox.unshift(record)
  return record
}

export function requireText(value: string | undefined, field: string, label: string): string {
  const v = (value ?? '').trim()
  if (!v) fail('VALIDATION', '{label} is required.', { label }, [{ field, message: '{label} is required.', params: { label } }])
  return v
}
