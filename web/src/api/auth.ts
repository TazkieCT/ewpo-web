import { fail } from '../domain/errors'
import { newId, newToken, nowTs } from '../domain/ids'
import type { DB, ID, Membership, User } from '../domain/types'
import { isEmail, sendEmail } from './core'
import { ensureFiscalYears } from './company'
import { getDb, getSession, setSession, transact } from './store'
import { audit } from '../domain/ledger'

// Mock hashing only. The real backend hashes with argon2 or bcrypt (NFR-021).
async function hashPassword(password: string, salt = newToken().slice(0, 16)): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${password}`)
  const digest = await crypto.subtle.digest('SHA-256', data)
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
  return `${salt}:${hex}`
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [salt] = stored.split(':')
  return (await hashPassword(password, salt)) === stored
}

function checkPassword(password: string) {
  if (password.length < 8) fail('WEAK_PASSWORD', 'Use at least 8 characters for the password.', {}, [{ field: 'password', message: 'Use at least 8 characters for the password.' }])
}

const HOUR = 3_600_000
// NFR-025: delay after repeated failures. Kept in memory for the mock.
const failedLogins = new Map<string, { count: number; until: number }>()

function issueToken(db: DB, userId: ID, kind: 'verify' | 'reset'): string {
  const token = newToken()
  db.tokens.push({ token, userId, kind, expiresAt: new Date(Date.now() + (kind === 'verify' ? 24 : 1) * HOUR).toISOString() })
  return token
}

function sendVerification(db: DB, user: User) {
  const token = issueToken(db, user.id, 'verify')
  sendEmail(db, {
    to: user.email,
    subject: 'Verify your Ewpo email address',
    body: `Hello ${user.fullName}, confirm your email address to finish creating your Ewpo account. The link is valid for 24 hours.`,
    link: `/verify-email?token=${token}`,
    linkLabel: 'Verify email',
  })
}

export async function register(input: { fullName: string; email: string; password: string }): Promise<{ email: string }> {
  const email = input.email.trim().toLowerCase()
  const fullName = input.fullName.trim()
  if (!fullName) fail('VALIDATION', '{label} is required.', { label: 'Full name' }, [{ field: 'fullName', message: '{label} is required.', params: { label: 'Full name' } }])
  if (!isEmail(email)) fail('VALIDATION', 'Enter a valid email address.', {}, [{ field: 'email', message: 'Enter a valid email address.' }])
  checkPassword(input.password)
  // UC-01 2a: email already used.
  if (getDb().users.some((u) => u.email === email)) fail('EMAIL_TAKEN', 'This email is already registered. Log in or reset your password.')
  const passwordHash = await hashPassword(input.password)
  transact((db) => {
    const user: User = { id: newId(), email, fullName, passwordHash, emailVerified: false, createdAt: nowTs() }
    db.users.push(user)
    sendVerification(db, user)
  })
  return { email }
}

export async function resendVerification(email: string): Promise<void> {
  transact((db) => {
    const user = db.users.find((u) => u.email === email.trim().toLowerCase())
    if (user && !user.emailVerified) sendVerification(db, user)
  })
}

export async function verifyEmail(token: string): Promise<void> {
  transact((db) => {
    const t = db.tokens.find((x) => x.token === token && x.kind === 'verify')
    if (!t || t.usedAt) fail('TOKEN_INVALID', 'This verification link is not valid. Request a new one.')
    const user = db.users.find((u) => u.id === t.userId)!
    if (new Date(t.expiresAt).getTime() < Date.now()) {
      // UC-01 3a: expired link, a new one is sent.
      sendVerification(db, user)
      fail('TOKEN_EXPIRED', 'This verification link has expired. We sent a new one to {email}.', { email: user.email })
    }
    t.usedAt = nowTs()
    user.emailVerified = true
  })
}

function firstActiveMembership(db: DB, userId: ID): Membership | undefined {
  return db.memberships.find((m) => m.userId === userId && m.isActive)
}

export async function login(input: { email: string; password: string }): Promise<void> {
  const email = input.email.trim().toLowerCase()
  const lock = failedLogins.get(email)
  if (lock && lock.until > Date.now()) {
    fail('RATE_LIMITED', 'Too many failed attempts. Try again in {seconds} seconds.', { seconds: Math.ceil((lock.until - Date.now()) / 1000) })
  }
  const db = getDb()
  const user = db.users.find((u) => u.email === email)
  if (!user || !(await verifyPassword(input.password, user.passwordHash))) {
    const count = (lock?.count ?? 0) + 1
    failedLogins.set(email, { count, until: count >= 5 ? Date.now() + 30_000 * (count - 4) : 0 })
    fail('INVALID_CREDENTIALS', 'Email or password is incorrect.')
  }
  failedLogins.delete(email)
  if (!user.emailVerified) fail('EMAIL_NOT_VERIFIED', 'Verify your email address first. Check the outbox for the link.', { email })
  const hadMembership = db.memberships.some((m) => m.userId === user.id)
  const membership = firstActiveMembership(db, user.id)
  if (hadMembership && !membership) fail('DEACTIVATED', 'Your access to this company has been deactivated. Contact the company Owner.')
  setSession({ userId: user.id, companyId: membership?.companyId })
  if (membership) {
    transact((d) => {
      const company = d.companies.find((c) => c.id === membership.companyId)
      if (company) ensureFiscalYears(d, company)
    })
  }
}

export function logout(): void {
  setSession(null)
}

export async function requestPasswordReset(emailInput: string): Promise<void> {
  const email = emailInput.trim().toLowerCase()
  if (!isEmail(email)) fail('VALIDATION', 'Enter a valid email address.', {}, [{ field: 'email', message: 'Enter a valid email address.' }])
  transact((db) => {
    const user = db.users.find((u) => u.email === email)
    // Same response whether or not the address exists, so accounts cannot be probed.
    if (!user) return
    const token = issueToken(db, user.id, 'reset')
    sendEmail(db, {
      to: user.email,
      subject: 'Reset your Ewpo password',
      body: 'Someone asked to reset the password for this account. If it was you, set a new password with the link below. It is valid for 1 hour.',
      link: `/reset-password?token=${token}`,
      linkLabel: 'Set a new password',
    })
  })
}

export async function resetPassword(token: string, password: string): Promise<void> {
  checkPassword(password)
  const db = getDb()
  const t = db.tokens.find((x) => x.token === token && x.kind === 'reset')
  if (!t || t.usedAt || new Date(t.expiresAt).getTime() < Date.now()) fail('TOKEN_INVALID', 'This reset link is not valid or has expired. Request a new one.')
  const passwordHash = await hashPassword(password)
  transact((d) => {
    const tok = d.tokens.find((x) => x.token === token)!
    tok.usedAt = nowTs()
    const user = d.users.find((u) => u.id === tok.userId)!
    user.passwordHash = passwordHash
    user.emailVerified = true
  })
}

export function invitationByToken(token: string) {
  const db = getDb()
  const inv = db.invitations.find((i) => i.token === token && !i.acceptedAt && !i.revokedAt)
  if (!inv) return undefined
  const company = db.companies.find((c) => c.id === inv.companyId)
  return { invitation: inv, companyName: company?.name ?? '' }
}

export async function acceptInvitation(token: string, input: { fullName: string; password: string }): Promise<void> {
  const found = invitationByToken(token)
  if (!found) fail('TOKEN_INVALID', 'This invitation is no longer valid. Ask the Owner to send a new one.')
  const fullName = input.fullName.trim()
  if (!fullName) fail('VALIDATION', '{label} is required.', { label: 'Full name' }, [{ field: 'fullName', message: '{label} is required.', params: { label: 'Full name' } }])
  checkPassword(input.password)
  const passwordHash = await hashPassword(input.password)
  let userId = ''
  transact((db) => {
    const inv = db.invitations.find((i) => i.token === token)!
    let user = db.users.find((u) => u.email === inv.email)
    if (!user) {
      user = { id: newId(), email: inv.email, fullName, passwordHash, emailVerified: true, createdAt: nowTs() }
      db.users.push(user)
    }
    userId = user.id
    inv.acceptedAt = nowTs()
    const membership: Membership = { id: newId(), companyId: inv.companyId, userId: user.id, role: inv.role, isActive: true, createdAt: nowTs() }
    db.memberships.push(membership)
    audit(db, { companyId: inv.companyId, userId: user.id }, 'accept_invite', 'membership', membership.id, `${user.email} joined as ${inv.role}`, undefined, membership)
  })
  setSession({ userId, companyId: found.invitation.companyId })
}

export function currentUser(): User | undefined {
  const s = getSession()
  return s ? getDb().users.find((u) => u.id === s.userId) : undefined
}
