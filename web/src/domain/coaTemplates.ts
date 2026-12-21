import type { AccountSubtype, AccountType, CoaTemplate, SystemKey } from './types'

export interface TemplateAccount {
  code: string
  name: { en: string; id: string }
  type: AccountType
  subtype: AccountSubtype
  systemKey?: SystemKey
  taxObjectCode?: string
}

// Base list from docs/05 section 7, extended with the accounts the MVP flows
// need (customer deposits for overpayments, fixed assets, a long-term loan).
const base: TemplateAccount[] = [
  { code: '1-1000', name: { en: 'Cash on Hand', id: 'Kas' }, type: 'asset', subtype: 'cash' },
  { code: '1-1100', name: { en: 'Bank', id: 'Bank' }, type: 'asset', subtype: 'bank' },
  { code: '1-1200', name: { en: 'Accounts Receivable', id: 'Piutang Usaha' }, type: 'asset', subtype: 'receivable', systemKey: 'ar' },
  { code: '1-1400', name: { en: 'VAT Receivable', id: 'PPN Masukan' }, type: 'asset', subtype: 'current_asset', systemKey: 'vat_receivable', taxObjectCode: 'PPN' },
  { code: '1-1500', name: { en: 'Prepaid Expenses', id: 'Biaya Dibayar di Muka' }, type: 'asset', subtype: 'current_asset' },
  { code: '1-2000', name: { en: 'Equipment', id: 'Peralatan' }, type: 'asset', subtype: 'fixed_asset' },
  { code: '1-2100', name: { en: 'Accumulated Depreciation', id: 'Akumulasi Penyusutan' }, type: 'asset', subtype: 'fixed_asset' },
  { code: '2-1000', name: { en: 'Accounts Payable', id: 'Utang Usaha' }, type: 'liability', subtype: 'payable', systemKey: 'ap' },
  { code: '2-1100', name: { en: 'VAT Payable', id: 'PPN Keluaran' }, type: 'liability', subtype: 'current_liability', systemKey: 'vat_payable', taxObjectCode: 'PPN' },
  { code: '2-1200', name: { en: 'Withholding Tax Payable', id: 'Utang PPh' }, type: 'liability', subtype: 'current_liability', taxObjectCode: 'PPh 23' },
  { code: '2-1300', name: { en: 'Customer Deposits', id: 'Uang Muka Pelanggan' }, type: 'liability', subtype: 'current_liability', systemKey: 'customer_deposits' },
  { code: '2-1400', name: { en: 'Accrued Expenses', id: 'Biaya yang Masih Harus Dibayar' }, type: 'liability', subtype: 'current_liability' },
  { code: '2-2000', name: { en: 'Bank Loan', id: 'Utang Bank' }, type: 'liability', subtype: 'long_term_liability' },
  { code: '3-1000', name: { en: "Owner's Capital", id: 'Modal Pemilik' }, type: 'equity', subtype: 'equity' },
  { code: '3-1100', name: { en: "Owner's Drawings", id: 'Prive' }, type: 'equity', subtype: 'equity' },
  { code: '3-2000', name: { en: 'Retained Earnings', id: 'Laba Ditahan' }, type: 'equity', subtype: 'retained_earnings', systemKey: 'retained_earnings' },
  { code: '7-1000', name: { en: 'Interest Income', id: 'Pendapatan Bunga' }, type: 'revenue', subtype: 'other_income' },
  { code: '7-9000', name: { en: 'Other Income', id: 'Pendapatan Lain-lain' }, type: 'revenue', subtype: 'other_income' },
  { code: '6-1000', name: { en: 'Salaries Expense', id: 'Beban Gaji' }, type: 'expense', subtype: 'expense' },
  { code: '6-2000', name: { en: 'Rent Expense', id: 'Beban Sewa' }, type: 'expense', subtype: 'expense' },
  { code: '6-3000', name: { en: 'Utilities Expense', id: 'Beban Listrik, Air dan Telepon' }, type: 'expense', subtype: 'expense' },
  { code: '6-4000', name: { en: 'Office Supplies Expense', id: 'Beban Perlengkapan Kantor' }, type: 'expense', subtype: 'expense' },
  { code: '6-5000', name: { en: 'Depreciation Expense', id: 'Beban Penyusutan' }, type: 'expense', subtype: 'expense' },
  { code: '6-6000', name: { en: 'Transport Expense', id: 'Beban Transportasi' }, type: 'expense', subtype: 'expense' },
  { code: '6-9000', name: { en: 'Other Expenses', id: 'Beban Lain-lain' }, type: 'expense', subtype: 'expense' },
  { code: '8-1000', name: { en: 'Bank Charges', id: 'Biaya Administrasi Bank' }, type: 'expense', subtype: 'other_expense' },
]

const trading: TemplateAccount[] = [
  { code: '1-1300', name: { en: 'Inventory', id: 'Persediaan Barang Dagang' }, type: 'asset', subtype: 'inventory' },
  { code: '4-1000', name: { en: 'Sales Revenue', id: 'Pendapatan Penjualan' }, type: 'revenue', subtype: 'revenue' },
  { code: '4-1100', name: { en: 'Sales Discounts', id: 'Potongan Penjualan' }, type: 'revenue', subtype: 'revenue' },
  { code: '5-1000', name: { en: 'Cost of Goods Sold', id: 'Harga Pokok Penjualan' }, type: 'expense', subtype: 'cogs' },
  { code: '5-1100', name: { en: 'Freight In', id: 'Beban Angkut Pembelian' }, type: 'expense', subtype: 'cogs' },
]

const services: TemplateAccount[] = [
  { code: '4-2000', name: { en: 'Service Revenue', id: 'Pendapatan Jasa' }, type: 'revenue', subtype: 'revenue' },
  { code: '4-2100', name: { en: 'Consulting Revenue', id: 'Pendapatan Konsultasi' }, type: 'revenue', subtype: 'revenue' },
  { code: '5-2000', name: { en: 'Subcontractor Costs', id: 'Beban Subkontraktor' }, type: 'expense', subtype: 'cogs' },
]

const manufacturing: TemplateAccount[] = [
  { code: '1-1310', name: { en: 'Raw Materials', id: 'Persediaan Bahan Baku' }, type: 'asset', subtype: 'inventory' },
  { code: '1-1320', name: { en: 'Work in Process', id: 'Persediaan Barang Dalam Proses' }, type: 'asset', subtype: 'inventory' },
  { code: '1-1330', name: { en: 'Finished Goods', id: 'Persediaan Barang Jadi' }, type: 'asset', subtype: 'inventory' },
  { code: '1-2200', name: { en: 'Machinery', id: 'Mesin' }, type: 'asset', subtype: 'fixed_asset' },
  { code: '4-1000', name: { en: 'Sales Revenue', id: 'Pendapatan Penjualan' }, type: 'revenue', subtype: 'revenue' },
  { code: '5-1000', name: { en: 'Cost of Goods Sold', id: 'Harga Pokok Penjualan' }, type: 'expense', subtype: 'cogs' },
  { code: '5-3000', name: { en: 'Direct Labour', id: 'Beban Tenaga Kerja Langsung' }, type: 'expense', subtype: 'cogs' },
  { code: '5-4000', name: { en: 'Factory Overhead', id: 'Beban Overhead Pabrik' }, type: 'expense', subtype: 'cogs' },
]

export const COA_TEMPLATES: Record<CoaTemplate, TemplateAccount[]> = {
  trading: [...base, ...trading],
  services: [...base, ...services],
  manufacturing: [...base, ...manufacturing],
}

export function templateAccounts(template: CoaTemplate): TemplateAccount[] {
  return [...COA_TEMPLATES[template]].sort((a, b) => a.code.localeCompare(b.code))
}

export const NORMAL_BALANCE: Record<AccountType, 'debit' | 'credit'> = {
  asset: 'debit',
  expense: 'debit',
  liability: 'credit',
  equity: 'credit',
  revenue: 'credit',
}

export const SUBTYPES_BY_TYPE: Record<AccountType, AccountSubtype[]> = {
  asset: ['cash', 'bank', 'receivable', 'inventory', 'current_asset', 'fixed_asset'],
  liability: ['payable', 'current_liability', 'long_term_liability'],
  equity: ['equity', 'retained_earnings'],
  revenue: ['revenue', 'other_income'],
  expense: ['cogs', 'expense', 'other_expense'],
}
