// Entities follow docs/05-data-model.md. Money is a decimal string (BR-08) and
// dates are ISO yyyy-mm-dd strings, matching the API conventions in 06.

export type ID = string
export type Money = string
export type ISODate = string
export type Timestamp = string

export type Role = 'owner' | 'accountant' | 'staff' | 'viewer'
export type Language = 'id' | 'en'
export type NumberFormat = 'id' | 'en'
export type DateFormat = 'dd/MM/yyyy' | 'yyyy-MM-dd' | 'MM/dd/yyyy'
export type CoaTemplate = 'trading' | 'services' | 'manufacturing'

export type AccountType = 'asset' | 'liability' | 'equity' | 'revenue' | 'expense'

// Compliance attributes from the reference ERD (docs/05 section 5).
export type AccountingStandard = 'PSAK' | 'SAK_EP' | 'SAK_EMKM'
export type ValuationMethod = 'HISTORICAL_COST' | 'FAIR_VALUE'
export type FiscalStatus = 'DEDUCTIBLE' | 'NONDEDUCTIBLE_PERM' | 'TEMP_DIFF' | 'NON_TAXABLE'

// Subtype is an addition to the logical model: the cash flow statement
// (indirect method) needs to know which balances are cash, working capital,
// investing or financing.
export type AccountSubtype =
  | 'cash'
  | 'bank'
  | 'receivable'
  | 'inventory'
  | 'current_asset'
  | 'fixed_asset'
  | 'payable'
  | 'current_liability'
  | 'long_term_liability'
  | 'equity'
  | 'retained_earnings'
  | 'revenue'
  | 'other_income'
  | 'cogs'
  | 'expense'
  | 'other_expense'

export type SystemKey =
  | 'ar'
  | 'ap'
  | 'retained_earnings'
  | 'vat_payable'
  | 'vat_receivable'
  | 'customer_deposits'

export interface User {
  id: ID
  email: string
  fullName: string
  passwordHash: string
  emailVerified: boolean
  createdAt: Timestamp
}

export interface Company {
  id: ID
  name: string
  taxId: string
  address: string
  logoDataUrl?: string
  fiscalYearStartMonth: number
  baseCurrency: 'IDR'
  language: Language
  dateFormat: DateFormat
  numberFormat: NumberFormat
  timezone: string
  // FR-015 / FR-016. Optional only for data saved before these fields existed;
  // companyStandard() and companyIsPkp() supply the defaults.
  accountingStandard?: AccountingStandard
  isPkp?: boolean
  coaTemplate?: CoaTemplate
  onboardingStep: 'coa' | 'opening' | 'invite' | 'done'
  openingBalanceDate?: ISODate
  createdAt: Timestamp
}

export interface Membership {
  id: ID
  companyId: ID
  userId: ID
  role: Role
  isActive: boolean
  createdAt: Timestamp
}

export interface Invitation {
  id: ID
  companyId: ID
  email: string
  role: Role
  token: string
  invitedBy: ID
  createdAt: Timestamp
  acceptedAt?: Timestamp
  revokedAt?: Timestamp
}

export interface Account {
  id: ID
  companyId: ID
  code: string
  name: string
  type: AccountType
  subtype: AccountSubtype
  parentId?: ID
  isSystem: boolean
  systemKey?: SystemKey
  isActive: boolean
  description?: string
  // FR-024. The report line (FR-025) is the subtype, which drives the report sections.
  fiscalStatus?: FiscalStatus
  taxObjectCode?: string
  valuationMethod?: ValuationMethod
}

export interface FiscalYear {
  id: ID
  companyId: ID
  year: number
  startDate: ISODate
  endDate: ISODate
}

export interface Period {
  id: ID
  companyId: ID
  fiscalYearId: ID
  index: number
  startDate: ISODate
  endDate: ISODate
  // 'closed' is SOFT_LOCKED in docs/05 and 'hard_locked' is HARD_LOCKED.
  status: 'open' | 'closed' | 'hard_locked'
  closedAt?: Timestamp
  closedBy?: ID
  hardLockedAt?: Timestamp
  hardLockedBy?: ID
}

export type JournalSource =
  | 'manual'
  | 'opening'
  | 'reversal'
  | 'invoice'
  | 'invoice_void'
  | 'bill'
  | 'bill_void'
  | 'payment_in'
  | 'payment_out'
  | 'payment_void'
  | 'cash_in'
  | 'cash_out'
  | 'transfer'
  | 'cash_void'
  | 'year_end'

export interface JournalLine {
  id: ID
  accountId: ID
  debit: Money
  credit: Money
  description?: string
  contactId?: ID
}

export interface Journal {
  id: ID
  companyId: ID
  number?: string
  entryDate: ISODate
  memo: string
  status: 'draft' | 'posted'
  sourceType: JournalSource
  sourceId?: ID
  reversesJournalId?: ID
  reversedByJournalId?: ID
  lines: JournalLine[]
  createdAt: Timestamp
  createdBy: ID
  postedAt?: Timestamp
  postedBy?: ID
}

export interface Contact {
  id: ID
  companyId: ID
  kind: 'customer' | 'vendor'
  name: string
  email: string
  phone: string
  address: string
  taxId: string
  paymentTermsDays: number
  isActive: boolean
  createdAt: Timestamp
}

export interface TaxRate {
  id: ID
  companyId: ID
  name: string
  rate: Money
  payableAccountId: ID
  receivableAccountId: ID
  isActive: boolean
}

export interface DocLine {
  id: ID
  description: string
  quantity: Money
  unitPrice: Money
  discountPct: Money
  taxRateId?: ID
  accountId: ID
}

export interface DocTotals {
  subtotal: Money
  taxTotal: Money
  total: Money
}

export type InvoiceStatus = 'draft' | 'sent' | 'partially_paid' | 'paid' | 'void'
export type SendStatus = 'not_sent' | 'sent' | 'failed'

export interface Invoice extends DocTotals {
  id: ID
  companyId: ID
  contactId: ID
  number?: string
  issueDate: ISODate
  dueDate: ISODate
  status: InvoiceStatus
  lines: DocLine[]
  amountPaid: Money
  notes: string
  journalId?: ID
  voidJournalId?: ID
  voidReason?: string
  sendStatus: SendStatus
  sendError?: string
  createdBy: ID
  createdAt: Timestamp
}

export type BillStatus = 'draft' | 'submitted' | 'approved' | 'partially_paid' | 'paid' | 'void'

export interface Bill extends DocTotals {
  id: ID
  companyId: ID
  contactId: ID
  number?: string
  vendorRef: string
  issueDate: ISODate
  dueDate: ISODate
  status: BillStatus
  lines: DocLine[]
  amountPaid: Money
  notes: string
  journalId?: ID
  voidJournalId?: ID
  voidReason?: string
  rejectionComment?: string
  submittedBy?: ID
  approvedBy?: ID
  createdBy: ID
  createdAt: Timestamp
}

export type PaymentMethod = 'cash' | 'bank_transfer' | 'card' | 'other'

export interface PaymentAllocation {
  invoiceId?: ID
  billId?: ID
  amount: Money
}

export interface Payment {
  id: ID
  companyId: ID
  number: string
  direction: 'in' | 'out'
  contactId: ID
  paymentDate: ISODate
  amount: Money
  depositAmount: Money
  method: PaymentMethod
  bankAccountId: ID
  reference: string
  memo: string
  allocations: PaymentAllocation[]
  status: 'posted' | 'void'
  journalId: ID
  voidJournalId?: ID
  voidReason?: string
  createdBy: ID
  createdAt: Timestamp
}

export interface BankAccount {
  id: ID
  companyId: ID
  accountId: ID
  name: string
  bankName: string
  accountNumber: string
  currency: 'IDR'
  isActive: boolean
}

export interface CashTransaction {
  id: ID
  companyId: ID
  number: string
  type: 'in' | 'out' | 'transfer'
  date: ISODate
  bankAccountId: ID
  counterAccountId?: ID
  toBankAccountId?: ID
  amount: Money
  memo: string
  contactId?: ID
  status: 'posted' | 'void'
  journalId: ID
  voidJournalId?: ID
  createdBy: ID
  createdAt: Timestamp
}

export type AttachmentEntity = 'journal' | 'invoice' | 'bill' | 'payment' | 'cash'

export interface Attachment {
  id: ID
  companyId: ID
  entityType: AttachmentEntity
  entityId: ID
  fileName: string
  mimeType: string
  size: number
  dataUrl: string
  // FR-141: SHA-256 of the file content, hex. Missing on files saved before it existed.
  sha256?: string
  uploadedBy: ID
  createdAt: Timestamp
}

export interface AuditLog {
  id: ID
  companyId: ID
  userId: ID
  action: string
  entityType: string
  entityId: ID
  summary: string
  before?: unknown
  after?: unknown
  createdAt: Timestamp
}

export type SequenceType = 'journal' | 'invoice' | 'bill' | 'payment_in' | 'payment_out' | 'cash'

export interface Sequence {
  companyId: ID
  type: SequenceType
  prefix: string
  padding: number
  next: number
}

export interface OutboxEmail {
  id: ID
  to: string
  subject: string
  body: string
  link?: string
  linkLabel?: string
  status: 'delivered' | 'failed'
  error?: string
  createdAt: Timestamp
}

export interface Token {
  token: string
  userId: ID
  kind: 'verify' | 'reset'
  expiresAt: Timestamp
  usedAt?: Timestamp
}

export interface DB {
  version: number
  users: User[]
  companies: Company[]
  memberships: Membership[]
  invitations: Invitation[]
  tokens: Token[]
  accounts: Account[]
  fiscalYears: FiscalYear[]
  periods: Period[]
  journals: Journal[]
  contacts: Contact[]
  taxRates: TaxRate[]
  invoices: Invoice[]
  bills: Bill[]
  payments: Payment[]
  bankAccounts: BankAccount[]
  cashTransactions: CashTransaction[]
  attachments: Attachment[]
  auditLogs: AuditLog[]
  sequences: Sequence[]
  outbox: OutboxEmail[]
}

export function emptyDb(): DB {
  return {
    version: 1,
    users: [],
    companies: [],
    memberships: [],
    invitations: [],
    tokens: [],
    accounts: [],
    fiscalYears: [],
    periods: [],
    journals: [],
    contacts: [],
    taxRates: [],
    invoices: [],
    bills: [],
    payments: [],
    bankAccounts: [],
    cashTransactions: [],
    attachments: [],
    auditLogs: [],
    sequences: [],
    outbox: [],
  }
}
