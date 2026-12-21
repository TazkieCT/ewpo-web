// Accounting standard, tax profile and fiscal attributes from the reference
// documents in docs/ (PRD FR-015, FR-016, FR-024; data model section 5).
import type { AccountingStandard, AccountType, Company, FiscalStatus, ValuationMethod } from './types'

export const STANDARDS: AccountingStandard[] = ['SAK_EP', 'PSAK', 'SAK_EMKM']
export const FISCAL_STATUSES: FiscalStatus[] = ['DEDUCTIBLE', 'NONDEDUCTIBLE_PERM', 'TEMP_DIFF', 'NON_TAXABLE']
export const FISCAL_STATUS_LABEL: Record<FiscalStatus, string> = {
  DEDUCTIBLE: 'Recognized for tax (deductible)',
  NONDEDUCTIBLE_PERM: 'Permanent difference (positive correction)',
  TEMP_DIFF: 'Temporary difference',
  NON_TAXABLE: 'Not taxable or final tax (negative correction)',
}

export const VALUATION_METHODS: ValuationMethod[] = ['HISTORICAL_COST', 'FAIR_VALUE']

// Tax object codes named in the reference guide: PPN and PPh 21, 23, 26, 4(2).
export const TAX_OBJECT_CODES = ['PPN', 'PPh 21', 'PPh 23', 'PPh 26', 'PPh 4(2)']

export const STANDARD_LABEL: Record<AccountingStandard, string> = {
  PSAK: 'PSAK',
  SAK_EP: 'SAK EP',
  SAK_EMKM: 'SAK EMKM',
}

// Data saved before these fields existed behaves as it did then: SAK EP and PKP,
// so VAT stays available on existing documents.
export function companyStandard(company: Pick<Company, 'accountingStandard'> | undefined): AccountingStandard {
  return company?.accountingStandard ?? 'SAK_EP'
}

export function companyIsPkp(company: Pick<Company, 'isPkp'> | undefined): boolean {
  return company?.isPkp ?? true
}

// The reference ERD: historical cost under SAK EP, fair value only under PSAK.
export function defaultValuation(): ValuationMethod {
  return 'HISTORICAL_COST'
}

export function allowsFairValue(standard: AccountingStandard): boolean {
  return standard === 'PSAK'
}

// NPWP in the 16-digit Coretax format (FR-016). Separators are allowed on input.
export function npwpDigits(value: string): string {
  return value.replace(/[.\-\s]/g, '')
}

export function isValidNpwp(value: string): boolean {
  return /^\d{16}$/.test(npwpDigits(value))
}

// Accounts on the profit and loss carry a fiscal status; balance sheet accounts do not need one.
export function needsFiscalStatus(type: AccountType): boolean {
  return type === 'revenue' || type === 'expense'
}
