import Decimal from 'decimal.js'
import { daysBetween } from './dates'
import type { LineInput } from './ledger'
import { D, money, round, sum } from './money'
import type { Bill, BillStatus, DocLine, DocTotals, ID, Invoice, InvoiceStatus, ISODate, TaxRate } from './types'

export interface LineAmounts {
  net: Decimal
  tax: Decimal
}

// Line net = qty x price x (1 - discount%), rounded. Tax is exclusive (P0);
// tax-inclusive pricing is a Phase 2 option (FR-091).
export function lineAmounts(line: Pick<DocLine, 'quantity' | 'unitPrice' | 'discountPct' | 'taxRateId'>, taxRates: TaxRate[]): LineAmounts {
  const gross = D(line.quantity).times(D(line.unitPrice))
  const net = round(gross.times(new Decimal(1).minus(D(line.discountPct).dividedBy(100))))
  const rate = line.taxRateId ? taxRates.find((t) => t.id === line.taxRateId) : undefined
  const tax = rate ? round(net.times(D(rate.rate)).dividedBy(100)) : new Decimal(0)
  return { net, tax }
}

export function documentTotals(lines: DocLine[], taxRates: TaxRate[]): DocTotals {
  const amounts = lines.map((l) => lineAmounts(l, taxRates))
  const subtotal = sum(amounts.map((a) => a.net))
  const taxTotal = sum(amounts.map((a) => a.tax))
  return { subtotal: money(subtotal), taxTotal: money(taxTotal), total: money(subtotal.plus(taxTotal)) }
}

function groupByAccount(entries: Array<{ accountId: ID; amount: Decimal }>): Array<{ accountId: ID; amount: Decimal }> {
  const map = new Map<ID, Decimal>()
  for (const e of entries) {
    if (e.amount.isZero()) continue
    map.set(e.accountId, (map.get(e.accountId) ?? new Decimal(0)).plus(e.amount))
  }
  return [...map.entries()].map(([accountId, amount]) => ({ accountId, amount }))
}

// Default journal behavior, docs/01 section 8: invoice issued.
export function invoiceJournalLines(invoice: Invoice, taxRates: TaxRate[], arAccountId: ID): LineInput[] {
  const revenue = groupByAccount(invoice.lines.map((l) => ({ accountId: l.accountId, amount: lineAmounts(l, taxRates).net })))
  const tax = groupByAccount(
    invoice.lines
      .filter((l) => l.taxRateId)
      .map((l) => ({
        accountId: taxRates.find((t) => t.id === l.taxRateId)!.payableAccountId,
        amount: lineAmounts(l, taxRates).tax,
      })),
  )
  return [
    { accountId: arAccountId, debit: invoice.total, contactId: invoice.contactId, description: invoice.number },
    ...revenue.map((r) => ({ accountId: r.accountId, credit: money(r.amount), contactId: invoice.contactId })),
    ...tax.map((t) => ({ accountId: t.accountId, credit: money(t.amount), contactId: invoice.contactId })),
  ]
}

// Bill approved: Dr expense/asset (+ VAT receivable), Cr Accounts Payable.
export function billJournalLines(bill: Bill, taxRates: TaxRate[], apAccountId: ID): LineInput[] {
  const expense = groupByAccount(bill.lines.map((l) => ({ accountId: l.accountId, amount: lineAmounts(l, taxRates).net })))
  const tax = groupByAccount(
    bill.lines
      .filter((l) => l.taxRateId)
      .map((l) => ({
        accountId: taxRates.find((t) => t.id === l.taxRateId)!.receivableAccountId,
        amount: lineAmounts(l, taxRates).tax,
      })),
  )
  return [
    ...expense.map((e) => ({ accountId: e.accountId, debit: money(e.amount), contactId: bill.contactId })),
    ...tax.map((t) => ({ accountId: t.accountId, debit: money(t.amount), contactId: bill.contactId })),
    { accountId: apAccountId, credit: bill.total, contactId: bill.contactId, description: bill.vendorRef },
  ]
}

export function balanceDue(doc: { total: string; amountPaid: string }): Decimal {
  return D(doc.total).minus(D(doc.amountPaid))
}

export function paidStatus<T extends InvoiceStatus | BillStatus>(doc: { total: string; amountPaid: string }, unpaid: T): T | 'partially_paid' | 'paid' {
  const paid = D(doc.amountPaid)
  if (paid.isZero()) return unpaid
  if (paid.greaterThanOrEqualTo(D(doc.total))) return 'paid'
  return 'partially_paid'
}

// Overdue is derived from the due date, never stored, so it cannot go stale.
export type DisplayStatus = InvoiceStatus | BillStatus | 'overdue'

export function isOverdue(doc: { status: string; dueDate: ISODate }, today: ISODate): boolean {
  return ['sent', 'approved', 'partially_paid'].includes(doc.status) && doc.dueDate < today
}

export function displayStatus(doc: { status: InvoiceStatus | BillStatus; dueDate: ISODate }, today: ISODate): DisplayStatus {
  return isOverdue(doc, today) ? 'overdue' : doc.status
}

export function daysOverdue(dueDate: ISODate, today: ISODate): number {
  return Math.max(0, daysBetween(dueDate, today))
}
