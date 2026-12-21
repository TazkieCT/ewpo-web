import Decimal from 'decimal.js'
import { todayISO } from '../domain/dates'
import { fail } from '../domain/errors'
import { nowTs } from '../domain/ids'
import { audit, postJournal, postReversal, type LineInput } from '../domain/ledger'
import { D, money } from '../domain/money'
import { accountTotals } from '../domain/reports'
import type { DB, ID, Period } from '../domain/types'
import { ctxFor, findIn } from './core'
import { transact } from './store'

export interface ChecklistItem {
  key: string
  level: 'blocker' | 'warning' | 'info'
  message: string
  params?: Record<string, string | number>
  link?: string
}

function isLastOfYear(db: DB, period: Period): boolean {
  const fy = db.fiscalYears.find((f) => f.id === period.fiscalYearId)!
  return fy.endDate === period.endDate
}

function yearEndLines(db: DB, companyId: ID, period: Period): { lines: LineInput[]; net: Decimal } {
  const fy = db.fiscalYears.find((f) => f.id === period.fiscalYearId)!
  const totals = accountTotals(db, companyId, { from: fy.startDate, to: fy.endDate, exclude: ['year_end'] })
  const lines: LineInput[] = []
  let net = new Decimal(0)
  for (const a of db.accounts.filter((x) => x.companyId === companyId && (x.type === 'revenue' || x.type === 'expense'))) {
    const t = totals.get(a.id)
    if (!t) continue
    const balance = t.debit.minus(t.credit)
    if (balance.isZero()) continue
    net = net.minus(balance)
    lines.push(balance.isPositive() ? { accountId: a.id, credit: money(balance) } : { accountId: a.id, debit: money(balance.abs()) })
  }
  const re = db.accounts.find((a) => a.companyId === companyId && a.systemKey === 'retained_earnings')!
  if (!net.isZero()) lines.push(net.isPositive() ? { accountId: re.id, credit: money(net) } : { accountId: re.id, debit: money(net.abs()) })
  return { lines, net }
}

// UC-15 step 2 and sequence diagram 11.
export function closeChecklist(db: DB, companyId: ID, periodId: ID): ChecklistItem[] {
  const period = findIn(db.periods, companyId, periodId, 'Period')
  const items: ChecklistItem[] = []
  const inPeriod = (date: string) => date >= period.startDate && date <= period.endDate
  const earlierOpen = db.periods.filter((p) => p.companyId === companyId && p.endDate < period.startDate && p.status === 'open')
  if (earlierOpen.length) items.push({ key: 'earlier', level: 'blocker', message: '{count} earlier periods are still open. Close them first, oldest first.', params: { count: earlierOpen.length } })
  const unbalanced = db.journals.filter((j) => j.companyId === companyId && j.status === 'posted' && inPeriod(j.entryDate) && !D(sumSide(j.lines, 'debit')).equals(D(sumSide(j.lines, 'credit'))))
  if (unbalanced.length) items.push({ key: 'unbalanced', level: 'blocker', message: '{count} posted journals do not balance.', params: { count: unbalanced.length } })
  const draftJournals = db.journals.filter((j) => j.companyId === companyId && j.status === 'draft' && inPeriod(j.entryDate)).length
  if (draftJournals) items.push({ key: 'draft_journals', level: 'warning', message: '{count} draft journals are dated in this period and will not be included.', params: { count: draftJournals }, link: '/journals?status=draft' })
  const draftInvoices = db.invoices.filter((i) => i.companyId === companyId && i.status === 'draft' && inPeriod(i.issueDate)).length
  if (draftInvoices) items.push({ key: 'draft_invoices', level: 'warning', message: '{count} draft invoices are dated in this period.', params: { count: draftInvoices }, link: '/sales/invoices?status=draft' })
  const draftBills = db.bills.filter((b) => b.companyId === companyId && (b.status === 'draft' || b.status === 'submitted') && inPeriod(b.issueDate)).length
  if (draftBills) items.push({ key: 'draft_bills', level: 'warning', message: '{count} bills dated in this period are not approved yet.', params: { count: draftBills }, link: '/purchases/bills?status=draft' })
  const company = db.companies.find((c) => c.id === companyId)
  if (period.endDate >= todayISO(company?.timezone)) items.push({ key: 'not_ended', level: 'warning', message: 'This period has not ended yet. Transactions still to come cannot be dated in it once it is closed.' })
  items.push({ key: 'reconciliation', level: 'info', message: 'Bank reconciliation arrives in Phase 2, so unreconciled accounts are not checked yet.' })
  if (isLastOfYear(db, period)) {
    const { net } = yearEndLines(db, companyId, period)
    items.push({ key: 'year_end', level: 'info', message: 'This is the last period of the fiscal year. Closing it moves the net profit of {amount} to Retained Earnings.', params: { amount: money(net) } })
  }
  return items
}

function sumSide(lines: Array<{ debit: string; credit: string }>, side: 'debit' | 'credit'): string {
  return money(lines.reduce((acc, l) => acc.plus(D(l[side])), new Decimal(0)))
}

// UC-15. Warnings need explicit confirmation; blockers stop the close.
export async function closePeriod(periodId: ID, confirmWarnings: boolean): Promise<void> {
  transact((db) => {
    const ctx = ctxFor(db, 'periods.close')
    const period = findIn(db.periods, ctx.companyId, periodId, 'Period')
    if (period.status !== 'open') fail('VALIDATION', 'This period is already closed.')
    const items = closeChecklist(db, ctx.companyId, periodId)
    if (items.some((i) => i.level === 'blocker')) fail('CLOSE_BLOCKED', 'Resolve the blocking items before closing.')
    if (items.some((i) => i.level === 'warning') && !confirmWarnings) fail('CLOSE_NEEDS_CONFIRM', 'Confirm the warnings to close the period.')
    // UC-15 4a / FR-043: year-end closing, posted while the period is still open.
    if (isLastOfYear(db, period)) {
      const { lines } = yearEndLines(db, ctx.companyId, period)
      if (lines.length >= 2) postJournal(db, ctx, { entryDate: period.endDate, memo: 'Year-end closing to Retained Earnings', lines, sourceType: 'year_end', sourceId: period.fiscalYearId })
    }
    period.status = 'closed'
    period.closedAt = nowTs()
    period.closedBy = ctx.userId
    audit(db, ctx, 'close', 'period', period.id, `Closed period ${period.startDate} to ${period.endDate}`)
  })
}

// UC-16 / FR-042: Owner only, reason logged. Periods reopen latest first, so
// "all earlier periods are closed" stays true for every closed period.
export async function reopenPeriod(periodId: ID, reason: string): Promise<void> {
  transact((db) => {
    const ctx = ctxFor(db, 'periods.reopen')
    const period = findIn(db.periods, ctx.companyId, periodId, 'Period')
    if (period.status === 'hard_locked') fail('PERIOD_HARD_LOCKED', 'This period is hard locked and can never be reopened.')
    if (period.status !== 'closed') fail('VALIDATION', 'This period is already open.')
    if (!reason.trim()) fail('VALIDATION', 'Give a reason for reopening.', {}, [{ field: 'reason', message: 'Give a reason for reopening.' }])
    const laterClosed = db.periods.some((p) => p.companyId === ctx.companyId && p.startDate > period.startDate && p.status !== 'open')
    if (laterClosed) fail('LATER_CLOSED', 'A later period is closed. Reopen the most recent closed period first.')
    period.status = 'open'
    period.closedAt = undefined
    period.closedBy = undefined
    if (isLastOfYear(db, period)) {
      const closing = db.journals.find(
        (j) => j.companyId === ctx.companyId && j.sourceType === 'year_end' && j.sourceId === period.fiscalYearId && !j.reversesJournalId && !j.reversedByJournalId,
      )
      if (closing) postReversal(db, ctx, closing, period.endDate, 'Reverse year-end closing (period reopened)', 'year_end', period.fiscalYearId)
    }
    audit(db, ctx, 'reopen', 'period', period.id, `Reopened period ${period.startDate} to ${period.endDate}: ${reason.trim()}`)
  })
}

// FR-044 / BR-11: Owner only, on a closed period, after audit or tax filing.
// It can never be undone. Periods are hard locked oldest first, so every
// hard-locked period has only hard-locked periods before it.
export async function hardLockPeriod(periodId: ID): Promise<void> {
  transact((db) => {
    const ctx = ctxFor(db, 'periods.hardlock')
    const period = findIn(db.periods, ctx.companyId, periodId, 'Period')
    if (period.status === 'hard_locked') fail('VALIDATION', 'This period is already hard locked.')
    if (period.status !== 'closed') fail('NOT_CLOSED', 'Close the period before hard locking it.')
    const earlier = db.periods.some((p) => p.companyId === ctx.companyId && p.endDate < period.startDate && p.status !== 'hard_locked')
    if (earlier) fail('EARLIER_NOT_LOCKED', 'Hard lock the earlier periods first, oldest first.')
    period.status = 'hard_locked'
    period.hardLockedAt = nowTs()
    period.hardLockedBy = ctx.userId
    audit(db, ctx, 'hard_lock', 'period', period.id, `Hard locked period ${period.startDate} to ${period.endDate}`)
  })
}
