# Data Model

This is a logical model. Exact column types depend on the chosen database (PostgreSQL is recommended).

## 1. Conventions

- Every business table has `company_id` for tenant isolation (BR-09).
- Primary keys are UUIDs.
- Money columns use `NUMERIC(19,4)`. Never `FLOAT` or `DOUBLE` (BR-08). The database design reference allows `DECIMAL(19,2)` or `NUMERIC`; four decimals are kept for rates and foreign currency.
- Standard columns: `created_at`, `created_by`, `updated_at`, `updated_by`.
- Posted records are never updated in place. Corrections use reversal (BR-02).
- Records are retained for at least 10 years and are not hard deleted within that time (BR-10).
- The reference design names tables `company_profiles`, `chart_of_accounts`, `fiscal_periods`, `journal_headers`, `journal_lines`, and `fixed_assets`. They map to COMPANY, ACCOUNT, PERIOD, JOURNAL, JOURNAL_LINE, and FIXED_ASSET here.

## 2. Core ERD: Tenancy, Users, Accounting

```mermaid
erDiagram
    COMPANY ||--o{ MEMBERSHIP : has
    USER ||--o{ MEMBERSHIP : joins
    COMPANY ||--o{ ACCOUNT : owns
    COMPANY ||--o{ FISCAL_YEAR : defines
    FISCAL_YEAR ||--o{ PERIOD : contains
    COMPANY ||--o{ JOURNAL : records
    PERIOD ||--o{ JOURNAL : "dated within"
    JOURNAL ||--|{ JOURNAL_LINE : contains
    ACCOUNT ||--o{ JOURNAL_LINE : "posted to"
    ACCOUNT ||--o{ ACCOUNT : "parent of"
    COMPANY ||--o{ AUDIT_LOG : logs
    USER ||--o{ AUDIT_LOG : performs
    JOURNAL ||--o{ ATTACHMENT : has

    COMPANY {
        uuid id PK
        string name
        string tax_id
        string base_currency
        date fiscal_year_start
        string locale
        string accounting_standard
        boolean is_pkp
    }
    USER {
        uuid id PK
        string email UK
        string password_hash
        string full_name
        boolean two_factor_enabled
    }
    MEMBERSHIP {
        uuid id PK
        uuid company_id FK
        uuid user_id FK
        string role
        boolean is_active
    }
    ACCOUNT {
        uuid id PK
        uuid company_id FK
        string code
        string name
        string type
        uuid parent_id FK
        boolean is_system
        boolean is_active
        string valuation_method
        string fiscal_status
        string tax_object_code
        string report_line
    }
    FISCAL_YEAR {
        uuid id PK
        uuid company_id FK
        int year
        date start_date
        date end_date
        string status
    }
    PERIOD {
        uuid id PK
        uuid fiscal_year_id FK
        int month
        date start_date
        date end_date
        string status
        uuid locked_by FK
        timestamp locked_at
    }
    JOURNAL {
        uuid id PK
        uuid company_id FK
        string number
        date entry_date
        string memo
        string status
        string source_type
        uuid source_id
        uuid reverses_journal_id FK
    }
    JOURNAL_LINE {
        uuid id PK
        uuid journal_id FK
        uuid account_id FK
        numeric debit
        numeric credit
        string description
        uuid contact_id
    }
    AUDIT_LOG {
        uuid id PK
        uuid company_id FK
        uuid user_id FK
        string action
        string entity_type
        uuid entity_id
        json before_data
        json after_data
        string ip_address
        timestamp created_at
    }
    ATTACHMENT {
        uuid id PK
        uuid company_id FK
        string entity_type
        uuid entity_id
        string file_name
        string content_type
        int size_bytes
        string storage_key
        string sha256
        uuid uploaded_by FK
        timestamp created_at
        json tags
    }
```

## 3. Sales and Purchases ERD

```mermaid
erDiagram
    CONTACT ||--o{ INVOICE : "billed to"
    CONTACT ||--o{ BILL : "supplies"
    INVOICE ||--|{ INVOICE_LINE : contains
    BILL ||--|{ BILL_LINE : contains
    INVOICE ||--o{ PAYMENT_ALLOCATION : "paid by"
    BILL ||--o{ PAYMENT_ALLOCATION : "paid by"
    PAYMENT ||--|{ PAYMENT_ALLOCATION : allocates
    PAYMENT }o--|| BANK_ACCOUNT : "in or out of"
    PRODUCT ||--o{ INVOICE_LINE : "sold as"
    PRODUCT ||--o{ BILL_LINE : "bought as"
    TAX_RATE ||--o{ INVOICE_LINE : applies
    TAX_RATE ||--o{ BILL_LINE : applies

    CONTACT {
        uuid id PK
        uuid company_id FK
        string type
        string name
        string email
        string tax_id
        int payment_terms_days
    }
    INVOICE {
        uuid id PK
        uuid company_id FK
        uuid contact_id FK
        string number
        date issue_date
        date due_date
        string status
        numeric subtotal
        numeric tax_total
        numeric total
        numeric amount_paid
        uuid journal_id FK
    }
    INVOICE_LINE {
        uuid id PK
        uuid invoice_id FK
        uuid product_id FK
        string description
        numeric quantity
        numeric unit_price
        numeric discount
        uuid tax_rate_id FK
        uuid revenue_account_id FK
    }
    BILL {
        uuid id PK
        uuid company_id FK
        uuid contact_id FK
        string vendor_ref
        date issue_date
        date due_date
        string status
        numeric total
        numeric amount_paid
        uuid journal_id FK
    }
    BILL_LINE {
        uuid id PK
        uuid bill_id FK
        string description
        numeric quantity
        numeric unit_price
        uuid tax_rate_id FK
        uuid expense_account_id FK
    }
    PAYMENT {
        uuid id PK
        uuid company_id FK
        string direction
        date payment_date
        numeric amount
        string method
        uuid bank_account_id FK
        uuid journal_id FK
    }
    PAYMENT_ALLOCATION {
        uuid id PK
        uuid payment_id FK
        uuid invoice_id FK
        uuid bill_id FK
        numeric amount
    }
    BANK_ACCOUNT {
        uuid id PK
        uuid company_id FK
        uuid account_id FK
        string name
        string account_number
        string currency
    }
    PRODUCT {
        uuid id PK
        uuid company_id FK
        string sku
        string name
        string type
        numeric sale_price
        numeric purchase_price
    }
    TAX_RATE {
        uuid id PK
        uuid company_id FK
        string name
        numeric rate
        uuid payable_account_id FK
        uuid receivable_account_id FK
    }
```

## 4. Bank Reconciliation ERD (Phase 2)

```mermaid
erDiagram
    BANK_ACCOUNT ||--o{ BANK_STATEMENT : has
    BANK_STATEMENT ||--|{ BANK_STATEMENT_LINE : contains
    BANK_STATEMENT_LINE }o--o| PAYMENT : "matched to"
    BANK_STATEMENT_LINE }o--o| JOURNAL_LINE : "matched to"

    BANK_STATEMENT {
        uuid id PK
        uuid bank_account_id FK
        date period_start
        date period_end
        numeric opening_balance
        numeric closing_balance
        string status
    }
    BANK_STATEMENT_LINE {
        uuid id PK
        uuid statement_id FK
        date txn_date
        string description
        numeric amount
        string match_status
    }
```

## 5. Fixed Assets and Fiscal ERD (Phase 2)

```mermaid
erDiagram
    COMPANY ||--o{ FIXED_ASSET : owns
    FIXED_ASSET ||--o{ DEPRECIATION_ENTRY : depreciates
    PERIOD ||--o{ DEPRECIATION_ENTRY : covers
    JOURNAL |o--o{ DEPRECIATION_ENTRY : posts
    ATTACHMENT ||--o{ DOCUMENT_ACCESS_LOG : "accessed in"

    FIXED_ASSET {
        uuid id PK
        uuid company_id FK
        string name
        date acquired_on
        numeric acquisition_cost
        int commercial_life_months
        numeric fair_value
        string tax_asset_group
        string tax_method
    }
    DEPRECIATION_ENTRY {
        uuid id PK
        uuid asset_id FK
        uuid period_id FK
        numeric commercial_amount
        numeric fiscal_amount
        uuid journal_id FK
    }
    DOCUMENT_ACCESS_LOG {
        uuid id PK
        uuid attachment_id FK
        uuid user_id FK
        string action
        timestamp created_at
    }
```

| Field | Values |
|-------|--------|
| `accounting_standard` | `PSAK`, `SAK_EP`, `SAK_EMKM` |
| `valuation_method` | `HISTORICAL_COST`, `FAIR_VALUE` |
| `fiscal_status` | `DEDUCTIBLE`, `NONDEDUCTIBLE_PERM`, `TEMP_DIFF`, `NON_TAXABLE` |
| Period `status` | `OPEN`, `SOFT_LOCKED`, `HARD_LOCKED` |
| `tax_asset_group` | `KEL_1` (4 years), `KEL_2` (8), `KEL_3` (16), `KEL_4` (20), `BANGUNAN` |
| `tax_method` | `STRAIGHT_LINE`, `DOUBLE_DECLINING` |
| Journal `source_type` | includes `SALES`, `PURCHASE`, `ASSET_DEPR`, `MANUAL` |

`NON_TAXABLE` covers non-taxable and final-taxed income, which the reference guide treats as negative corrections. `SOFT_LOCKED` is the Closed state of the MVP. Unlike the reference design, it accepts no special corrections: the period must be reopened first. `fair_value` applies only to PSAK companies.

## 6. Key Constraints and Indexes

| Rule | Implementation |
|------|----------------|
| Journals balance | Application check plus a database constraint or trigger on post |
| Unique account code per company | Unique index on `(company_id, code)` |
| Unique document number per company and type | Unique index on `(company_id, number)` per table |
| One company per row | `company_id` NOT NULL, row-level security policy per tenant |
| Fast ledger queries | Index on `(company_id, account_id, entry_date)` for journal lines |
| Fast aging reports | Index on `(company_id, status, due_date)` for invoices and bills |
| Immutable posted data | Revoke UPDATE and DELETE on posted journals and lines, or enforce through a trigger; no API endpoint for either |
| Locked periods | Trigger rejects journals dated in a locked period and any reopening of a hard-locked period |

## 7. Account Types and Normal Balances

| Type | Normal balance | Appears on |
|------|----------------|-----------|
| Asset | Debit | Balance sheet |
| Liability | Credit | Balance sheet |
| Equity | Credit | Balance sheet |
| Revenue | Credit | Profit and loss |
| Expense | Debit | Profit and loss |

## 8. Suggested Default Chart of Accounts (excerpt)

| Code | Name | Type |
|------|------|------|
| 1-1000 | Cash on Hand | Asset |
| 1-1100 | Bank | Asset |
| 1-1200 | Accounts Receivable | Asset (system) |
| 1-1300 | Inventory | Asset |
| 1-1400 | VAT Receivable | Asset |
| 2-1000 | Accounts Payable | Liability (system) |
| 2-1100 | VAT Payable | Liability |
| 2-1200 | Withholding Tax Payable | Liability |
| 3-1000 | Owner's Capital | Equity |
| 3-2000 | Retained Earnings | Equity (system) |
| 4-1000 | Sales Revenue | Revenue |
| 4-2000 | Service Revenue | Revenue |
| 5-1000 | Cost of Goods Sold | Expense |
| 6-1000 | Salaries Expense | Expense |
| 6-2000 | Rent Expense | Expense |
| 6-3000 | Utilities Expense | Expense |
| 6-9000 | Other Expenses | Expense |
