// Ledger engine. Every module that affects money writes journals through
// postJournal(), so the balance, period and immutability rules live here
// (docs/06 section 3, process flow 4).
import { fail } from './errors'
import { newId, nowTs } from './ids'
import { D, money, sum } from './money'
import type { DB, ID, ISODate, Journal, JournalLine, JournalSource, Period, SequenceType } from './types'

export interface Ctx {
  companyId: ID
  userId: ID
}

export interface LineInput {
  accountId: ID
  debit?: string
  credit?: string
  description?: string
  contactId?: ID
}

export function findPeriod(db: DB, companyId: ID, date: ISODate): Period | undefined {
  return db.periods.find((p) => p.companyId === companyId && p.startDate <= date && p.endDate >= date)
}

// BR-03: no posting into a closed period.
export function assertOpenPeriod(db: DB, companyId: ID, date: ISODate): Period {
  const period = findPeriod(db, companyId, date)
  if (!period) fail('PERIOD_NOT_FOUND', 'There is no accounting period for {date}. Periods exist for the current and next fiscal year.', { date })
  // BR-11 / FR-044: a hard-locked period is final and cannot be reopened.
  if (period.status === 'hard_locked') fail('PERIOD_HARD_LOCKED', 'The period containing {date} is hard locked after audit or tax filing and can never change. Use a date in an open period.', { date })
  if (period.status === 'closed') fail('PERIOD_CLOSED', 'The period containing {date} is closed. Ask the Owner to reopen it, or use a date in an open period.', { date })
  return period
}

// BR-06: numbers are unique and gapless. Callers only take a number inside the
// same atomic transaction that posts the document.
export function nextNumber(db: DB, companyId: ID, type: SequenceType): string {
  const seq = db.sequences.find((s) => s.companyId === companyId && s.type === type)
  if (!seq) fail('SEQUENCE_MISSING', 'Document numbering is not configured for {type}.', { type })
  const number = `${seq.prefix}${String(seq.next).padStart(seq.padding, '0')}`
  seq.next += 1
  return number
}

export function audit(
  db: DB,
  ctx: Ctx,
  action: string,
  entityType: string,
  entityId: ID,
  summary: string,
  before?: unknown,
  after?: unknown,
): void {
  db.auditLogs.push({
    id: newId(),
    companyId: ctx.companyId,
    userId: ctx.userId,
    action,
    entityType,
    entityId,
    summary,
    before: before === undefined ? undefined : JSON.parse(JSON.stringify(before)),
    after: after === undefined ? undefined : JSON.parse(JSON.stringify(after)),
    createdAt: nowTs(),
  })
}

export interface LineCheck {
  debit: string
  credit: string
  difference: string
}

// Rules from US-011 and process flow 4: at least two lines, at least one debit
// and one credit, each line one side only, debits equal credits, accounts active.
export function validateLines(db: DB, companyId: ID, lines: LineInput[]): LineCheck {
  const cleaned = lines.filter((l) => l.accountId || !D(l.debit).isZero() || !D(l.credit).isZero())
  if (cleaned.length < 2) fail('NOT_ENOUGH_LINES', 'A journal needs at least two lines.')
  cleaned.forEach((line, i) => {
    const debit = D(line.debit)
    const credit = D(line.credit)
    const row = i + 1
    if (!line.accountId) fail('LINE_NO_ACCOUNT', 'Line {row} has no account.', { row })
    if (debit.isNegative() || credit.isNegative()) fail('LINE_NEGATIVE', 'Line {row} has a negative amount.', { row })
    if (!debit.isZero() && !credit.isZero()) fail('LINE_BOTH_SIDES', 'Line {row} has both a debit and a credit. Use one side per line.', { row })
    if (debit.isZero() && credit.isZero()) fail('LINE_ZERO', 'Line {row} has no amount.', { row })
    const account = db.accounts.find((a) => a.id === line.accountId && a.companyId === companyId)
    if (!account) fail('ACCOUNT_NOT_FOUND', 'Line {row} uses an account that does not exist.', { row })
    if (!account.isActive) fail('ACCOUNT_INACTIVE', 'Line {row} uses the inactive account {account}.', { row, account: `${account.code} ${account.name}` })
  })
  const debitTotal = sum(cleaned.map((l) => money(l.debit)))
  const creditTotal = sum(cleaned.map((l) => money(l.credit)))
  if (!cleaned.some((l) => !D(l.debit).isZero())) fail('NO_DEBIT', 'A journal needs at least one debit line.')
  if (!cleaned.some((l) => !D(l.credit).isZero())) fail('NO_CREDIT', 'A journal needs at least one credit line.')
  const difference = debitTotal.minus(creditTotal)
  if (!difference.isZero()) {
    fail('UNBALANCED', 'Debits and credits do not match. Difference: {difference}.', { difference: money(difference.abs()) })
  }
  return { debit: money(debitTotal), credit: money(creditTotal), difference: money(difference) }
}

export function normaliseLines(lines: LineInput[]): JournalLine[] {
  return lines
    .filter((l) => l.accountId && (!D(l.debit).isZero() || !D(l.credit).isZero()))
    .map((l) => ({
      id: newId(),
      accountId: l.accountId,
      debit: money(l.debit),
      credit: money(l.credit),
      description: l.description?.trim() || undefined,
      contactId: l.contactId,
    }))
}

export interface PostInput {
  entryDate: ISODate
  memo: string
  lines: LineInput[]
  sourceType: JournalSource
  sourceId?: ID
  reversesJournalId?: ID
}

export function postJournal(db: DB, ctx: Ctx, input: PostInput): Journal {
  validateLines(db, ctx.companyId, input.lines)
  assertOpenPeriod(db, ctx.companyId, input.entryDate)
  const now = nowTs()
  const journal: Journal = {
    id: newId(),
    companyId: ctx.companyId,
    number: nextNumber(db, ctx.companyId, 'journal'),
    entryDate: input.entryDate,
    memo: input.memo.trim(),
    status: 'posted',
    sourceType: input.sourceType,
    sourceId: input.sourceId,
    reversesJournalId: input.reversesJournalId,
    lines: normaliseLines(input.lines),
    createdAt: now,
    createdBy: ctx.userId,
    postedAt: now,
    postedBy: ctx.userId,
  }
  db.journals.push(journal)
  audit(db, ctx, 'post', 'journal', journal.id, `Posted journal ${journal.number}`, undefined, journal)
  return journal
}

export function reversingLines(lines: JournalLine[]): LineInput[] {
  return lines.map((l) => ({
    accountId: l.accountId,
    debit: l.credit,
    credit: l.debit,
    description: l.description,
    contactId: l.contactId,
  }))
}

// BR-02: posted journals are never edited. A reversal swaps debits and credits.
export function postReversal(
  db: DB,
  ctx: Ctx,
  original: Journal,
  entryDate: ISODate,
  memo: string,
  sourceType: JournalSource,
  sourceId?: ID,
): Journal {
  if (original.status !== 'posted') fail('NOT_POSTED', 'Only posted journals can be reversed.')
  if (original.reversedByJournalId) fail('ALREADY_REVERSED', 'This journal has already been reversed.')
  if (entryDate < original.entryDate) fail('REVERSAL_BEFORE_ORIGINAL', 'The reversal date cannot be earlier than the original journal date.')
  const reversal = postJournal(db, ctx, {
    entryDate,
    memo,
    lines: reversingLines(original.lines),
    sourceType,
    sourceId,
    reversesJournalId: original.id,
  })
  original.reversedByJournalId = reversal.id
  return reversal
}

export function getJournal(db: DB, companyId: ID, id: ID): Journal {
  const journal = db.journals.find((j) => j.id === id && j.companyId === companyId)
  if (!journal) fail('NOT_FOUND', 'Journal not found.')
  return journal
}
