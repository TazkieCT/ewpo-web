import { templateAccounts } from '../domain/coaTemplates'
import { companyStandard, defaultValuation, isValidNpwp, needsFiscalStatus } from '../domain/compliance'
import { addMonths, daysInMonth, parseISO, todayISO, toISO } from '../domain/dates'
import { fail } from '../domain/errors'
import { newId, newToken, nowTs } from '../domain/ids'
import { audit, postJournal, type LineInput } from '../domain/ledger'
import type { AccountingStandard, CoaTemplate, Company, DateFormat, DB, ISODate, Language, Membership, NumberFormat, Role, SequenceType } from '../domain/types'
import { ctxFor, isEmail, requireText, sendEmail } from './core'
import { getDb, getSession, setSession, transact } from './store'

const DEFAULT_SEQUENCES: Array<{ type: SequenceType; prefix: string }> = [
  { type: 'journal', prefix: 'JV-' },
  { type: 'invoice', prefix: 'INV-' },
  { type: 'bill', prefix: 'BILL-' },
  { type: 'payment_in', prefix: 'RCV-' },
  { type: 'payment_out', prefix: 'PAY-' },
  { type: 'cash', prefix: 'CSH-' },
]

function fiscalYearStart(startMonth: number, date: ISODate): { y: number; m: number } {
  const { y, m } = parseISO(date)
  return { y: m >= startMonth ? y : y - 1, m: startMonth }
}

// FR-040: fiscal years split into monthly periods. The current and the next
// fiscal year always exist, so postings never fail for lack of a period.
export function ensureFiscalYears(db: DB, company: Company, today: ISODate = todayISO(company.timezone)): void {
  const first = fiscalYearStart(company.fiscalYearStartMonth, today)
  for (let k = 0; k < 2; k++) {
    const start = addMonths(first.y, first.m, k * 12)
    const startDate = toISO(start.y, start.m, 1)
    if (db.fiscalYears.some((f) => f.companyId === company.id && f.startDate === startDate)) continue
    const last = addMonths(start.y, start.m, 11)
    const fy = { id: newId(), companyId: company.id, year: start.y, startDate, endDate: toISO(last.y, last.m, daysInMonth(last.y, last.m)) }
    db.fiscalYears.push(fy)
    for (let i = 0; i < 12; i++) {
      const p = addMonths(start.y, start.m, i)
      db.periods.push({
        id: newId(),
        companyId: company.id,
        fiscalYearId: fy.id,
        index: i + 1,
        startDate: toISO(p.y, p.m, 1),
        endDate: toISO(p.y, p.m, daysInMonth(p.y, p.m)),
        status: 'open',
      })
    }
  }
}

export interface CompanyProfileInput {
  name: string
  taxId: string
  address: string
  fiscalYearStartMonth: number
  language: Language
  dateFormat: DateFormat
  numberFormat: NumberFormat
  logoDataUrl?: string
  // FR-015 / FR-016. Omitted means SAK EP and PKP.
  accountingStandard?: AccountingStandard
  isPkp?: boolean
}

function validateProfile(input: CompanyProfileInput) {
  requireText(input.name, 'name', 'Company name')
  // FR-016: the 16-digit NPWP format used by Coretax.
  if (input.taxId.trim() && !isValidNpwp(input.taxId)) {
    fail('VALIDATION', 'NPWP must have 16 digits.', {}, [{ field: 'taxId', message: 'NPWP must have 16 digits.' }])
  }
  if (input.isPkp && !input.taxId.trim()) {
    fail('VALIDATION', 'A PKP company needs its NPWP.', {}, [{ field: 'taxId', message: 'A PKP company needs its NPWP.' }])
  }
  if (!(input.fiscalYearStartMonth >= 1 && input.fiscalYearStartMonth <= 12)) fail('VALIDATION', 'Choose the month the fiscal year starts.')
}

// UC-01 step 4 and FR-002: the first user of a company becomes its Owner.
export async function createCompany(input: CompanyProfileInput): Promise<void> {
  const session = getSession()
  if (!session) fail('UNAUTHENTICATED', 'Your session has ended. Log in again.')
  validateProfile(input)
  const companyId = transact((db) => {
    const company: Company = {
      id: newId(),
      name: input.name.trim(),
      taxId: input.taxId.trim(),
      address: input.address.trim(),
      logoDataUrl: input.logoDataUrl,
      fiscalYearStartMonth: input.fiscalYearStartMonth,
      baseCurrency: 'IDR',
      language: input.language,
      dateFormat: input.dateFormat,
      numberFormat: input.numberFormat,
      timezone: 'Asia/Jakarta',
      accountingStandard: input.accountingStandard ?? 'SAK_EP',
      isPkp: input.isPkp ?? true,
      onboardingStep: 'coa',
      createdAt: nowTs(),
    }
    db.companies.push(company)
    const membership: Membership = { id: newId(), companyId: company.id, userId: session.userId, role: 'owner', isActive: true, createdAt: nowTs() }
    db.memberships.push(membership)
    for (const s of DEFAULT_SEQUENCES) db.sequences.push({ companyId: company.id, type: s.type, prefix: s.prefix, padding: 5, next: 1 })
    ensureFiscalYears(db, company)
    audit(db, { companyId: company.id, userId: session.userId }, 'create', 'company', company.id, `Created company ${company.name}`, undefined, company)
    return company.id
  })
  setSession({ userId: session.userId, companyId })
}

// FR-011: seed the chart of accounts from an industry template.
export async function applyCoaTemplate(template: CoaTemplate): Promise<void> {
  transact((db) => {
    const ctx = ctxFor(db, 'settings.edit')
    const company = db.companies.find((c) => c.id === ctx.companyId)!
    if (db.journals.some((j) => j.companyId === ctx.companyId)) fail('COA_IN_USE', 'The chart of accounts already has journals and cannot be replaced.')
    db.accounts = db.accounts.filter((a) => a.companyId !== ctx.companyId)
    db.taxRates = db.taxRates.filter((t) => t.companyId !== ctx.companyId)
    db.bankAccounts = db.bankAccounts.filter((b) => b.companyId !== ctx.companyId)
    for (const t of templateAccounts(template)) {
      db.accounts.push({
        id: newId(),
        companyId: ctx.companyId,
        code: t.code,
        name: t.name[company.language],
        type: t.type,
        subtype: t.subtype,
        isSystem: Boolean(t.systemKey),
        systemKey: t.systemKey,
        isActive: true,
        valuationMethod: defaultValuation(),
        fiscalStatus: needsFiscalStatus(t.type) ? 'DEDUCTIBLE' : undefined,
        taxObjectCode: t.taxObjectCode,
      })
    }
    const byCode = (code: string) => db.accounts.find((a) => a.companyId === ctx.companyId && a.code === code)!
    // The reference documents give PPN as 11% or 12%; 11% is listed first
    // because their journal example uses it.
    for (const rate of ['11', '12']) {
      db.taxRates.push({
        id: newId(),
        companyId: ctx.companyId,
        name: `PPN ${rate}%`,
        rate,
        payableAccountId: byCode('2-1100').id,
        receivableAccountId: byCode('1-1400').id,
        isActive: true,
      })
    }
    db.bankAccounts.push(
      { id: newId(), companyId: ctx.companyId, accountId: byCode('1-1000').id, name: byCode('1-1000').name, bankName: '', accountNumber: '', currency: 'IDR', isActive: true },
      { id: newId(), companyId: ctx.companyId, accountId: byCode('1-1100').id, name: byCode('1-1100').name, bankName: '', accountNumber: '', currency: 'IDR', isActive: true },
    )
    company.coaTemplate = template
    if (company.onboardingStep === 'coa') company.onboardingStep = 'opening'
    audit(db, ctx, 'seed', 'chart_of_accounts', company.id, `Applied the ${template} chart of accounts template`)
  })
}

export function hasOpeningJournal(db: DB, companyId: string): boolean {
  return db.journals.some((j) => j.companyId === companyId && j.sourceType === 'opening' && j.status === 'posted' && !j.reversedByJournalId)
}

// FR-012 / US-003: one opening journal, dated on the start date, that must balance.
export async function postOpeningBalances(date: ISODate, lines: LineInput[]): Promise<void> {
  transact((db) => {
    const ctx = ctxFor(db, 'opening.edit')
    if (hasOpeningJournal(db, ctx.companyId)) fail('OPENING_EXISTS', 'Opening balances are already posted. Reverse the opening journal first to enter them again.')
    postJournal(db, ctx, { entryDate: date, memo: 'Opening balances', lines, sourceType: 'opening' })
    const company = db.companies.find((c) => c.id === ctx.companyId)!
    company.openingBalanceDate = date
    if (company.onboardingStep === 'opening') company.onboardingStep = 'invite'
  })
}

export async function setOnboardingStep(step: Company['onboardingStep']): Promise<void> {
  transact((db) => {
    const ctx = ctxFor(db, 'settings.edit')
    const company = db.companies.find((c) => c.id === ctx.companyId)!
    company.onboardingStep = step
  })
}

export async function updateCompany(input: CompanyProfileInput, confirmStandardChange = false): Promise<void> {
  validateProfile(input)
  transact((db) => {
    const ctx = ctxFor(db, 'settings.edit')
    const company = db.companies.find((c) => c.id === ctx.companyId)!
    const before = { ...company }
    const standard = input.accountingStandard ?? companyStandard(company)
    if (standard !== companyStandard(company)) {
      // FRD 13.1: changing the standard after posting needs confirmation and an audit record.
      const posted = db.journals.some((j) => j.companyId === company.id && j.status === 'posted')
      if (posted && !confirmStandardChange) fail('STANDARD_CHANGE_NEEDS_CONFIRM', 'Journals are already posted under the current standard. Confirm to change the accounting standard.')
      if (standard !== 'PSAK' && db.accounts.some((a) => a.companyId === company.id && a.valuationMethod === 'FAIR_VALUE')) {
        fail('FAIR_VALUE_IN_USE', 'Some accounts use fair value, which only PSAK allows. Change them to historical cost first.')
      }
    }
    const fyChanged = company.fiscalYearStartMonth !== input.fiscalYearStartMonth
    if (fyChanged && db.journals.some((j) => j.companyId === company.id && j.status === 'posted')) {
      fail('FY_LOCKED', 'The fiscal year start cannot change after journals have been posted.')
    }
    Object.assign(company, {
      name: input.name.trim(),
      taxId: input.taxId.trim(),
      address: input.address.trim(),
      fiscalYearStartMonth: input.fiscalYearStartMonth,
      language: input.language,
      dateFormat: input.dateFormat,
      numberFormat: input.numberFormat,
      logoDataUrl: input.logoDataUrl,
      accountingStandard: standard,
      isPkp: input.isPkp ?? company.isPkp ?? true,
    })
    if (fyChanged) {
      const fyIds = new Set(db.fiscalYears.filter((f) => f.companyId === company.id).map((f) => f.id))
      db.fiscalYears = db.fiscalYears.filter((f) => !fyIds.has(f.id))
      db.periods = db.periods.filter((p) => !fyIds.has(p.fiscalYearId))
      ensureFiscalYears(db, company)
    }
    audit(db, ctx, 'update', 'company', company.id, 'Updated company settings', before, company)
  })
}

export async function updateSequence(type: SequenceType, input: { prefix: string; padding: number }): Promise<void> {
  transact((db) => {
    const ctx = ctxFor(db, 'settings.edit')
    const seq = db.sequences.find((s) => s.companyId === ctx.companyId && s.type === type)!
    const prefix = input.prefix.trim()
    if (prefix.length > 12) fail('VALIDATION', 'Keep the prefix to 12 characters or fewer.')
    if (!(input.padding >= 1 && input.padding <= 10)) fail('VALIDATION', 'Digits must be between 1 and 10.')
    const clash = db.sequences.find((s) => s.companyId === ctx.companyId && s.type !== type && s.prefix === prefix)
    if (clash) fail('VALIDATION', 'Another document type already uses this prefix. Prefixes must differ to keep numbers unique.')
    const before = { ...seq }
    seq.prefix = prefix
    seq.padding = input.padding
    audit(db, ctx, 'update', 'numbering', `${ctx.companyId}:${type}`, `Changed ${type} numbering`, before, seq)
  })
}

// FR-003: invite by email with a role.
export async function inviteUser(emailInput: string, role: Role): Promise<'invited' | 'added'> {
  const email = emailInput.trim().toLowerCase()
  if (!isEmail(email)) fail('VALIDATION', 'Enter a valid email address.', {}, [{ field: 'email', message: 'Enter a valid email address.' }])
  return transact((db) => {
    const ctx = ctxFor(db, 'users.manage')
    const existing = db.users.find((u) => u.email === email)
    if (existing && db.memberships.some((m) => m.userId === existing.id && m.companyId === ctx.companyId)) {
      fail('ALREADY_MEMBER', 'This person is already a member of the company.')
    }
    if (db.invitations.some((i) => i.companyId === ctx.companyId && i.email === email && !i.acceptedAt && !i.revokedAt)) {
      fail('ALREADY_INVITED', 'An invitation to this email is already pending.')
    }
    if (existing) {
      const m: Membership = { id: newId(), companyId: ctx.companyId, userId: existing.id, role, isActive: true, createdAt: nowTs() }
      db.memberships.push(m)
      sendEmail(db, {
        to: email,
        subject: `You were added to ${ctx.company.name} on Ewpo`,
        body: `You now have ${role} access to ${ctx.company.name}. Log in with your existing account.`,
        link: '/login',
        linkLabel: 'Log in',
      })
      audit(db, ctx, 'invite', 'membership', m.id, `Added ${email} as ${role}`, undefined, m)
      return 'added'
    }
    const inv = { id: newId(), companyId: ctx.companyId, email, role, token: newToken(), invitedBy: ctx.userId, createdAt: nowTs() }
    db.invitations.push(inv)
    sendEmail(db, {
      to: email,
      subject: `Invitation to join ${ctx.company.name} on Ewpo`,
      body: `You have been invited to ${ctx.company.name} with the ${role} role. Accept the invitation to create your account.`,
      link: `/accept-invite?token=${inv.token}`,
      linkLabel: 'Accept invitation',
    })
    audit(db, ctx, 'invite', 'invitation', inv.id, `Invited ${email} as ${role}`, undefined, { email, role })
    return 'invited'
  })
}

export async function revokeInvitation(id: string): Promise<void> {
  transact((db) => {
    const ctx = ctxFor(db, 'users.manage')
    const inv = db.invitations.find((i) => i.id === id && i.companyId === ctx.companyId)
    if (!inv) fail('NOT_FOUND', '{label} not found.', { label: 'Invitation' })
    inv.revokedAt = nowTs()
    audit(db, ctx, 'revoke', 'invitation', inv.id, `Revoked the invitation for ${inv.email}`)
  })
}

function activeOwners(db: DB, companyId: string) {
  return db.memberships.filter((m) => m.companyId === companyId && m.role === 'owner' && m.isActive)
}

export async function changeRole(membershipId: string, role: Role): Promise<void> {
  transact((db) => {
    const ctx = ctxFor(db, 'users.manage')
    const m = db.memberships.find((x) => x.id === membershipId && x.companyId === ctx.companyId)
    if (!m) fail('NOT_FOUND', '{label} not found.', { label: 'Member' })
    if (m.userId === ctx.userId) fail('SELF_CHANGE', 'You cannot change your own role.')
    if (m.role === 'owner' && role !== 'owner' && activeOwners(db, ctx.companyId).length <= 1) fail('LAST_OWNER', 'The company needs at least one active Owner.')
    const before = { ...m }
    m.role = role
    audit(db, ctx, 'change_role', 'membership', m.id, `Changed role to ${role}`, before, m)
  })
}

// FR-005: deactivate without deleting history.
export async function setMemberActive(membershipId: string, active: boolean): Promise<void> {
  transact((db) => {
    const ctx = ctxFor(db, 'users.manage')
    const m = db.memberships.find((x) => x.id === membershipId && x.companyId === ctx.companyId)
    if (!m) fail('NOT_FOUND', '{label} not found.', { label: 'Member' })
    if (m.userId === ctx.userId) fail('SELF_CHANGE', 'You cannot deactivate yourself.')
    if (!active && m.role === 'owner' && activeOwners(db, ctx.companyId).length <= 1) fail('LAST_OWNER', 'The company needs at least one active Owner.')
    m.isActive = active
    audit(db, ctx, active ? 'reactivate' : 'deactivate', 'membership', m.id, `${active ? 'Reactivated' : 'Deactivated'} a member`)
  })
}

export function companyOf(db: DB = getDb()) {
  const s = getSession()
  return s?.companyId ? db.companies.find((c) => c.id === s.companyId) : undefined
}
