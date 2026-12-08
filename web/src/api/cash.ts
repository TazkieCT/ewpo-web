import { isValidISODate } from '../domain/dates'
import { fail } from '../domain/errors'
import { newId, nowTs } from '../domain/ids'
import { audit, getJournal, nextNumber, postJournal, postReversal } from '../domain/ledger'
import { D, money } from '../domain/money'
import type { BankAccount, CashTransaction, DB, ID, ISODate } from '../domain/types'
import { ctxFor, findIn, requireText } from './core'
import { transact } from './store'

function nextAccountCode(db: DB, companyId: ID, series: '1-10' | '1-11'): string {
  for (let n = 1; n < 100; n++) {
    const code = `${series}${String(n).padStart(2, '0')}`
    if (!db.accounts.some((a) => a.companyId === companyId && a.code === code)) return code
  }
  fail('NO_CODE', 'No free account code is left in this range. Create the account in the chart of accounts first.')
}

export interface BankAccountInput {
  kind: 'cash' | 'bank'
  name: string
  bankName: string
  accountNumber: string
}

// FR-050. Each cash or bank account gets its own ledger account.
export async function createBankAccount(input: BankAccountInput): Promise<BankAccount> {
  return transact((db) => {
    const ctx = ctxFor(db, 'bankaccounts.edit')
    const name = requireText(input.name, 'name', 'Name')
    const code = nextAccountCode(db, ctx.companyId, input.kind === 'cash' ? '1-10' : '1-11')
    const account = { id: newId(), companyId: ctx.companyId, code, name, type: 'asset' as const, subtype: input.kind, isSystem: false, isActive: true }
    db.accounts.push(account)
    const bank: BankAccount = {
      id: newId(),
      companyId: ctx.companyId,
      accountId: account.id,
      name,
      bankName: input.bankName.trim(),
      accountNumber: input.accountNumber.trim(),
      currency: 'IDR',
      isActive: true,
    }
    db.bankAccounts.push(bank)
    audit(db, ctx, 'create', 'bank_account', bank.id, `Created ${input.kind} account ${name} (${code})`, undefined, bank)
    return bank
  })
}

export async function updateBankAccount(id: ID, input: Omit<BankAccountInput, 'kind'> & { isActive: boolean }): Promise<void> {
  transact((db) => {
    const ctx = ctxFor(db, 'bankaccounts.edit')
    const bank = findIn(db.bankAccounts, ctx.companyId, id, 'Account')
    const name = requireText(input.name, 'name', 'Name')
    const before = { ...bank }
    Object.assign(bank, { name, bankName: input.bankName.trim(), accountNumber: input.accountNumber.trim(), isActive: input.isActive })
    const account = db.accounts.find((a) => a.id === bank.accountId)!
    account.name = name
    audit(db, ctx, 'update', 'bank_account', bank.id, `Updated account ${name}`, before, bank)
  })
}

export interface CashInput {
  type: 'in' | 'out' | 'transfer'
  date: ISODate
  bankAccountId: ID
  counterAccountId?: ID
  toBankAccountId?: ID
  amount: string
  memo: string
  contactId?: ID
}

// UC-13 and UC-14, default journals from docs/01 section 8.
export async function recordCash(input: CashInput): Promise<CashTransaction> {
  if (!isValidISODate(input.date)) fail('VALIDATION', 'Enter a valid date.', {}, [{ field: 'date', message: 'Enter a valid date.' }])
  if (!D(input.amount).isPositive() || D(input.amount).isZero()) fail('VALIDATION', 'The amount must be above zero.', {}, [{ field: 'amount', message: 'The amount must be above zero.' }])
  return transact((db) => {
    const ctx = ctxFor(db, 'cash.create')
    const memo = requireText(input.memo, 'memo', 'Description')
    const bank = findIn(db.bankAccounts, ctx.companyId, input.bankAccountId, 'Account')
    if (!bank.isActive) fail('VALIDATION', 'The account is inactive.')
    const amount = money(input.amount)
    const id = newId()
    const number = nextNumber(db, ctx.companyId, 'cash')
    let lines
    if (input.type === 'transfer') {
      if (!input.toBankAccountId) fail('VALIDATION', 'Choose the destination account.', {}, [{ field: 'toBankAccountId', message: 'Choose the destination account.' }])
      const to = findIn(db.bankAccounts, ctx.companyId, input.toBankAccountId, 'Account')
      if (to.id === bank.id) fail('VALIDATION', 'Source and destination must be different accounts.')
      if (!to.isActive) fail('VALIDATION', 'The account is inactive.')
      lines = [
        { accountId: to.accountId, debit: amount },
        { accountId: bank.accountId, credit: amount },
      ]
    } else {
      if (!input.counterAccountId) fail('VALIDATION', 'Choose a category.', {}, [{ field: 'counterAccountId', message: 'Choose a category.' }])
      const counter = findIn(db.accounts, ctx.companyId, input.counterAccountId, 'Account')
      // Receivables and payables move through invoices and bills; cash moves
      // between cash accounts are transfers.
      if (['cash', 'bank', 'receivable', 'payable'].includes(counter.subtype)) fail('VALIDATION', 'Choose an income, expense or other non-cash category.')
      lines =
        input.type === 'in'
          ? [
              { accountId: bank.accountId, debit: amount, contactId: input.contactId },
              { accountId: counter.id, credit: amount, contactId: input.contactId },
            ]
          : [
              { accountId: counter.id, debit: amount, contactId: input.contactId },
              { accountId: bank.accountId, credit: amount, contactId: input.contactId },
            ]
    }
    const journal = postJournal(db, ctx, {
      entryDate: input.date,
      memo: `${number}: ${memo}`,
      lines,
      sourceType: input.type === 'in' ? 'cash_in' : input.type === 'out' ? 'cash_out' : 'transfer',
      sourceId: id,
    })
    const txn: CashTransaction = {
      id,
      companyId: ctx.companyId,
      number,
      type: input.type,
      date: input.date,
      bankAccountId: bank.id,
      counterAccountId: input.type === 'transfer' ? undefined : input.counterAccountId,
      toBankAccountId: input.type === 'transfer' ? input.toBankAccountId : undefined,
      amount,
      memo,
      contactId: input.contactId || undefined,
      status: 'posted',
      journalId: journal.id,
      createdBy: ctx.userId,
      createdAt: nowTs(),
    }
    db.cashTransactions.push(txn)
    audit(db, ctx, 'create', 'cash', txn.id, `Recorded ${input.type === 'transfer' ? 'transfer' : `cash ${input.type}`} ${number} of ${amount}`, undefined, txn)
    return txn
  })
}

export async function voidCash(id: ID, reason: string): Promise<void> {
  transact((db) => {
    const ctx = ctxFor(db, 'documents.void')
    const txn = findIn(db.cashTransactions, ctx.companyId, id, 'Transaction')
    if (txn.status === 'void') fail('VALIDATION', 'This transaction is already void.')
    if (!reason.trim()) fail('VALIDATION', 'Give a reason for voiding.', {}, [{ field: 'reason', message: 'Give a reason for voiding.' }])
    const journal = getJournal(db, ctx.companyId, txn.journalId)
    const reversal = postReversal(db, ctx, journal, txn.date, `Void ${txn.number}: ${reason.trim()}`, 'cash_void', txn.id)
    txn.status = 'void'
    txn.voidJournalId = reversal.id
    audit(db, ctx, 'void', 'cash', txn.id, `Voided ${txn.number}: ${reason.trim()}`)
  })
}
