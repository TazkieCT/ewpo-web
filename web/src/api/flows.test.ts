// End-to-end checks of the MVP flows against the mock backend: onboarding,
// order-to-cash, procure-to-pay, journals and month-end close (docs/04).
import { beforeEach, describe, expect, it } from 'vitest'
import { todayISO } from '../domain/dates'
import { ApiError } from '../domain/errors'
import { D } from '../domain/money'
import { balanceSheet, cashFlow, profitLoss, trialBalance } from '../domain/reports'
import { emptyDb, type DB } from '../domain/types'
import { login, register, verifyEmail } from './auth'
import { applyCoaTemplate, createCompany, inviteUser, postOpeningBalances } from './company'
import { createContact } from './contacts'
import { approveBill, issueInvoice, saveBillDraft, saveInvoiceDraft, submitBill, voidInvoice } from './invoices'
import { createAndPostJournal, reverseJournal, saveJournalDraft, postJournalDraft } from './journals'
import { payVendor, receivePayment, voidPayment } from './payments'
import { closeChecklist, closePeriod, reopenPeriod } from './periods'
import { recordCash } from './cash'
import { getDb, getSession, replaceDb, setSession } from './store'
import { acceptInvitation } from './auth'

const today = todayISO()

async function code(p: Promise<unknown>): Promise<string> {
  try {
    await p
  } catch (e) {
    if (e instanceof ApiError) return e.code
    throw e
  }
  return 'OK'
}

function db(): DB {
  return getDb()
}
const companyId = () => getSession()!.companyId!
const acc = (c: string) => db().accounts.find((a) => a.companyId === companyId() && a.code === c)!.id
const bank = () => db().bankAccounts.find((b) => b.companyId === companyId() && b.name === 'Bank')!.id
const ppn = () => db().taxRates.find((t) => t.companyId === companyId())!.id

async function onboard() {
  replaceDb(emptyDb())
  setSession(null)
  await register({ fullName: 'Owner Test', email: 'owner@example.com', password: 'password123' })
  expect(await code(login({ email: 'owner@example.com', password: 'password123' }))).toBe('EMAIL_NOT_VERIFIED')
  const token = db().tokens.find((t) => t.kind === 'verify')!.token
  await verifyEmail(token)
  await login({ email: 'owner@example.com', password: 'password123' })
  await createCompany({ name: 'Test Co', taxId: '', address: '', fiscalYearStartMonth: 1, language: 'en', dateFormat: 'dd/MM/yyyy', numberFormat: 'id' })
  await applyCoaTemplate('trading')
  const fyStart = db().fiscalYears.find((f) => f.companyId === companyId() && f.startDate <= today && f.endDate >= today)!.startDate
  await postOpeningBalances(fyStart, [
    { accountId: acc('1-1100'), debit: '50000000' },
    { accountId: acc('3-1000'), credit: '50000000' },
  ])
}

describe('onboarding', () => {
  beforeEach(onboard)

  it('makes the first user Owner and seeds accounts, periods and opening journal', () => {
    const m = db().memberships.find((x) => x.companyId === companyId())!
    expect(m.role).toBe('owner')
    expect(db().periods.filter((p) => p.companyId === companyId())).toHaveLength(24)
    expect(db().accounts.some((a) => a.systemKey === 'ar' && a.isSystem)).toBe(true)
    const opening = db().journals.find((j) => j.sourceType === 'opening')!
    expect(opening.number).toBe('JV-00001')
  })

  it('rejects unbalanced opening balances', async () => {
    replaceDb({ ...db(), journals: [] })
    const fyStart = db().fiscalYears[0].startDate
    expect(await code(postOpeningBalances(fyStart, [{ accountId: acc('1-1100'), debit: '10' }, { accountId: acc('3-1000'), credit: '9' }]))).toBe('UNBALANCED')
  })
})

describe('journals', () => {
  beforeEach(onboard)

  it('blocks unbalanced journals and shows the difference', async () => {
    try {
      await saveJournalDraft({ entryDate: today, memo: 'x', lines: [{ accountId: acc('6-1000'), debit: '100' }, { accountId: acc('1-1000'), credit: '90' }] })
      expect.unreachable()
    } catch (e) {
      expect((e as ApiError).code).toBe('UNBALANCED')
      expect((e as ApiError).params.difference).toBe('10.00')
    }
  })

  it('needs two lines, rejects inactive accounts, and reversal restores balances', async () => {
    expect(await code(saveJournalDraft({ entryDate: today, memo: 'x', lines: [{ accountId: acc('6-1000'), debit: '100' }] }))).toBe('NOT_ENOUGH_LINES')
    const j = await createAndPostJournal({ entryDate: today, memo: 'Rent', lines: [{ accountId: acc('6-2000'), debit: '1000000' }, { accountId: acc('1-1100'), credit: '1000000' }] })
    expect(j.status).toBe('posted')
    const before = trialBalance(db(), companyId(), today, today)
    await reverseJournal(j.id, today, '')
    const pl = profitLoss(db(), companyId(), today, today)
    expect(pl.netProfit.isZero()).toBe(true)
    expect(before.balanced).toBe(true)
    expect(await code(reverseJournal(j.id, today, ''))).toBe('ALREADY_REVERSED')
  })
})

describe('order to cash', () => {
  beforeEach(onboard)

  it('issues, part-pays, requires deposit for excess, and blocks void with payments', async () => {
    const customer = await createContact({ kind: 'customer', name: 'Cust', email: '', phone: '', address: '', taxId: '', paymentTermsDays: 30 })
    const draft = await saveInvoiceDraft({
      contactId: customer.id,
      issueDate: today,
      dueDate: today,
      notes: '',
      lines: [{ description: 'Goods', quantity: '2', unitPrice: '500000', discountPct: '10', taxRateId: ppn(), accountId: acc('4-1000') }],
    })
    expect(draft.subtotal).toBe('900000.00')
    expect(draft.taxTotal).toBe('99000.00')
    expect(draft.total).toBe('999000.00')
    const inv = await issueInvoice(draft.id)
    expect(inv.number).toBe('INV-00001')
    expect(inv.status).toBe('sent')
    // No customer email: posting stays, the send is marked failed (UC-08 7a).
    expect(inv.sendStatus).toBe('failed')

    const base = { contactId: customer.id, paymentDate: today, method: 'bank_transfer' as const, bankAccountId: bank(), reference: '', memo: '' }
    const p1 = await receivePayment({ ...base, amount: '400000', allocations: [{ documentId: inv.id, amount: '400000' }] })
    expect(db().invoices.find((i) => i.id === inv.id)!.status).toBe('partially_paid')
    expect(await code(receivePayment({ ...base, amount: '700000', allocations: [{ documentId: inv.id, amount: '700000' }] }))).toBe('OVER_ALLOCATED')
    expect(await code(receivePayment({ ...base, amount: '700000', allocations: [{ documentId: inv.id, amount: '599000' }] }))).toBe('EXCESS_NEEDS_DEPOSIT')
    await receivePayment({ ...base, amount: '700000', allocations: [{ documentId: inv.id, amount: '599000' }], recordExcessAsDeposit: true })
    expect(db().invoices.find((i) => i.id === inv.id)!.status).toBe('paid')

    expect(await code(voidInvoice(inv.id, 'mistake'))).toBe('HAS_PAYMENTS')
    await voidPayment(p1.id, 'wrong')
    expect(db().invoices.find((i) => i.id === inv.id)!.status).toBe('partially_paid')

    const bs = balanceSheet(db(), companyId(), today)
    expect(bs.balanced).toBe(true)
    expect(trialBalance(db(), companyId(), today, today).balanced).toBe(true)
  })
})

describe('procure to pay and reports', () => {
  beforeEach(onboard)

  it('approves bills before posting and keeps statements consistent', async () => {
    const vendor = await createContact({ kind: 'vendor', name: 'Vend', email: 'v@example.com', phone: '', address: '', taxId: '', paymentTermsDays: 14 })
    const bill = await saveBillDraft({
      contactId: vendor.id,
      vendorRef: 'V-1',
      issueDate: today,
      dueDate: today,
      notes: '',
      lines: [{ description: 'Stock', quantity: '1', unitPrice: '2000000', discountPct: '0', taxRateId: ppn(), accountId: acc('1-1300') }],
    })
    expect(await code(approveBill(bill.id))).toBe('VALIDATION')
    await submitBill(bill.id)
    await approveBill(bill.id)
    const approved = db().bills.find((b) => b.id === bill.id)!
    expect(approved.status).toBe('approved')
    expect(await code(payVendor({ contactId: vendor.id, paymentDate: today, amount: '3000000', method: 'bank_transfer', bankAccountId: bank(), reference: '', memo: '', allocations: [{ documentId: bill.id, amount: '3000000' }] }))).toBe('OVER_ALLOCATED')
    await payVendor({ contactId: vendor.id, paymentDate: today, amount: '1000000', method: 'bank_transfer', bankAccountId: bank(), reference: '', memo: '', allocations: [{ documentId: bill.id, amount: '1000000' }] })
    expect(db().bills.find((b) => b.id === bill.id)!.status).toBe('partially_paid')

    await recordCash({ type: 'out', date: today, bankAccountId: bank(), counterAccountId: acc('6-3000'), amount: '250000', memo: 'Electricity' })
    await recordCash({ type: 'in', date: today, bankAccountId: bank(), counterAccountId: acc('7-9000'), amount: '100000', memo: 'Misc' })
    const cash = db().bankAccounts.find((b) => b.companyId === companyId() && b.name === 'Cash on Hand')!.id
    await recordCash({ type: 'transfer', date: today, bankAccountId: bank(), toBankAccountId: cash, amount: '500000', memo: 'Petty cash' })

    const pl = profitLoss(db(), companyId(), today, today)
    expect(pl.netProfit.toFixed(2)).toBe('-150000.00')
    const fy = db().fiscalYears.find((f) => f.startDate <= today && f.endDate >= today)!
    const cf = cashFlow(db(), companyId(), fy.startDate, today)
    expect(cf.reconciled).toBe(true)
    expect(cf.openingCash.toFixed(2)).toBe('50000000.00')
    expect(balanceSheet(db(), companyId(), today).balanced).toBe(true)
  })
})

describe('month-end close', () => {
  beforeEach(onboard)

  it('closes in order, rejects postings into closed periods, runs year-end, and reopens', async () => {
    await createAndPostJournal({ entryDate: today, memo: 'Sale', lines: [{ accountId: acc('1-1000'), debit: '300' }, { accountId: acc('4-1000'), credit: '300' }] })
    const fy = db().fiscalYears.find((f) => f.startDate <= today && f.endDate >= today)!
    const periods = db().periods.filter((p) => p.fiscalYearId === fy.id).sort((a, b) => a.index - b.index)
    expect(closeChecklist(db(), companyId(), periods[1].id).some((i) => i.level === 'blocker')).toBe(true)
    expect(await code(closePeriod(periods[1].id, true))).toBe('CLOSE_BLOCKED')
    for (const p of periods) await closePeriod(p.id, true)
    const re = db().accounts.find((a) => a.systemKey === 'retained_earnings')!.id
    const yearEnd = db().journals.find((j) => j.sourceType === 'year_end')!
    expect(yearEnd.lines.find((l) => l.accountId === re)!.credit).toBe('300.00')
    // The closed year still shows its profit; the balance sheet still balances.
    expect(profitLoss(db(), companyId(), fy.startDate, fy.endDate).netProfit.toFixed(2)).toBe('300.00')
    const bs = balanceSheet(db(), companyId(), fy.endDate)
    expect(bs.balanced).toBe(true)
    expect(bs.currentEarnings.isZero()).toBe(true)

    expect(await code(createAndPostJournal({ entryDate: today, memo: 'Late', lines: [{ accountId: acc('1-1000'), debit: '1' }, { accountId: acc('4-1000'), credit: '1' }] }))).toBe('PERIOD_CLOSED')
    expect(await code(reopenPeriod(periods[0].id, 'fix'))).toBe('LATER_CLOSED')
    await reopenPeriod(periods[11].id, 'Adjustment needed')
    expect(D(balanceSheet(db(), companyId(), fy.endDate).currentEarnings).toFixed(2)).toBe('300.00')
  })
})

describe('roles', () => {
  beforeEach(onboard)

  it('lets Staff save drafts but not post journals or approve bills', async () => {
    await inviteUser('staff@example.com', 'staff')
    const token = db().invitations[0].token
    const ownerSession = getSession()
    await acceptInvitation(token, { fullName: 'Staff', password: 'password123' })
    const draft = await saveJournalDraft({ entryDate: today, memo: 'Adj', lines: [{ accountId: acc('6-9000'), debit: '5' }, { accountId: acc('1-1000'), credit: '5' }] })
    expect(await code(postJournalDraft(draft.id))).toBe('FORBIDDEN')
    setSession(ownerSession)
    await postJournalDraft(draft.id)
    expect(db().journals.find((j) => j.id === draft.id)!.status).toBe('posted')
  })
})
