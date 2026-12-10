// Figures behind the dashboard (FR-110, FR-111), derived from posted journals
// and open documents.
import Decimal from 'decimal.js'
import { addDays, addMonths, daysBetween, parseISO, toISO } from './dates'
import { balanceDue } from './documents'
import { D } from './money'
import { accountTotals, normalBalance } from './reports'
import type { DB, ID, ISODate } from './types'

const zero = () => new Decimal(0)

export interface MonthFlow {
  start: ISODate
  in: Decimal
  out: Decimal
}

// Money in and out of cash and bank accounts per month. Transfers between own
// accounts net to nothing and opening balances are not a movement.
export function cashMovements(db: DB, companyId: ID, today: ISODate, months = 6): MonthFlow[] {
  const cashAccounts = new Set(db.bankAccounts.filter((b) => b.companyId === companyId).map((b) => b.accountId))
  const { y, m } = parseISO(today)
  const buckets: MonthFlow[] = Array.from({ length: months }, (_, i) => {
    const month = addMonths(y, m, i - months + 1)
    return { start: toISO(month.y, month.m, 1), in: zero(), out: zero() }
  })
  for (const j of db.journals) {
    if (j.companyId !== companyId || j.status !== 'posted' || j.entryDate > today) continue
    if (j.sourceType === 'opening' || j.sourceType === 'transfer') continue
    const bucket = buckets.find((b) => b.start.slice(0, 7) === j.entryDate.slice(0, 7))
    if (!bucket) continue
    const net = j.lines.filter((l) => cashAccounts.has(l.accountId)).reduce((acc, l) => acc.plus(D(l.debit)).minus(D(l.credit)), zero())
    if (net.isPositive()) bucket.in = bucket.in.plus(net)
    else bucket.out = bucket.out.minus(net)
  }
  return buckets
}

export function cashBalance(db: DB, companyId: ID, asOf: ISODate): Decimal {
  const totals = accountTotals(db, companyId, { to: asOf })
  return db.bankAccounts
    .filter((b) => b.companyId === companyId)
    .reduce((acc, b) => {
      const account = db.accounts.find((a) => a.id === b.accountId)!
      return acc.plus(normalBalance(account, totals.get(account.id)))
    }, zero())
}

export interface AgingBucket {
  key: 'current' | 'd30' | 'd60' | 'older'
  count: number
  amount: Decimal
}

export function receivableAging(invoices: Array<{ status: string; dueDate: ISODate; total: string; amountPaid: string }>, today: ISODate): AgingBucket[] {
  const buckets: AgingBucket[] = (['current', 'd30', 'd60', 'older'] as const).map((key) => ({ key, count: 0, amount: zero() }))
  for (const i of invoices) {
    if (i.status !== 'sent' && i.status !== 'partially_paid') continue
    const late = daysBetween(i.dueDate, today)
    const bucket = buckets[late <= 0 ? 0 : late <= 30 ? 1 : late <= 60 ? 2 : 3]
    bucket.count += 1
    bucket.amount = bucket.amount.plus(balanceDue(i))
  }
  return buckets
}

// Days sales outstanding over the last 90 days of issued invoices.
export function salesOutstandingDays(invoices: Array<{ status: string; issueDate: ISODate; total: string }>, receivable: Decimal, today: ISODate): number | undefined {
  const from = addDays(today, -89)
  const sales = invoices
    .filter((i) => i.status !== 'draft' && i.status !== 'void' && i.issueDate >= from && i.issueDate <= today)
    .reduce((acc, i) => acc.plus(D(i.total)), zero())
  if (sales.isZero()) return undefined
  return receivable.dividedBy(sales).times(90).toDecimalPlaces(0).toNumber()
}

export function percentChange(now: Decimal, before: Decimal): number | undefined {
  if (before.isZero()) return undefined
  return now.minus(before).dividedBy(before.abs()).times(100).toDecimalPlaces(1).toNumber()
}
