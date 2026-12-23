// Reports derive only from posted journal lines (decision D2 in docs/06).
import Decimal from 'decimal.js'
import { NORMAL_BALANCE } from './coaTemplates'
import { addDays } from './dates'
import { D } from './money'
import type { Account, AccountSubtype, DB, ID, ISODate, Journal, JournalLine, JournalSource } from './types'

interface Filter {
  from?: ISODate
  to?: ISODate
  exclude?: JournalSource[]
  only?: JournalSource[]
}

export interface Totals {
  debit: Decimal
  credit: Decimal
}

function postedJournals(db: DB, companyId: ID, f: Filter): Journal[] {
  return db.journals.filter(
    (j) =>
      j.companyId === companyId &&
      j.status === 'posted' &&
      (!f.from || j.entryDate >= f.from) &&
      (!f.to || j.entryDate <= f.to) &&
      (!f.exclude || !f.exclude.includes(j.sourceType)) &&
      (!f.only || f.only.includes(j.sourceType)),
  )
}

export function accountTotals(db: DB, companyId: ID, f: Filter): Map<ID, Totals> {
  const map = new Map<ID, Totals>()
  for (const j of postedJournals(db, companyId, f)) {
    for (const l of j.lines) {
      const t = map.get(l.accountId) ?? { debit: new Decimal(0), credit: new Decimal(0) }
      t.debit = t.debit.plus(D(l.debit))
      t.credit = t.credit.plus(D(l.credit))
      map.set(l.accountId, t)
    }
  }
  return map
}

// Balance on the account's normal side: positive means a normal balance.
export function normalBalance(account: Account, t: Totals | undefined): Decimal {
  if (!t) return new Decimal(0)
  return NORMAL_BALANCE[account.type] === 'debit' ? t.debit.minus(t.credit) : t.credit.minus(t.debit)
}

function companyAccounts(db: DB, companyId: ID): Account[] {
  return db.accounts.filter((a) => a.companyId === companyId).sort((a, b) => a.code.localeCompare(b.code))
}

export interface ReportRow {
  account: Account
  amount: Decimal
}

export interface ReportSection {
  key: string
  title: string
  rows: ReportRow[]
  total: Decimal
}

function section(key: string, title: string, accounts: Account[], totals: Map<ID, Totals>, subtypes: AccountSubtype[]): ReportSection {
  const rows = accounts
    .filter((a) => subtypes.includes(a.subtype))
    .map((a) => ({ account: a, amount: normalBalance(a, totals.get(a.id)) }))
    .filter((r) => !r.amount.isZero())
  return { key, title, rows, total: rows.reduce((acc, r) => acc.plus(r.amount), new Decimal(0)) }
}

export interface ProfitLoss {
  sections: ReportSection[]
  grossProfit: Decimal
  operatingProfit: Decimal
  netProfit: Decimal
  revenueTotal: Decimal
  expenseTotal: Decimal
}

// Year-end closing journals are excluded so a closed year still shows its result.
export function profitLoss(db: DB, companyId: ID, from: ISODate, to: ISODate): ProfitLoss {
  const accounts = companyAccounts(db, companyId)
  const totals = accountTotals(db, companyId, { from, to, exclude: ['year_end'] })
  const revenue = section('revenue', 'Revenue', accounts, totals, ['revenue'])
  const cogs = section('cogs', 'Cost of sales', accounts, totals, ['cogs'])
  const expenses = section('expense', 'Operating expenses', accounts, totals, ['expense'])
  const otherIncome = section('other_income', 'Other income', accounts, totals, ['other_income'])
  const otherExpense = section('other_expense', 'Other expenses', accounts, totals, ['other_expense'])
  const grossProfit = revenue.total.minus(cogs.total)
  const operatingProfit = grossProfit.minus(expenses.total)
  const netProfit = operatingProfit.plus(otherIncome.total).minus(otherExpense.total)
  return {
    sections: [revenue, cogs, expenses, otherIncome, otherExpense],
    grossProfit,
    operatingProfit,
    netProfit,
    revenueTotal: revenue.total.plus(otherIncome.total),
    expenseTotal: cogs.total.plus(expenses.total).plus(otherExpense.total),
  }
}

export interface BalanceSheet {
  assets: ReportSection[]
  liabilities: ReportSection[]
  equity: ReportSection
  currentEarnings: Decimal
  totalAssets: Decimal
  totalLiabilities: Decimal
  totalEquity: Decimal
  balanced: boolean
}

export function balanceSheet(db: DB, companyId: ID, asOf: ISODate): BalanceSheet {
  const accounts = companyAccounts(db, companyId)
  const totals = accountTotals(db, companyId, { to: asOf })
  const assets = [
    section('current_assets', 'Current assets', accounts, totals, ['cash', 'bank', 'receivable', 'inventory', 'current_asset']),
    section('fixed_assets', 'Fixed assets', accounts, totals, ['fixed_asset']),
  ]
  const liabilities = [
    section('current_liabilities', 'Current liabilities', accounts, totals, ['payable', 'current_liability']),
    section('long_term_liabilities', 'Long-term liabilities', accounts, totals, ['long_term_liability']),
  ]
  const equity = section('equity', 'Equity', accounts, totals, ['equity', 'retained_earnings'])
  // Profit not yet moved to Retained Earnings by a year-end close.
  const currentEarnings = accounts
    .filter((a) => a.type === 'revenue' || a.type === 'expense')
    .reduce((acc, a) => {
      const t = totals.get(a.id)
      return t ? acc.plus(t.credit.minus(t.debit)) : acc
    }, new Decimal(0))
  const totalAssets = assets.reduce((acc, s) => acc.plus(s.total), new Decimal(0))
  const totalLiabilities = liabilities.reduce((acc, s) => acc.plus(s.total), new Decimal(0))
  const totalEquity = equity.total.plus(currentEarnings)
  return {
    assets,
    liabilities,
    equity,
    currentEarnings,
    totalAssets,
    totalLiabilities,
    totalEquity,
    balanced: totalAssets.equals(totalLiabilities.plus(totalEquity)),
  }
}

export interface CashFlowLine {
  account: Account
  amount: Decimal
}

export interface CashFlow {
  netProfit: Decimal
  // Depreciation and similar: fixed-asset movements with no cash behind them.
  nonCash: Decimal
  operating: CashFlowLine[]
  investing: CashFlowLine[]
  financing: CashFlowLine[]
  operatingTotal: Decimal
  investingTotal: Decimal
  financingTotal: Decimal
  netChange: Decimal
  openingCash: Decimal
  closingCash: Decimal
  reconciled: boolean
}

const OPERATING: AccountSubtype[] = ['receivable', 'inventory', 'current_asset', 'payable', 'current_liability']
const INVESTING: AccountSubtype[] = ['fixed_asset']
const FINANCING: AccountSubtype[] = ['long_term_liability', 'equity', 'retained_earnings']
const CASH: AccountSubtype[] = ['cash', 'bank']

// Fixed-asset movements in journals that touch profit and loss and no cash or
// bank account: depreciation, write-offs, gains and losses on disposal.
function nonCashFixed(db: DB, companyId: ID, accounts: Account[], f: Filter): Map<ID, Totals> {
  const byId = new Map(accounts.map((a) => [a.id, a]))
  const map = new Map<ID, Totals>()
  for (const j of postedJournals(db, companyId, f)) {
    const subtypes = j.lines.map((l) => byId.get(l.accountId))
    if (!subtypes.some((a) => a && (a.type === 'revenue' || a.type === 'expense'))) continue
    if (subtypes.some((a) => a && CASH.includes(a.subtype))) continue
    for (const l of j.lines) {
      if (byId.get(l.accountId)?.subtype !== 'fixed_asset') continue
      const t = map.get(l.accountId) ?? { debit: new Decimal(0), credit: new Decimal(0) }
      t.debit = t.debit.plus(D(l.debit))
      t.credit = t.credit.plus(D(l.credit))
      map.set(l.accountId, t)
    }
  }
  return map
}

// Indirect method (FR-102). Opening-balance journals are treated as part of the
// opening position, not as movements; year-end closing journals are internal
// to equity and excluded. Depreciation is added back under operating: only
// cash spent on or received for fixed assets is investing (matches the API).
export function cashFlow(db: DB, companyId: ID, from: ISODate, to: ISODate): CashFlow {
  const accounts = companyAccounts(db, companyId)
  const movement = accountTotals(db, companyId, { from, to, exclude: ['year_end', 'opening'] })
  const fixedNonCash = nonCashFixed(db, companyId, accounts, { from, to, exclude: ['year_end', 'opening'] })
  const before = accountTotals(db, companyId, { to: addDays(from, -1) })
  const openingInRange = accountTotals(db, companyId, { from, to, only: ['opening'] })
  const closing = accountTotals(db, companyId, { to })

  const pl = accounts
    .filter((a) => a.type === 'revenue' || a.type === 'expense')
    .reduce((acc, a) => {
      const t = movement.get(a.id)
      return t ? acc.plus(t.credit.minus(t.debit)) : acc
    }, new Decimal(0))

  // A rise in a non-cash asset uses cash; a rise in a liability or equity provides it.
  const credit = (m: Map<ID, Totals>, a: Account) => {
    const t = m.get(a.id)
    return t ? t.credit.minus(t.debit) : new Decimal(0)
  }
  const lines = (subtypes: AccountSubtype[], value: (a: Account) => Decimal) =>
    accounts
      .filter((a) => subtypes.includes(a.subtype))
      .map((a) => ({ account: a, amount: value(a) }))
      .filter((l) => !l.amount.isZero())

  const total = (ls: CashFlowLine[]) => ls.reduce((acc, l) => acc.plus(l.amount), new Decimal(0))
  const operating = lines(OPERATING, (a) => credit(movement, a))
  const investing = lines(INVESTING, (a) => credit(movement, a).minus(credit(fixedNonCash, a)))
  const financing = lines(FINANCING, (a) => credit(movement, a))
  const nonCash = total(lines(INVESTING, (a) => credit(fixedNonCash, a)))
  const operatingTotal = pl.plus(nonCash).plus(total(operating))
  const investingTotal = total(investing)
  const financingTotal = total(financing)
  const netChange = operatingTotal.plus(investingTotal).plus(financingTotal)

  const cashOf = (m: Map<ID, Totals>) =>
    accounts.filter((a) => CASH.includes(a.subtype)).reduce((acc, a) => acc.plus(normalBalance(a, m.get(a.id))), new Decimal(0))
  const openingCash = cashOf(before).plus(cashOf(openingInRange))
  const closingCash = cashOf(closing)

  return {
    netProfit: pl,
    nonCash,
    operating,
    investing,
    financing,
    operatingTotal,
    investingTotal,
    financingTotal,
    netChange,
    openingCash,
    closingCash,
    reconciled: openingCash.plus(netChange).equals(closingCash),
  }
}

export interface TrialBalanceRow {
  account: Account
  opening: Decimal
  debit: Decimal
  credit: Decimal
  closing: Decimal
}

export interface TrialBalance {
  rows: TrialBalanceRow[]
  totalDebit: Decimal
  totalCredit: Decimal
  closingDebit: Decimal
  closingCredit: Decimal
  balanced: boolean
}

// Opening and closing are shown debit-positive; the closing balance is split
// into debit and credit columns so the totals prove the books balance.
export function trialBalance(db: DB, companyId: ID, from: ISODate, to: ISODate): TrialBalance {
  const accounts = companyAccounts(db, companyId)
  const before = accountTotals(db, companyId, { to: addDays(from, -1) })
  const inRange = accountTotals(db, companyId, { from, to })
  const rows: TrialBalanceRow[] = []
  for (const a of accounts) {
    const b = before.get(a.id)
    const m = inRange.get(a.id)
    const opening = b ? b.debit.minus(b.credit) : new Decimal(0)
    const debit = m?.debit ?? new Decimal(0)
    const credit = m?.credit ?? new Decimal(0)
    const closing = opening.plus(debit).minus(credit)
    if (opening.isZero() && debit.isZero() && credit.isZero()) continue
    rows.push({ account: a, opening, debit, credit, closing })
  }
  const totalDebit = rows.reduce((acc, r) => acc.plus(r.debit), new Decimal(0))
  const totalCredit = rows.reduce((acc, r) => acc.plus(r.credit), new Decimal(0))
  const closingDebit = rows.reduce((acc, r) => (r.closing.isPositive() ? acc.plus(r.closing) : acc), new Decimal(0))
  const closingCredit = rows.reduce((acc, r) => (r.closing.isNegative() ? acc.plus(r.closing.abs()) : acc), new Decimal(0))
  return { rows, totalDebit, totalCredit, closingDebit, closingCredit, balanced: totalDebit.equals(totalCredit) && closingDebit.equals(closingCredit) }
}

export interface LedgerEntry {
  journal: Journal
  line: JournalLine
  debit: Decimal
  credit: Decimal
  running: Decimal
}

export interface GeneralLedger {
  account: Account
  opening: Decimal
  entries: LedgerEntry[]
  closing: Decimal
  totalDebit: Decimal
  totalCredit: Decimal
}

export function generalLedger(db: DB, companyId: ID, accountId: ID, from: ISODate, to: ISODate): GeneralLedger | undefined {
  const account = db.accounts.find((a) => a.id === accountId && a.companyId === companyId)
  if (!account) return undefined
  const sign = NORMAL_BALANCE[account.type] === 'debit' ? 1 : -1
  const before = accountTotals(db, companyId, { to: addDays(from, -1) }).get(accountId)
  const opening = normalBalance(account, before)
  let running = opening
  const entries: LedgerEntry[] = []
  const journals = postedJournals(db, companyId, { from, to }).sort(
    (a, b) => a.entryDate.localeCompare(b.entryDate) || (a.number ?? '').localeCompare(b.number ?? ''),
  )
  let totalDebit = new Decimal(0)
  let totalCredit = new Decimal(0)
  for (const j of journals) {
    for (const line of j.lines) {
      if (line.accountId !== accountId) continue
      const debit = D(line.debit)
      const credit = D(line.credit)
      totalDebit = totalDebit.plus(debit)
      totalCredit = totalCredit.plus(credit)
      running = running.plus(debit.minus(credit).times(sign))
      entries.push({ journal: j, line, debit, credit, running })
    }
  }
  return { account, opening, entries, closing: running, totalDebit, totalCredit }
}
