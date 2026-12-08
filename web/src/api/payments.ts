import Decimal from 'decimal.js'
import { isValidISODate } from '../domain/dates'
import { balanceDue, paidStatus } from '../domain/documents'
import { fail } from '../domain/errors'
import { newId, nowTs } from '../domain/ids'
import { audit, getJournal, nextNumber, postJournal, postReversal, type LineInput } from '../domain/ledger'
import { D, money } from '../domain/money'
import type { ID, ISODate, Payment, PaymentMethod } from '../domain/types'
import { ctxFor, findIn } from './core'
import { systemAccount } from './invoices'
import { transact } from './store'

export interface PaymentInput {
  contactId: ID
  paymentDate: ISODate
  amount: string
  method: PaymentMethod
  bankAccountId: ID
  reference: string
  memo: string
  allocations: Array<{ documentId: ID; amount: string }>
  recordExcessAsDeposit?: boolean
}

function baseChecks(input: PaymentInput) {
  if (!isValidISODate(input.paymentDate)) fail('VALIDATION', 'Enter a valid date.', {}, [{ field: 'paymentDate', message: 'Enter a valid date.' }])
  if (!D(input.amount).isPositive() || D(input.amount).isZero()) fail('VALIDATION', 'The amount must be above zero.', {}, [{ field: 'amount', message: 'The amount must be above zero.' }])
}

// UC-09 and sequence diagram 9. Excess over the allocated total is only
// accepted as a customer deposit (BR-05, US-022).
export async function receivePayment(input: PaymentInput): Promise<Payment> {
  baseChecks(input)
  return transact((db) => {
    const ctx = ctxFor(db, 'payments.create')
    const contact = findIn(db.contacts, ctx.companyId, input.contactId, 'Customer')
    if (contact.kind !== 'customer') fail('VALIDATION', 'Choose a customer.')
    const bank = findIn(db.bankAccounts, ctx.companyId, input.bankAccountId, 'Deposit account')
    if (!bank.isActive) fail('VALIDATION', 'The deposit account is inactive.')
    const amount = D(money(input.amount))
    let allocated = new Decimal(0)
    const allocations = input.allocations
      .filter((a) => !D(a.amount).isZero())
      .map((a) => {
        const inv = findIn(db.invoices, ctx.companyId, a.documentId, 'Invoice')
        if (inv.contactId !== contact.id) fail('VALIDATION', 'Invoice {number} belongs to another customer.', { number: inv.number ?? '' })
        if (!['sent', 'partially_paid'].includes(inv.status)) fail('VALIDATION', 'Invoice {number} is not open for payment.', { number: inv.number ?? '' })
        const value = D(money(a.amount))
        if (value.isNegative()) fail('VALIDATION', 'Allocations cannot be negative.')
        if (value.greaterThan(balanceDue(inv))) fail('OVER_ALLOCATED', 'The amount applied to {number} is more than its balance of {balance}.', { number: inv.number ?? '', balance: money(balanceDue(inv)) })
        allocated = allocated.plus(value)
        return { inv, value }
      })
    if (allocated.greaterThan(amount)) fail('OVER_ALLOCATED_TOTAL', 'You applied {allocated} but the payment is only {amount}.', { allocated: money(allocated), amount: money(amount) })
    const excess = amount.minus(allocated)
    if (excess.isPositive() && !excess.isZero() && !input.recordExcessAsDeposit) {
      fail('EXCESS_NEEDS_DEPOSIT', '{excess} is not applied to any invoice. Record it as a customer deposit or adjust the amounts.', { excess: money(excess) })
    }
    const paymentId = newId()
    const number = nextNumber(db, ctx.companyId, 'payment_in')
    const lines: LineInput[] = [{ accountId: bank.accountId, debit: money(amount), contactId: contact.id, description: number }]
    if (!allocated.isZero()) lines.push({ accountId: systemAccount(db, ctx.companyId, 'ar'), credit: money(allocated), contactId: contact.id })
    if (!excess.isZero()) lines.push({ accountId: systemAccount(db, ctx.companyId, 'customer_deposits'), credit: money(excess), contactId: contact.id, description: 'Customer deposit' })
    const journal = postJournal(db, ctx, { entryDate: input.paymentDate, memo: `Payment ${number} from ${contact.name}`, lines, sourceType: 'payment_in', sourceId: paymentId })
    for (const { inv, value } of allocations) {
      inv.amountPaid = money(D(inv.amountPaid).plus(value))
      inv.status = paidStatus(inv, 'sent') as typeof inv.status
    }
    const payment: Payment = {
      id: paymentId,
      companyId: ctx.companyId,
      number,
      direction: 'in',
      contactId: contact.id,
      paymentDate: input.paymentDate,
      amount: money(amount),
      depositAmount: money(excess),
      method: input.method,
      bankAccountId: bank.id,
      reference: input.reference.trim(),
      memo: input.memo.trim(),
      allocations: allocations.map(({ inv, value }) => ({ invoiceId: inv.id, amount: money(value) })),
      status: 'posted',
      journalId: journal.id,
      createdBy: ctx.userId,
      createdAt: nowTs(),
    }
    db.payments.push(payment)
    audit(db, ctx, 'create', 'payment', payment.id, `Recorded payment ${number} of ${payment.amount}`, undefined, payment)
    return payment
  })
}

// UC-12. Vendor payments must be fully allocated; paying more than a bill's
// balance is blocked (BR-05).
export async function payVendor(input: PaymentInput): Promise<Payment> {
  baseChecks(input)
  return transact((db) => {
    const ctx = ctxFor(db, 'payments.create')
    const contact = findIn(db.contacts, ctx.companyId, input.contactId, 'Vendor')
    if (contact.kind !== 'vendor') fail('VALIDATION', 'Choose a vendor.')
    const bank = findIn(db.bankAccounts, ctx.companyId, input.bankAccountId, 'Paid from account')
    if (!bank.isActive) fail('VALIDATION', 'The account is inactive.')
    const amount = D(money(input.amount))
    let allocated = new Decimal(0)
    const allocations = input.allocations
      .filter((a) => !D(a.amount).isZero())
      .map((a) => {
        const bill = findIn(db.bills, ctx.companyId, a.documentId, 'Bill')
        if (bill.contactId !== contact.id) fail('VALIDATION', 'Bill {number} belongs to another vendor.', { number: bill.number ?? '' })
        if (!['approved', 'partially_paid'].includes(bill.status)) fail('VALIDATION', 'Bill {number} is not open for payment.', { number: bill.number ?? '' })
        const value = D(money(a.amount))
        if (value.isNegative()) fail('VALIDATION', 'Allocations cannot be negative.')
        if (value.greaterThan(balanceDue(bill))) fail('OVER_ALLOCATED', 'The amount applied to {number} is more than its balance of {balance}.', { number: bill.number ?? '', balance: money(balanceDue(bill)) })
        allocated = allocated.plus(value)
        return { bill, value }
      })
    if (allocations.length === 0) fail('NO_ALLOCATION', 'Apply the payment to at least one bill.')
    if (!allocated.equals(amount)) fail('ALLOCATION_MISMATCH', 'The amounts applied ({allocated}) must equal the payment ({amount}).', { allocated: money(allocated), amount: money(amount) })
    const paymentId = newId()
    const number = nextNumber(db, ctx.companyId, 'payment_out')
    const journal = postJournal(db, ctx, {
      entryDate: input.paymentDate,
      memo: `Payment ${number} to ${contact.name}`,
      lines: [
        { accountId: systemAccount(db, ctx.companyId, 'ap'), debit: money(amount), contactId: contact.id, description: number },
        { accountId: bank.accountId, credit: money(amount), contactId: contact.id },
      ],
      sourceType: 'payment_out',
      sourceId: paymentId,
    })
    for (const { bill, value } of allocations) {
      bill.amountPaid = money(D(bill.amountPaid).plus(value))
      bill.status = paidStatus(bill, 'approved') as typeof bill.status
    }
    const payment: Payment = {
      id: paymentId,
      companyId: ctx.companyId,
      number,
      direction: 'out',
      contactId: contact.id,
      paymentDate: input.paymentDate,
      amount: money(amount),
      depositAmount: money(0),
      method: input.method,
      bankAccountId: bank.id,
      reference: input.reference.trim(),
      memo: input.memo.trim(),
      allocations: allocations.map(({ bill, value }) => ({ billId: bill.id, amount: money(value) })),
      status: 'posted',
      journalId: journal.id,
      createdBy: ctx.userId,
      createdAt: nowTs(),
    }
    db.payments.push(payment)
    audit(db, ctx, 'create', 'payment', payment.id, `Recorded payment ${number} of ${payment.amount}`, undefined, payment)
    return payment
  })
}

// Unapplying a payment (needed before an invoice can be voided, UC-10 3a):
// the payment journal is reversed and the documents get their balance back.
export async function voidPayment(id: ID, reason: string): Promise<void> {
  transact((db) => {
    const ctx = ctxFor(db, 'payments.void')
    const payment = findIn(db.payments, ctx.companyId, id, 'Payment')
    if (payment.status === 'void') fail('VALIDATION', 'This payment is already void.')
    if (!reason.trim()) fail('VALIDATION', 'Give a reason for voiding.', {}, [{ field: 'reason', message: 'Give a reason for voiding.' }])
    const journal = getJournal(db, ctx.companyId, payment.journalId)
    const reversal = postReversal(db, ctx, journal, payment.paymentDate, `Void payment ${payment.number}: ${reason.trim()}`, 'payment_void', payment.id)
    for (const a of payment.allocations) {
      if (a.invoiceId) {
        const inv = findIn(db.invoices, ctx.companyId, a.invoiceId, 'Invoice')
        inv.amountPaid = money(D(inv.amountPaid).minus(D(a.amount)))
        inv.status = paidStatus(inv, 'sent') as typeof inv.status
      }
      if (a.billId) {
        const bill = findIn(db.bills, ctx.companyId, a.billId, 'Bill')
        bill.amountPaid = money(D(bill.amountPaid).minus(D(a.amount)))
        bill.status = paidStatus(bill, 'approved') as typeof bill.status
      }
    }
    payment.status = 'void'
    payment.voidJournalId = reversal.id
    payment.voidReason = reason.trim()
    audit(db, ctx, 'void', 'payment', payment.id, `Voided payment ${payment.number}: ${reason.trim()}`)
  })
}
