import { SUBTYPES_BY_TYPE } from '../domain/coaTemplates'
import { allowsFairValue, companyStandard, FISCAL_STATUSES, needsFiscalStatus, STANDARD_LABEL } from '../domain/compliance'
import { fail } from '../domain/errors'
import { newId } from '../domain/ids'
import { audit } from '../domain/ledger'
import type { Account, AccountSubtype, AccountType, DB, FiscalStatus, ID, ValuationMethod } from '../domain/types'
import { ctxFor, findIn, requireText } from './core'
import { transact } from './store'

export interface AccountInput {
  code: string
  name: string
  type: AccountType
  subtype: AccountSubtype
  parentId?: ID
  description?: string
  // FR-024
  fiscalStatus?: FiscalStatus
  taxObjectCode?: string
  valuationMethod?: ValuationMethod
}

// FR-024: fiscal status, tax object code and valuation method. Fair value is
// only for PSAK companies (reference ERD, chart_of_accounts.valuation_method).
function complianceFields(db: DB, companyId: ID, input: AccountInput) {
  if (input.fiscalStatus && !FISCAL_STATUSES.includes(input.fiscalStatus)) fail('VALIDATION', 'Choose a valid fiscal status.')
  const standard = companyStandard(db.companies.find((c) => c.id === companyId))
  if (input.valuationMethod === 'FAIR_VALUE' && !allowsFairValue(standard)) {
    fail('FAIR_VALUE_NOT_ALLOWED', 'Fair value is only available under PSAK. This company uses {standard}.', { standard: STANDARD_LABEL[standard] }, [
      { field: 'valuationMethod', message: 'Fair value is only available under PSAK. This company uses {standard}.', params: { standard: STANDARD_LABEL[standard] } },
    ])
  }
  const taxObjectCode = input.taxObjectCode?.trim() || undefined
  if (taxObjectCode && taxObjectCode.length > 15) fail('VALIDATION', 'Keep the tax object code to 15 characters or fewer.', {}, [{ field: 'taxObjectCode', message: 'Keep the tax object code to 15 characters or fewer.' }])
  return {
    fiscalStatus: needsFiscalStatus(input.type) ? input.fiscalStatus || undefined : undefined,
    taxObjectCode,
    valuationMethod: input.valuationMethod ?? 'HISTORICAL_COST',
  }
}

export function accountInUse(db: DB, accountId: ID): boolean {
  return (
    db.journals.some((j) => j.lines.some((l) => l.accountId === accountId)) ||
    db.invoices.some((i) => i.lines.some((l) => l.accountId === accountId)) ||
    db.bills.some((b) => b.lines.some((l) => l.accountId === accountId)) ||
    db.bankAccounts.some((b) => b.accountId === accountId) ||
    db.taxRates.some((t) => t.payableAccountId === accountId || t.receivableAccountId === accountId) ||
    db.cashTransactions.some((c) => c.counterAccountId === accountId)
  )
}

function validate(db: DB, companyId: ID, input: AccountInput, id?: ID) {
  const code = requireText(input.code, 'code', 'Code')
  requireText(input.name, 'name', 'Name')
  if (!/^[0-9A-Za-z.\-]{1,20}$/.test(code)) fail('VALIDATION', 'Use digits, letters, dots or dashes in the code (up to 20).', {}, [{ field: 'code', message: 'Use digits, letters, dots or dashes in the code (up to 20).' }])
  if (db.accounts.some((a) => a.companyId === companyId && a.code === code && a.id !== id)) {
    fail('CODE_TAKEN', 'Account code {code} is already used.', { code }, [{ field: 'code', message: 'Account code {code} is already used.', params: { code } }])
  }
  if (!SUBTYPES_BY_TYPE[input.type].includes(input.subtype)) fail('VALIDATION', 'The category does not match the account type.')
  if (input.subtype === 'retained_earnings') fail('VALIDATION', 'Only the system Retained Earnings account can use this category.')
  if (input.parentId) {
    const parent = findIn(db.accounts, companyId, input.parentId, 'Parent account')
    if (parent.type !== input.type) fail('VALIDATION', 'The parent account must be of the same type.')
    if (parent.id === id) fail('VALIDATION', 'An account cannot be its own parent.')
  }
}

export async function createAccount(input: AccountInput): Promise<Account> {
  return transact((db) => {
    const ctx = ctxFor(db, 'accounts.edit')
    validate(db, ctx.companyId, input)
    const compliance = complianceFields(db, ctx.companyId, input)
    const account: Account = {
      id: newId(),
      companyId: ctx.companyId,
      code: input.code.trim(),
      name: input.name.trim(),
      type: input.type,
      subtype: input.subtype,
      parentId: input.parentId || undefined,
      description: input.description?.trim() || undefined,
      isSystem: false,
      isActive: true,
      ...compliance,
    }
    db.accounts.push(account)
    audit(db, ctx, 'create', 'account', account.id, `Created account ${account.code} ${account.name}`, undefined, account)
    return account
  })
}

export async function updateAccount(id: ID, input: AccountInput): Promise<void> {
  transact((db) => {
    const ctx = ctxFor(db, 'accounts.edit')
    const account = findIn(db.accounts, ctx.companyId, id, 'Account')
    const typeChanged = account.type !== input.type || account.subtype !== input.subtype
    if (account.isSystem && typeChanged) fail('SYSTEM_ACCOUNT', 'The type of a system account cannot change.')
    if (typeChanged && account.type !== input.type && accountInUse(db, id)) fail('IN_USE', 'This account has transactions, so its type cannot change.')
    if (!account.isSystem) validate(db, ctx.companyId, input, id)
    else {
      requireText(input.name, 'name', 'Name')
      if (db.accounts.some((a) => a.companyId === ctx.companyId && a.code === input.code.trim() && a.id !== id)) fail('CODE_TAKEN', 'Account code {code} is already used.', { code: input.code })
    }
    const compliance = complianceFields(db, ctx.companyId, input)
    const before = { ...account }
    Object.assign(account, {
      ...compliance,
      code: input.code.trim(),
      name: input.name.trim(),
      type: account.isSystem ? account.type : input.type,
      subtype: account.isSystem ? account.subtype : input.subtype,
      parentId: input.parentId || undefined,
      description: input.description?.trim() || undefined,
    })
    audit(db, ctx, 'update', 'account', account.id, `Updated account ${account.code}`, before, account)
  })
}

// FR-021 / FR-022: accounts with transactions are deactivated, never deleted;
// system accounts are neither.
export async function setAccountActive(id: ID, active: boolean): Promise<void> {
  transact((db) => {
    const ctx = ctxFor(db, 'accounts.edit')
    const account = findIn(db.accounts, ctx.companyId, id, 'Account')
    if (account.isSystem && !active) fail('SYSTEM_ACCOUNT', 'System accounts cannot be deactivated.')
    if (!active && db.bankAccounts.some((b) => b.accountId === id && b.isActive)) fail('IN_USE', 'Deactivate the linked cash or bank account first.')
    account.isActive = active
    audit(db, ctx, active ? 'reactivate' : 'deactivate', 'account', account.id, `${active ? 'Reactivated' : 'Deactivated'} account ${account.code}`)
  })
}

export async function deleteAccount(id: ID): Promise<void> {
  transact((db) => {
    const ctx = ctxFor(db, 'accounts.edit')
    const account = findIn(db.accounts, ctx.companyId, id, 'Account')
    if (account.isSystem) fail('SYSTEM_ACCOUNT', 'System accounts cannot be deleted.')
    if (accountInUse(db, id)) fail('IN_USE', 'This account is used by transactions or documents. Deactivate it instead.')
    if (db.accounts.some((a) => a.parentId === id)) fail('IN_USE', 'This account has child accounts. Move or delete them first.')
    db.accounts = db.accounts.filter((a) => a.id !== id)
    audit(db, ctx, 'delete', 'account', id, `Deleted account ${account.code} ${account.name}`, account)
  })
}
