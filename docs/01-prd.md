# Product Requirements Document: Ewpo

| Field | Value |
|-------|-------|
| Product | Ewpo, a web-based accounting and bookkeeping application |
| Version | 0.2 (Draft, updated after competitor and tax research) |
| Status | In review |
| Primary market | Indonesia |

## 1. Overview

Ewpo helps companies record transactions, keep books that balance, and produce financial reports without needing deep accounting knowledge. It follows double-entry accounting underneath and presents simple workflows on top (invoices, bills, cash in/out), so owners and staff can work in familiar terms while accountants still get a correct general ledger.

## 2. Problem Statement

Small and mid-sized companies in Indonesia often:

- Keep books in spreadsheets, which are error-prone, hard to audit, and hard to share.
- Use legacy desktop accounting software that is costly, hard to learn, and not collaborative.
- Struggle with tax-related bookkeeping (VAT, withholding tax).
- Lack real-time visibility of cash, receivables, and payables.
- Rely on an outside accountant, so reports arrive late.

### 2.1 Competitive Landscape

Research done in December 2026 from vendor sites and review sites. Prices change often and most sources are written by the vendors themselves, so every number below must be re-checked on the official pricing pages before it is used in a business decision.

| Product | Entry price (monthly, early 2025 to 2026) | Capabilities found in research |
|---------|------------------------------------------|--------------------------------|
| [Jurnal by Mekari](https://www.jurnal.id/id/harga-software-akuntansi-paket-jual/) | About Rp359,000 (Essentials) | AI bank reconciliation, receipt photo/invoice upload with automatic entry (OCR), VAT and withholding tax through Mekari Klikpajak, an official tax-service partner of the tax authority, and AI-based features |
| [Accurate Online](https://accurate.id/online/fitur/) | About Rp277,500 (Basic) | Bank statement import and auto-matching (SmartLink e-Banking, included in the plan), invoices with payment links (SmartLink e-Payment), e-Faktur integration (SmartLink Tax), the Ailita AI assistant, and extra cost per user or add-on |
| Kledo | About Rp149,000 to Rp159,000 (Pro) | Simple income and expense recording, automatic reports, invoice management, marketplace integration for small businesses |
| Zahir Online | About Rp899,000 (Professional) | Accounting module only, positioned as one of the pricier options |

Sources: [Accurate vs Jurnal comparison](https://accurate.id/akuntansi/accurate-vs-jurnal/), [HashMicro software comparison](https://www.hashmicro.com/id/blog/accurate-vs-jurnal-software-akuntansi-terbaik/), [Quasa pricing note](https://quasa.io/id/media/jurnal-atau-accurate-online-biaya-cabang-dapat-membalik-paket-termurah), [Mekari community review](https://community.mekari.com/?p=2294). Kledo and Zahir details are thinner than the others and come from third-party summaries only.

### 2.2 Implications for Ewpo

1. **Baseline expectations are high.** Bank import with auto-matching, OCR, payment links, and tax integration are already normal in the market. They stay in Phase 2 but must not slip to Phase 3.
2. **Tax is a purchase criterion in Indonesia**, not a bonus. Competitors integrate with official tax-service partners. The Coretax-compatible export moves from P2 to P1 (FR-093).
3. **Payment links** move from P2 to P1 (FR-069), because at least one major competitor already ships them in its standard plan.
4. **Where Ewpo can differ:** simple language for non-accountants, a fast onboarding wizard, transparent flat pricing without per-user or per-add-on surprises, and a strict audit trail with period locking. These are positioning ideas to test with beta users, not proven advantages.
5. **Price band:** the market spans roughly Rp150,000 to Rp900,000 per month at entry level. Pricing is still an open question (section 14).

## 3. Goals and Non-Goals

### 3.1 Goals

1. Let a non-accountant record daily transactions correctly in under 2 minutes each.
2. Guarantee that books always balance (debits equal credits) and that closed periods cannot be altered silently.
3. Produce the three core statements (profit and loss, balance sheet, cash flow) at any time.
4. Support multiple users with role-based access and a full audit trail.
5. Be web-first, fast, and usable on mobile browsers.

### 3.2 Non-Goals (for v1)

- Full payroll processing.
- Full ERP features (manufacturing, CRM, HR).
- Direct bank integrations (CSV import is used first).
- Statutory tax filing submissions (export of data only).
- Native mobile apps.

## 4. Target Users

| Segment | Description | Needs |
|---------|-------------|-------|
| Small business owner | 1 to 20 staff, no in-house accountant | Simplicity, cash visibility |
| Finance/admin staff | Does daily data entry | Speed, fewer mistakes |
| Accountant | In-house or external | Correct ledger, reports, audit trail, period control |
| Auditor / viewer | Read-only reviewer | Reports, traceability |

Personas are detailed in [02-personas-and-user-stories.md](02-personas-and-user-stories.md).

## 5. Scope Summary

| Module | MVP (P0) | Phase 2 (P1) | Phase 3 (P2) |
|--------|----------|--------------|--------------|
| Auth and users | Login, roles | 2FA, multi-company | SSO |
| Core accounting | CoA, journals, ledger, periods | Recurring journals, multi-currency | Fixed assets |
| Cash and bank | Cash in/out, accounts, transfers | Statement import, reconciliation | Bank feeds |
| Sales | Customers, invoices, payments | Quotes, credit notes, aging, payment links | Recurring invoices |
| Purchases | Vendors, bills, payments | POs, debit notes, aging | Approval workflows |
| Inventory | n/a | Products, stock movement | Costing methods |
| Tax | n/a | VAT (including DPP nilai lain), withholding tax, Coretax-compatible export | Direct Coretax/tax-service-partner integration |
| Reports | P&L, balance sheet, cash flow, ledger | Comparisons, per-branch | Custom builder |
| Dashboard | Core KPIs | Trends | Ratios, budget vs actual |
| Extras | Audit trail, export | OCR receipts, import | API, AI assistant |

## 6. Functional Requirements

### 6.1 Authentication and User Management

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-001 | Users can register, log in, log out, and reset their password by email. | P0 |
| FR-002 | The first user of a company becomes its Owner. | P0 |
| FR-003 | Owners can invite users by email and assign a role. | P0 |
| FR-004 | Roles: Owner, Accountant, Staff, Viewer, with permissions per module. | P0 |
| FR-005 | Owners can deactivate users without deleting their history. | P0 |
| FR-006 | Two-factor authentication (TOTP). | P1 |
| FR-007 | One user can belong to multiple companies and switch between them. | P1 |

### 6.2 Company Setup

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-010 | Create a company profile: name, tax ID (NPWP), address, logo, fiscal year start, base currency. | P0 |
| FR-011 | Choose a chart of accounts template by industry (trading, services, manufacturing). | P0 |
| FR-012 | Enter opening balances as of a start date. | P0 |
| FR-013 | Configure document numbering (invoice, bill, journal). | P0 |
| FR-014 | Configure language (ID/EN), date format, number format. | P0 |

### 6.3 Chart of Accounts

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-020 | Maintain accounts with code, name, type (asset, liability, equity, revenue, expense), and parent. | P0 |
| FR-021 | Accounts can be deactivated but not deleted once they have transactions. | P0 |
| FR-022 | System accounts (Accounts Receivable, Accounts Payable, Retained Earnings) cannot be deleted. | P0 |
| FR-023 | Import and export the chart of accounts as CSV. | P1 |

### 6.4 General Journal and Ledger

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-030 | Create manual journal entries with two or more lines. Total debit must equal total credit. | P0 |
| FR-031 | Every journal has a date, number, memo, and optional attachments. | P0 |
| FR-032 | Journals generated by invoices, bills, and payments are linked to their source documents. | P0 |
| FR-033 | Posted journals cannot be edited; they can be reversed by a reversing journal. | P0 |
| FR-034 | General ledger view per account with running balance and drill-down to source. | P0 |
| FR-035 | Trial balance for any date range. | P0 |
| FR-036 | Recurring and adjusting journals. | P1 |
| FR-037 | Multi-currency journals with exchange rate and gain/loss. | P1 |

### 6.5 Accounting Periods

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-040 | Fiscal years are divided into monthly periods. | P0 |
| FR-041 | Accountants and Owners can close a period; no new postings are allowed in a closed period. | P0 |
| FR-042 | A closed period can be reopened by the Owner, and the action is logged. | P0 |
| FR-043 | Year-end closing moves net income to Retained Earnings. | P0 |

### 6.6 Cash and Bank

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-050 | Manage cash and bank accounts. | P0 |
| FR-051 | Record money received (cash in) and money spent (cash out) with category and account. | P0 |
| FR-052 | Record transfers between cash/bank accounts. | P0 |
| FR-053 | Import bank statements from CSV or Excel. | P1 |
| FR-054 | Bank reconciliation with suggested matches. | P1 |

### 6.7 Sales (Accounts Receivable)

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-060 | Maintain customers (name, contact, tax ID, payment terms). | P0 |
| FR-061 | Create invoices with line items, quantity, price, discount, and tax. | P0 |
| FR-062 | Invoice lifecycle: Draft, Sent, Partially Paid, Paid, Overdue, Void. | P0 |
| FR-063 | Generate invoice PDF and send by email. | P0 |
| FR-064 | Record full and partial customer payments against one or more invoices. | P0 |
| FR-065 | Voiding an invoice posts a reversing journal. | P0 |
| FR-066 | Quotes, sales orders, and credit notes. | P1 |
| FR-067 | Receivable aging report and automatic payment reminders. | P1 |
| FR-068 | Recurring invoices. | P2 |
| FR-069 | Online payment links on invoices (through a payment gateway partner). | P1 |

### 6.8 Purchases (Accounts Payable)

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-070 | Maintain vendors. | P0 |
| FR-071 | Record bills with line items, expense accounts, and tax. | P0 |
| FR-072 | Bill lifecycle: Draft, Approved, Partially Paid, Paid, Overdue, Void. | P0 |
| FR-073 | Record full and partial vendor payments. | P0 |
| FR-074 | Attach vendor documents (PDF, images). | P0 |
| FR-075 | Purchase orders and debit notes. | P1 |
| FR-076 | Payable aging report and due-date alerts. | P1 |
| FR-077 | Multi-step approval workflow for bills. | P2 |

### 6.9 Products and Inventory

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-080 | Product and service catalog with price and linked accounts. | P1 |
| FR-081 | Stock in, stock out, and adjustments with valuation. | P1 |
| FR-082 | Multiple warehouses and transfers. | P1 |
| FR-083 | FIFO and average costing. | P2 |

### 6.10 Tax (Indonesia)

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-090 | Configure tax rates. VAT defaults to the statutory 12% with the DPP nilai lain method (tax base of 11/12 of the price, an effective 11% for general goods and services). Luxury goods use the full tax base. All values must be editable because the rules change. | P1 |
| FR-091 | Apply VAT on invoice and bill lines, with a tax-inclusive or tax-exclusive option, and calculate the DPP automatically, since Coretax did not calculate it automatically as of the sources reviewed. | P1 |
| FR-092 | Withholding tax (PPh 21, 23, 4(2)) on transactions. | P1 |
| FR-093 | Tax summary report and a tax invoice export compatible with Coretax (XML upload). The old e-Faktur Desktop format is no longer the target. | P1 |

### 6.11 Reports

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-100 | Profit and loss for a date range. | P0 |
| FR-101 | Balance sheet as of a date. | P0 |
| FR-102 | Cash flow statement (indirect method). | P0 |
| FR-103 | General ledger and trial balance reports. | P0 |
| FR-104 | Export every report to PDF and Excel. | P0 |
| FR-105 | Comparative reports (period vs period). | P1 |
| FR-106 | Reports filtered by branch, department, or project. | P1 |
| FR-107 | Custom report builder. | P2 |

### 6.12 Dashboard

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-110 | Show cash balance, revenue, expenses, and net profit for the current period. | P0 |
| FR-111 | Show outstanding receivables and payables, and overdue counts. | P0 |
| FR-112 | Trend charts and top customers/vendors. | P1 |
| FR-113 | Financial ratios and budget vs actual. | P2 |

### 6.13 Audit, Attachments, and Data Tools

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-120 | Audit trail records who created, changed, posted, voided, or deleted what, and when. | P0 |
| FR-121 | Audit trail is read-only and filterable by user, date, and entity. | P0 |
| FR-122 | Attach files to any transaction. | P0 |
| FR-123 | CSV/Excel import for contacts and transactions. | P1 |
| FR-124 | OCR receipt scanning that proposes a draft entry. | P1 |
| FR-125 | Company data export and backup. | P1 |
| FR-126 | Public REST API and webhooks. | P2 |
| FR-127 | AI assistant for natural-language questions over the books. | P2 |

## 7. Business Rules

| ID | Rule |
|----|------|
| BR-01 | Every journal entry must balance: sum of debits equals sum of credits. |
| BR-02 | Posted journals are immutable. Corrections are made through reversal plus a new entry. |
| BR-03 | No posting is allowed into a closed period. |
| BR-04 | An account that has transactions cannot be deleted. |
| BR-05 | A payment cannot exceed the outstanding amount of a document unless it is recorded as an overpayment or deposit. |
| BR-06 | Document numbers are unique per company and type, and gapless for posted documents. |
| BR-07 | Staff cannot post to closed periods, void documents, or change settings. |
| BR-08 | Monetary values are stored as fixed-precision decimals, never floating point. |
| BR-09 | Every transaction belongs to exactly one company. Data must never leak across companies. |

## 8. Default Journal Behavior

| Event | Debit | Credit |
|-------|-------|--------|
| Invoice issued | Accounts Receivable | Revenue, plus VAT Payable if taxed |
| Customer payment | Cash/Bank | Accounts Receivable |
| Bill approved | Expense/Asset, plus VAT Receivable if taxed | Accounts Payable |
| Vendor payment | Accounts Payable | Cash/Bank |
| Cash in (other income) | Cash/Bank | Chosen income account |
| Cash out (expense) | Chosen expense account | Cash/Bank |
| Transfer | Destination account | Source account |
| Invoice voided | Reversal of the original journal | |

## 9. Key User Flows

See [04-process-flows.md](04-process-flows.md) for diagrams. Main flows:

1. Onboarding: sign up, create company, pick CoA template, enter opening balances.
2. Order-to-cash: create invoice, send, receive payment, reconcile.
3. Procure-to-pay: record bill, approve, pay.
4. Month-end: reconcile, review, close period, produce reports.

## 10. Non-Functional Summary

Full detail is in [07-nfr-and-roadmap.md](07-nfr-and-roadmap.md). Highlights:

- Pages load in under 2 seconds on a normal connection.
- Reports for up to 100,000 journal lines generate in under 10 seconds.
- Tenant isolation, encryption in transit and at rest, and a complete audit trail.
- Daily backups with a tested restore.

## 11. Success Metrics

| Metric | Target |
|--------|--------|
| Time from sign-up to first invoice | Under 15 minutes |
| Trial balance always balanced | 100% |
| Weekly active companies / registered companies | 40% at 3 months |
| Reports generated per active company per month | 4 or more |
| Support tickets about "numbers don't match" | Under 2% of active companies per month |
| Net promoter score | 40 or higher at 6 months |

## 12. Assumptions

- Users have a modern browser and internet access.
- Companies use accrual accounting by default, with a cash-basis view as an option later.
- IDR is the default currency, and other currencies arrive in Phase 2.
- Tax rules follow Indonesian regulations and will be reviewed with a tax advisor before release of the tax module.

## 13. Dependencies and Risks

| Risk | Impact | Mitigation |
|------|--------|-----------|
| Accounting logic errors | High | Automated tests on journal rules, review by a qualified accountant |
| Tax regulation changes (for example the PPN 12% and DPP nilai lain rules, and Coretax behavior) | Medium | Configurable tax rates and tax base, advisor review, check DJP release notes before each tax release |
| Established competitors with deep feature sets and tax-partner integrations | High | Focus on simplicity, onboarding speed, and transparent pricing. Ship bank import, OCR, payment links, and Coretax export on time in Phase 2 |
| Data loss or leak | High | Backups, encryption, tenant isolation tests, security review |
| Scope creep into ERP | Medium | Strict phase gates, MVP-first |
| Low adoption by non-accountants | Medium | Simple UI language, templates, onboarding wizard |

## 14. Open Questions

1. Is the first release aimed at small businesses or mid-sized companies?
2. Is the cash basis required in v1, or is accrual only enough?
3. Which payment gateways (if any) should be integrated first?
4. What is the pricing model (per company, per user, or tiered)? Competitor entry prices run from about Rp150,000 to Rp900,000 per month, and some charge per user or per add-on.
5. Is on-premise deployment ever required?
6. Which tax features are needed at launch versus later?
7. Is an Indonesian-language UI required at launch? Proposed answer: yes. The MVP frontend already defaults to Indonesian with English available.
8. Which tax-service partner (or direct Coretax route) will be used for tax invoice submission? Competitors rely on official partners of the tax authority.
