import { companyIsPkp } from '../domain/compliance'
import { isValidISODate } from '../domain/dates'
import { billJournalLines, documentTotals, invoiceJournalLines } from '../domain/documents'
import { fail } from '../domain/errors'
import { newId, nowTs } from '../domain/ids'
import { assertOpenPeriod, audit, getJournal, nextNumber, postJournal, postReversal } from '../domain/ledger'
import { D, money } from '../domain/money'
import type { AccountType, Bill, DB, DocLine, ID, Invoice, ISODate } from '../domain/types'
import { ctxFor, findIn, sendEmail, type FullCtx } from './core'
import { transact } from './store'

export interface DocLineInput {
  description: string
  quantity: string
  unitPrice: string
  discountPct: string
  taxRateId?: ID
  accountId: ID
}

export interface InvoiceInput {
  contactId: ID
  issueDate: ISODate
  dueDate: ISODate
  notes: string
  lines: DocLineInput[]
}

export interface BillInput extends InvoiceInput {
  vendorRef: string
}

export function systemAccount(db: DB, companyId: ID, key: 'ar' | 'ap' | 'customer_deposits'): ID {
  const account = db.accounts.find((a) => a.companyId === companyId && a.systemKey === key)
  if (!account) fail('SYSTEM_ACCOUNT_MISSING', 'A required system account is missing from the chart of accounts.')
  return account.id
}

function buildLines(db: DB, companyId: ID, lines: DocLineInput[], allowed: AccountType[]): DocLine[] {
  const kept = lines.filter((l) => l.description.trim() || l.accountId || !D(l.unitPrice).isZero())
  if (kept.length === 0) fail('NO_LINES', 'Add at least one line.')
  return kept.map((l, i) => {
    const row = i + 1
    if (!l.description.trim()) fail('VALIDATION', 'Line {row} needs a description.', { row })
    if (!D(l.quantity).isPositive() || D(l.quantity).isZero()) fail('VALIDATION', 'Line {row} needs a quantity above zero.', { row })
    if (D(l.unitPrice).isNegative()) fail('VALIDATION', 'Line {row} has a negative price.', { row })
    const disc = D(l.discountPct)
    if (disc.isNegative() || disc.greaterThan(100)) fail('VALIDATION', 'Line {row} discount must be between 0 and 100%.', { row })
    if (!l.accountId) fail('VALIDATION', 'Line {row} has no account.', { row })
    const account = findIn(db.accounts, companyId, l.accountId, 'Account')
    if (!allowed.includes(account.type) || account.systemKey) fail('VALIDATION', 'Line {row} uses an account that cannot be used here.', { row })
    if (!account.isActive) fail('ACCOUNT_INACTIVE', 'Line {row} uses the inactive account {account}.', { row, account: `${account.code} ${account.name}` })
    if (l.taxRateId) {
      findIn(db.taxRates, companyId, l.taxRateId, 'Tax rate')
      // FR-016: PKP status switches on VAT.
      if (!companyIsPkp(db.companies.find((c) => c.id === companyId))) fail('NOT_PKP', 'Line {row} has VAT, but the company is not a PKP. Remove the VAT or set the company as PKP in settings.', { row })
    }
    return {
      id: newId(),
      description: l.description.trim(),
      quantity: D(l.quantity).toString(),
      unitPrice: money(l.unitPrice),
      discountPct: D(l.discountPct).toString(),
      taxRateId: l.taxRateId || undefined,
      accountId: l.accountId,
    }
  })
}

function checkDates(issueDate: ISODate, dueDate: ISODate) {
  if (!isValidISODate(issueDate)) fail('VALIDATION', 'Enter a valid date.', {}, [{ field: 'issueDate', message: 'Enter a valid date.' }])
  if (!isValidISODate(dueDate)) fail('VALIDATION', 'Enter a valid date.', {}, [{ field: 'dueDate', message: 'Enter a valid date.' }])
  if (dueDate < issueDate) fail('VALIDATION', 'The due date cannot be before the issue date.', {}, [{ field: 'dueDate', message: 'The due date cannot be before the issue date.' }])
}

function canEditDraft(ctx: FullCtx, createdBy: ID) {
  if (ctx.role === 'staff' && createdBy !== ctx.userId) fail('FORBIDDEN', 'Staff can only edit their own drafts.')
}

// ---------- Invoices (UC-08, UC-10, process flow 2) ----------

export async function saveInvoiceDraft(input: InvoiceInput, id?: ID): Promise<Invoice> {
  return transact((db) => {
    const ctx = ctxFor(db, 'documents.create')
    const contact = findIn(db.contacts, ctx.companyId, input.contactId, 'Customer')
    if (contact.kind !== 'customer') fail('VALIDATION', 'Choose a customer.')
    checkDates(input.issueDate, input.dueDate)
    const lines = buildLines(db, ctx.companyId, input.lines, ['revenue'])
    const totals = documentTotals(lines, db.taxRates)
    if (id) {
      const inv = findIn(db.invoices, ctx.companyId, id, 'Invoice')
      if (inv.status !== 'draft') fail('NOT_DRAFT', 'Only draft invoices can be edited.')
      canEditDraft(ctx, inv.createdBy)
      const before = structuredClone(inv)
      Object.assign(inv, { contactId: input.contactId, issueDate: input.issueDate, dueDate: input.dueDate, notes: input.notes.trim(), lines, ...totals })
      audit(db, ctx, 'update', 'invoice', inv.id, 'Updated draft invoice', before, inv)
      return inv
    }
    const inv: Invoice = {
      id: newId(),
      companyId: ctx.companyId,
      contactId: input.contactId,
      issueDate: input.issueDate,
      dueDate: input.dueDate,
      status: 'draft',
      lines,
      ...totals,
      amountPaid: money(0),
      notes: input.notes.trim(),
      sendStatus: 'not_sent',
      createdBy: ctx.userId,
      createdAt: nowTs(),
    }
    db.invoices.push(inv)
    audit(db, ctx, 'create', 'invoice', inv.id, 'Created draft invoice', undefined, inv)
    return inv
  })
}

export async function deleteInvoiceDraft(id: ID): Promise<void> {
  transact((db) => {
    const ctx = ctxFor(db, 'documents.create')
    const inv = findIn(db.invoices, ctx.companyId, id, 'Invoice')
    if (inv.status !== 'draft') fail('NOT_DRAFT', 'Only drafts can be deleted. Void the invoice instead.')
    canEditDraft(ctx, inv.createdBy)
    db.invoices = db.invoices.filter((i) => i.id !== id)
    db.attachments = db.attachments.filter((a) => !(a.entityType === 'invoice' && a.entityId === id))
    audit(db, ctx, 'delete', 'invoice', id, 'Deleted draft invoice', inv)
  })
}

function emailInvoice(db: DB, inv: Invoice) {
  const contact = db.contacts.find((c) => c.id === inv.contactId)!
  const company = db.companies.find((c) => c.id === inv.companyId)!
  const result = sendEmail(db, {
    to: contact.email,
    subject: `Invoice ${inv.number} from ${company.name}`,
    body: `Dear ${contact.name}, please find invoice ${inv.number} attached as a PDF. Total due ${inv.total} IDR by ${inv.dueDate}.`,
    link: `/sales/invoices/${inv.id}/print`,
    linkLabel: `Open invoice ${inv.number} (PDF)`,
  })
  inv.sendStatus = result.status === 'delivered' ? 'sent' : 'failed'
  inv.sendError = result.error
}

// "Approve and send": numbers the invoice and posts Dr AR, Cr Revenue and VAT
// in one transaction; the email goes out afterwards, like the send-invoice job
// in sequence diagram 8. A failed email never undoes the posting (UC-08 7a).
export async function issueInvoice(id: ID): Promise<Invoice> {
  const issued = transact((db) => {
    const ctx = ctxFor(db, 'documents.create')
    const inv = findIn(db.invoices, ctx.companyId, id, 'Invoice')
    if (inv.status !== 'draft') fail('NOT_DRAFT', 'This invoice has already been issued.')
    if (!D(inv.total).isPositive()) fail('VALIDATION', 'The invoice total must be above zero.')
    assertOpenPeriod(db, ctx.companyId, inv.issueDate)
    inv.number = nextNumber(db, ctx.companyId, 'invoice')
    const journal = postJournal(db, ctx, {
      entryDate: inv.issueDate,
      memo: `Invoice ${inv.number}`,
      lines: invoiceJournalLines(inv, db.taxRates, systemAccount(db, ctx.companyId, 'ar')),
      sourceType: 'invoice',
      sourceId: inv.id,
    })
    inv.journalId = journal.id
    inv.status = 'sent'
    audit(db, ctx, 'issue', 'invoice', inv.id, `Issued invoice ${inv.number}`, undefined, inv)
    return inv
  })
  return sendInvoice(issued.id)
}

export async function sendInvoice(id: ID): Promise<Invoice> {
  return transact((db) => {
    const ctx = ctxFor(db, 'documents.create')
    const inv = findIn(db.invoices, ctx.companyId, id, 'Invoice')
    if (inv.status === 'draft' || inv.status === 'void') fail('VALIDATION', 'Only issued invoices can be sent.')
    emailInvoice(db, inv)
    audit(db, ctx, 'send', 'invoice', inv.id, inv.sendStatus === 'sent' ? `Emailed invoice ${inv.number}` : `Sending invoice ${inv.number} failed`)
    return inv
  })
}

function postedAllocations(db: DB, key: 'invoiceId' | 'billId', id: ID) {
  return db.payments.filter((p) => p.status === 'posted' && p.allocations.some((a) => a[key] === id))
}

// UC-10. The reversal is dated on the invoice date, so the original period
// must still be open (1a: otherwise a credit note is needed, Phase 2).
export async function voidInvoice(id: ID, reason: string): Promise<void> {
  transact((db) => {
    const ctx = ctxFor(db, 'documents.void')
    const inv = findIn(db.invoices, ctx.companyId, id, 'Invoice')
    if (!['sent', 'partially_paid', 'paid'].includes(inv.status)) fail('VALIDATION', 'Only issued invoices can be voided.')
    if (!reason.trim()) fail('VALIDATION', 'Give a reason for voiding.', {}, [{ field: 'reason', message: 'Give a reason for voiding.' }])
    if (postedAllocations(db, 'invoiceId', inv.id).length > 0) fail('HAS_PAYMENTS', 'This invoice has payments. Void those payments first.')
    const journal = getJournal(db, ctx.companyId, inv.journalId!)
    const period = db.periods.find((p) => p.companyId === ctx.companyId && p.startDate <= inv.issueDate && p.endDate >= inv.issueDate)
    if (period?.status === 'closed') fail('PERIOD_CLOSED_VOID', 'The invoice period is closed, so it cannot be voided. Issue a credit note instead (Phase 2) or ask the Owner to reopen the period.')
    const reversal = postReversal(db, ctx, journal, inv.issueDate, `Void invoice ${inv.number}: ${reason.trim()}`, 'invoice_void', inv.id)
    inv.voidJournalId = reversal.id
    inv.status = 'void'
    inv.voidReason = reason.trim()
    audit(db, ctx, 'void', 'invoice', inv.id, `Voided invoice ${inv.number}: ${reason.trim()}`)
  })
}

// ---------- Bills (UC-11, process flow 3) ----------

export function duplicateVendorRef(db: DB, companyId: ID, contactId: ID, vendorRef: string, exceptId?: ID): Bill | undefined {
  const ref = vendorRef.trim().toLowerCase()
  if (!ref) return undefined
  return db.bills.find(
    (b) => b.companyId === companyId && b.contactId === contactId && b.id !== exceptId && b.status !== 'void' && b.vendorRef.trim().toLowerCase() === ref,
  )
}

export async function saveBillDraft(input: BillInput, id?: ID): Promise<Bill> {
  return transact((db) => {
    const ctx = ctxFor(db, 'documents.create')
    const contact = findIn(db.contacts, ctx.companyId, input.contactId, 'Vendor')
    if (contact.kind !== 'vendor') fail('VALIDATION', 'Choose a vendor.')
    checkDates(input.issueDate, input.dueDate)
    const lines = buildLines(db, ctx.companyId, input.lines, ['expense', 'asset'])
    const totals = documentTotals(lines, db.taxRates)
    if (id) {
      const bill = findIn(db.bills, ctx.companyId, id, 'Bill')
      if (bill.status !== 'draft') fail('NOT_DRAFT', 'Only draft bills can be edited.')
      canEditDraft(ctx, bill.createdBy)
      const before = structuredClone(bill)
      Object.assign(bill, { contactId: input.contactId, vendorRef: input.vendorRef.trim(), issueDate: input.issueDate, dueDate: input.dueDate, notes: input.notes.trim(), lines, ...totals })
      audit(db, ctx, 'update', 'bill', bill.id, 'Updated draft bill', before, bill)
      return bill
    }
    const bill: Bill = {
      id: newId(),
      companyId: ctx.companyId,
      contactId: input.contactId,
      vendorRef: input.vendorRef.trim(),
      issueDate: input.issueDate,
      dueDate: input.dueDate,
      status: 'draft',
      lines,
      ...totals,
      amountPaid: money(0),
      notes: input.notes.trim(),
      createdBy: ctx.userId,
      createdAt: nowTs(),
    }
    db.bills.push(bill)
    audit(db, ctx, 'create', 'bill', bill.id, 'Created draft bill', undefined, bill)
    return bill
  })
}

export async function deleteBillDraft(id: ID): Promise<void> {
  transact((db) => {
    const ctx = ctxFor(db, 'documents.create')
    const bill = findIn(db.bills, ctx.companyId, id, 'Bill')
    if (bill.status !== 'draft') fail('NOT_DRAFT', 'Only drafts can be deleted. Void the bill instead.')
    canEditDraft(ctx, bill.createdBy)
    db.bills = db.bills.filter((b) => b.id !== id)
    db.attachments = db.attachments.filter((a) => !(a.entityType === 'bill' && a.entityId === id))
    audit(db, ctx, 'delete', 'bill', id, 'Deleted draft bill', bill)
  })
}

export async function submitBill(id: ID): Promise<void> {
  transact((db) => {
    const ctx = ctxFor(db, 'documents.create')
    const bill = findIn(db.bills, ctx.companyId, id, 'Bill')
    if (bill.status !== 'draft') fail('NOT_DRAFT', 'Only draft bills can be submitted.')
    if (!D(bill.total).isPositive()) fail('VALIDATION', 'The bill total must be above zero.')
    bill.status = 'submitted'
    bill.submittedBy = ctx.userId
    audit(db, ctx, 'submit', 'bill', bill.id, 'Submitted bill for approval')
  })
}

export async function approveBill(id: ID): Promise<void> {
  transact((db) => {
    const ctx = ctxFor(db, 'bills.approve')
    const bill = findIn(db.bills, ctx.companyId, id, 'Bill')
    if (bill.status !== 'submitted') fail('VALIDATION', 'Only bills awaiting approval can be approved.')
    assertOpenPeriod(db, ctx.companyId, bill.issueDate)
    bill.number = nextNumber(db, ctx.companyId, 'bill')
    const journal = postJournal(db, ctx, {
      entryDate: bill.issueDate,
      memo: `Bill ${bill.number}${bill.vendorRef ? ` (${bill.vendorRef})` : ''}`,
      lines: billJournalLines(bill, db.taxRates, systemAccount(db, ctx.companyId, 'ap')),
      sourceType: 'bill',
      sourceId: bill.id,
    })
    bill.journalId = journal.id
    bill.status = 'approved'
    bill.approvedBy = ctx.userId
    bill.rejectionComment = undefined
    audit(db, ctx, 'approve', 'bill', bill.id, `Approved bill ${bill.number}`, undefined, bill)
  })
}

// UC-11 5a: rejection returns the bill to Draft with a comment.
export async function rejectBill(id: ID, comment: string): Promise<void> {
  transact((db) => {
    const ctx = ctxFor(db, 'bills.approve')
    const bill = findIn(db.bills, ctx.companyId, id, 'Bill')
    if (bill.status !== 'submitted') fail('VALIDATION', 'Only bills awaiting approval can be rejected.')
    if (!comment.trim()) fail('VALIDATION', 'Explain what needs to change.', {}, [{ field: 'comment', message: 'Explain what needs to change.' }])
    bill.status = 'draft'
    bill.rejectionComment = comment.trim()
    audit(db, ctx, 'reject', 'bill', bill.id, `Rejected bill: ${comment.trim()}`)
  })
}

export async function voidBill(id: ID, reason: string): Promise<void> {
  transact((db) => {
    const ctx = ctxFor(db, 'documents.void')
    const bill = findIn(db.bills, ctx.companyId, id, 'Bill')
    if (!['approved', 'partially_paid', 'paid'].includes(bill.status)) fail('VALIDATION', 'Only approved bills can be voided.')
    if (!reason.trim()) fail('VALIDATION', 'Give a reason for voiding.', {}, [{ field: 'reason', message: 'Give a reason for voiding.' }])
    if (postedAllocations(db, 'billId', bill.id).length > 0) fail('HAS_PAYMENTS', 'This bill has payments. Void those payments first.')
    const period = db.periods.find((p) => p.companyId === ctx.companyId && p.startDate <= bill.issueDate && p.endDate >= bill.issueDate)
    if (period?.status === 'closed') fail('PERIOD_CLOSED_VOID', 'The bill period is closed, so it cannot be voided. Ask the Owner to reopen the period.')
    const journal = getJournal(db, ctx.companyId, bill.journalId!)
    const reversal = postReversal(db, ctx, journal, bill.issueDate, `Void bill ${bill.number}: ${reason.trim()}`, 'bill_void', bill.id)
    bill.voidJournalId = reversal.id
    bill.status = 'void'
    bill.voidReason = reason.trim()
    audit(db, ctx, 'void', 'bill', bill.id, `Voided bill ${bill.number}: ${reason.trim()}`)
  })
}
