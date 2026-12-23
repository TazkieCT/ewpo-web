# Functional Requirements Document: Ewpo

| Field | Value |
|-------|-------|
| Product | Ewpo, a web-based accounting and bookkeeping application |
| Version | 0.1 (Draft, aligned with PRD 0.3) |
| Status | In review |
| Audience | Developers and testers |

## 1. Introduction

### 1.1 Purpose

The [PRD](01-prd.md) says what Ewpo must do and why. This document says how each function behaves: who can run it, what it accepts, what it checks, what it changes, and which errors it returns. Requirement IDs (`FR-xxx`, `BR-xx`) come from the PRD and are not redefined here.

### 1.2 Related Documents

| Topic | Document |
|-------|----------|
| Personas, permissions, user stories | [02](02-personas-and-user-stories.md) |
| Use cases | [03](03-use-cases.md) |
| Process flows and sequences | [04](04-process-flows.md) |
| Data model | [05](05-data-model.md) |
| Architecture and API conventions | [06](06-system-architecture.md) |
| Non-functional requirements and roadmap | [07](07-nfr-and-roadmap.md) |
| Terms | [08](08-glossary.md) |

### 1.3 Implementation Status

The current build is a frontend prototype in `web/`. It keeps data in the browser and simulates email.

A backend API is being built in the separate `ewpo-api` repository; its `docs/ARCHITECTURE.md` lists what it covers. A section marked **API** is built there too. An "API:" note in a section says where the API differs from the prototype or does not cover it yet. The API also runs subscription billing, which these documents do not specify.

| Status | Meaning |
|--------|---------|
| **Built** | Behaves as described in the prototype. It still has to be rebuilt server-side |
| **API** | Also built in the backend API (`ewpo-api`); see the section's API notes for differences |
| **Partial** | Works in part; see section 14 |
| **Planned** | Not implemented |

Behavior marked Built was taken from the source code. Behavior marked Planned is a specification to be confirmed before it is built.

## 2. Global Rules

These apply to every function.

| Topic | Rule |
|-------|------|
| Tenant scope | The company comes from the session, never from page input (BR-09). A record from another company is reported as not found |
| Authorization | Every state-changing action checks the role permission before anything else is changed |
| Atomicity | A document, its journal, its number, and its audit record are saved together or not at all |
| Money | Decimal arithmetic only. Stored amounts are rounded half-up to 2 decimals per line; totals are sums of rounded lines |
| Dates | ISO `yyyy-mm-dd`. Display format and number format follow the company setting. Default timezone is Asia/Jakarta |
| Text | Required fields are trimmed and must not be empty |
| Audit | Create, update, post, void, approve, close, and user management actions write an audit record with user, action, entity, time, and before/after values where relevant |
| Errors | Each error has a `code`, a readable `message` in Indonesian or English, and field details when a field is at fault |
| Correction | Posted data is never edited or deleted. It is corrected by reversal (BR-02) |

### 2.1 Common Error Codes

| Code | When |
|------|------|
| `UNAUTHENTICATED` | No active session |
| `FORBIDDEN` | The role does not allow the action, or access was removed |
| `NOT_FOUND` | The record does not exist in this company |
| `VALIDATION` | A field is missing or invalid |
| `PERIOD_NOT_FOUND` | No accounting period covers the date |
| `PERIOD_CLOSED` | Posting into a closed period |
| `PERIOD_HARD_LOCKED` | Posting, voiding, or reopening in a hard-locked period |

## 3. Roles

Four roles: Owner, Accountant, Staff, Viewer. The matrix is in [02 section 2](02-personas-and-user-stories.md#2-role-and-permission-matrix). Where the matrix is ambiguous, the functions below apply:

- Staff issues invoices, records payments, and records cash movements, although these post journals.
- Staff records and submits bills; only Owner and Accountant approve them.
- Staff saves manual journals as drafts and edits only their own drafts.
- Staff sees receivable and payable lists but no financial statements.
- Only the Owner manages users, edits company settings, enters opening balances, and reopens periods.

## 4. Authentication and Users

### 4.1 Register and Verify (FR-001, FR-002) - Built, API

| Item | Specification |
|------|---------------|
| Inputs | Full name (required), email (required, valid format), password (at least 8 characters) |
| Processing | Email is lower-cased. A verification link valid for 24 hours is sent. The account cannot log in until verified |
| Errors | `EMAIL_TAKEN`, `WEAK_PASSWORD`, `TOKEN_INVALID`, `TOKEN_EXPIRED` (a new link is sent automatically) |

API: a password that breaks the rules is reported as `VALIDATION`, not `WEAK_PASSWORD`. An expired link is not resent automatically; the user asks for a new one.

### 4.2 Log In, Log Out, Reset Password (FR-001) - Built, API

- Login requires a verified email and, for company members, an active membership.
- From the 5th failed attempt the account is delayed by 30 seconds, growing by 30 seconds per further failure (`RATE_LIMITED`).
- A wrong email and a wrong password give the same `INVALID_CREDENTIALS` message.
- A reset request always shows the same response, whether or not the address exists. The reset link is single use and valid for 1 hour.
- Other errors: `EMAIL_NOT_VERIFIED`, `DEACTIVATED`.

API: failed logins are limited per client address (10 a minute by default) rather than by a growing per-account delay. A deactivated member can still log in but cannot open that company, so `DEACTIVATED` is not used.

### 4.3 Manage Users (FR-003, FR-004, FR-005) - Built, API

| Action | Rules | Errors |
|--------|-------|--------|
| Invite | Email and role. A new address gets an invitation link; an existing user is added directly | `ALREADY_MEMBER`, `ALREADY_INVITED` |
| Accept invitation | Full name and password; the email counts as verified | `TOKEN_INVALID` |
| Revoke invitation | Only pending invitations | `NOT_FOUND` |
| Change role | Not on yourself; at least one active Owner must remain | `SELF_CHANGE`, `LAST_OWNER` |
| Deactivate or reactivate | Same limits as role change; history is kept | `SELF_CHANGE`, `LAST_OWNER` |

API: revoking a pending invitation is not built yet.

## 5. Company Setup

### 5.1 Create Company (FR-010, FR-014) - Built, API

| Field | Rule |
|-------|------|
| Company name | Required |
| NPWP | Optional; 16 digits, separators allowed. Required when the company is a PKP |
| Accounting standard | PSAK, SAK EP (default), or SAK EMKM |
| PKP status | Yes or no; switches VAT on |
| Address, logo | Optional. API: the logo is a PNG or JPEG up to 1 MB, set by the Owner, and printed on invoice PDFs |
| Fiscal year start month | 1 to 12 |
| Language | Indonesian or English |
| Date format | `dd/MM/yyyy`, `yyyy-MM-dd`, or `MM/dd/yyyy` |
| Number format | `1.234.567,89` or `1,234,567.89` |

The creator becomes Owner. The system creates monthly periods for the current and next fiscal year, and default numbering. Base currency is IDR. The fiscal year start cannot change once journals are posted (`FY_LOCKED`).

### 5.2 Onboarding (FR-011, FR-012) - Built, API

Order: choose a chart of accounts template, enter opening balances, invite members, done. The books are not available until onboarding is finished.

- Templates: trading, services, manufacturing. Applying one also creates the cash and bank accounts and the PPN 11% and 12% rates. Profit and loss accounts start as deductible, and every account starts at historical cost.
- A template cannot replace a chart that already has journals (`COA_IN_USE`).
- Opening balances create one balanced journal dated on the start date. A second one is rejected (`OPENING_EXISTS`) until the first is reversed.

API: the template is chosen when the company is created, so `COA_IN_USE` does not arise. The books are not held back until onboarding is finished; members can be invited at any time.

### 5.3 Document Numbering (FR-013) - Built, API

| Document | Default prefix | Number assigned when |
|----------|----------------|----------------------|
| Journal | `JV-` | Posted |
| Invoice | `INV-` | Issued |
| Bill | `BILL-` | Approved |
| Customer payment | `RCV-` | Recorded |
| Vendor payment | `PAY-` | Recorded |
| Cash transaction | `CSH-` | Recorded |

Default padding is 5 digits. A prefix has at most 12 characters and must differ between document types; padding is 1 to 10. Drafts have no number, so posted numbers stay gapless (BR-06).

## 6. Chart of Accounts (FR-020 to FR-022) - Built, API

| Field | Rule |
|-------|------|
| Code | Required, unique per company, up to 20 digits, letters, dots, or dashes |
| Name | Required |
| Type | Asset, liability, equity, revenue, expense |
| Category (subtype) | Must match the type; it drives the report sections |
| Parent | Optional; same type, not itself |

| Action | Rules |
|--------|-------|
| Edit | A used account cannot change type (`IN_USE`). System accounts keep type and category (`SYSTEM_ACCOUNT`) |
| Deactivate | Not for system accounts; a linked cash or bank account must be deactivated first |
| Delete | Only if not a system account, unused, and without child accounts |

System accounts: Accounts Receivable, Accounts Payable, Retained Earnings, VAT Payable, VAT Receivable, Customer Deposits. Retained Earnings is the only account in its category.

API: deleting an unused account is not built yet; accounts are deactivated instead.

## 7. Journals and Periods

### 7.1 Manual Journal (FR-030, FR-031) - Built, API

| Item | Specification |
|------|---------------|
| Actor | Owner, Accountant (post); Staff (draft) |
| Inputs | Date, memo (both required), lines of account, debit or credit, description |
| Line rules | At least 2 lines, at least one debit and one credit; each line has one side only, not negative, not zero, on an active account |
| Balance | Total debit equals total credit, for drafts as well |
| Posting | Date must be in an open period; a number is assigned; the journal becomes immutable |
| Errors | `NOT_ENOUGH_LINES`, `LINE_NO_ACCOUNT`, `LINE_NEGATIVE`, `LINE_BOTH_SIDES`, `LINE_ZERO`, `NO_DEBIT`, `NO_CREDIT`, `UNBALANCED` (shows the difference), `ACCOUNT_INACTIVE` |

If "save and post" fails at posting, the draft is kept. Only drafts can be edited or deleted (`NOT_DRAFT`).

### 7.2 Reverse Journal (FR-033) - Built, API

- Only posted manual and opening journals can be reversed here. Journals from documents are reversed by voiding the document (`SOURCE_JOURNAL`).
- The reversal swaps debits and credits and links both journals.
- The reversal date cannot be before the original (`REVERSAL_BEFORE_ORIGINAL`), and a journal can be reversed once (`ALREADY_REVERSED`).

### 7.3 Close and Reopen Period (FR-040 to FR-043) - Built, API

| Checklist item | Level |
|----------------|-------|
| An earlier period is still open | Blocker |
| A posted journal does not balance | Blocker |
| Draft journals, draft invoices, or unapproved bills dated in the period | Warning |
| The period has not ended | Warning |
| Bank reconciliation not checked (Phase 2) | Information |
| Month-end depreciation not run for the period (Phase 2) | Warning |
| Last period of the fiscal year | Information, shows net profit |

- Blockers stop the close (`CLOSE_BLOCKED`); warnings need confirmation (`CLOSE_NEEDS_CONFIRM`).
- Closing the last period of a fiscal year first posts the year-end journal that moves revenue and expense balances to Retained Earnings.
- A closed period accepts no postings of any kind, adjusting entries included. To correct it, the Owner reopens it, the correction is posted, and the period is closed again.
- Reopen is Owner only and needs a reason. The most recent closed period is reopened first (`LATER_CLOSED`). Reopening the last period of a year reverses the year-end journal.

## 8. Sales

### 8.1 Customers and Vendors (FR-060, FR-070) - Built, API

Name is required. Email, if given, must be valid. Payment terms are a whole number from 0 to 365 days. Phone, address, and NPWP are optional. Contacts are deactivated, not deleted.

### 8.2 Invoice (FR-061 to FR-063) - Built, API

| Item | Specification |
|------|---------------|
| Header | Customer, issue date, due date (not before issue date), notes |
| Lines | Description (required), quantity (above 0), unit price (not negative), discount (0 to 100%), tax rate (optional), revenue account (required, active) |
| Calculation | Line net = quantity x price x (1 - discount). Line tax = net x rate. Prices exclude tax |
| Draft | Editable and deletable; no journal and no number |
| Issue | Total above 0 and period open. Assigns the number, posts the journal, sets status Sent, then emails the customer |
| Send failure | The posting stays; the invoice is marked as failed to send and can be resent. API: the email waits in an outbox and is retried up to 5 times; the invoice is not marked, and it can be resent |
| PDF | Prototype: print view of an issued invoice, saved as PDF from the browser. API: the server renders the PDF (logo, company and customer with NPWP, lines, VAT, total, paid and balance due, notes, page numbers) in the company's language and date and number formats, and attaches it to the invoice email. Drafts are stamped DRAFT, voided invoices VOID, paid ones PAID |
| Errors | `NO_LINES`, `VALIDATION`, `ACCOUNT_INACTIVE`, `NOT_DRAFT`, `PERIOD_CLOSED` |

### 8.3 Customer Payment (FR-064) - Built, API

| Item | Specification |
|------|---------------|
| Inputs | Customer, date, amount (above 0), method, deposit account (active), reference, memo, allocation per invoice |
| Rules | Invoices must belong to the customer and be open. An allocation cannot exceed the invoice balance (`OVER_ALLOCATED`), and the sum cannot exceed the amount (`OVER_ALLOCATED_TOTAL`) |
| Excess | Recorded as a customer deposit only after confirmation (`EXCESS_NEEDS_DEPOSIT`) |
| Result | Journal posted; invoices become Partially Paid or Paid |

### 8.4 Void (FR-065) - Built, API

| Object | Rules |
|--------|-------|
| Invoice | Needs a reason. Payments must be voided first (`HAS_PAYMENTS`). The invoice period must be open (`PERIOD_CLOSED_VOID`). Reversal is dated on the invoice date |
| Payment | Needs a reason. Reversal is dated on the payment date; invoice or bill balances are restored |

Owner and Accountant only.

## 9. Purchases

### 9.1 Bill (FR-071, FR-072) - Built, API

Lines follow the invoice rules, using expense or asset accounts. A vendor reference already used by the same vendor triggers a duplicate warning.

| Step | Actor | Rules | Result |
|------|-------|-------|--------|
| Save draft | Any role that creates documents | Staff edit their own only | Draft |
| Submit | Same | Total above 0 | Awaiting approval |
| Approve | Owner, Accountant | Period open | Number assigned, journal posted, Approved |
| Reject | Owner, Accountant | Comment required | Back to Draft with the comment |
| Void | Owner, Accountant | Same rules as invoice void | Void |

### 9.2 Vendor Payment (FR-073) - Built, API

At least one bill is required (`NO_ALLOCATION`). Each allocation is at most the bill balance, and the allocations must equal the payment amount (`ALLOCATION_MISMATCH`). There are no vendor deposits.

### 9.3 Attachments (FR-074, FR-122) - Partial, API

PDF, PNG, JPEG, or WebP can be attached to journals, invoices, bills, payments, and cash transactions. The prototype limit is 1 MB; the API allows 10 MB by default and at most 20 files per record (`FILE_SIZE`, `FILE_TYPE`, `TOO_MANY_FILES`). The API checks the type from the file's contents, not its name. A SHA-256 hash is recorded on upload. Files can be removed only while the record is a draft (journal, invoice, bill not yet approved); on a posted record removal is refused (`ATTACHMENT_RETAINED`). Payments and cash transactions are posted when saved, so their files are never removed. Staff remove only files they uploaded. Deleting a draft removes its files.

In the API, files are kept in self-hosted, open-source object storage (SeaweedFS, S3-compatible), not in the database. Who may add files follows who may create the record; who may see them follows who may see the record. The company data export includes every file and the logo.

## 10. Cash and Bank (FR-050 to FR-052) - Built, API

| Function | Rules |
|----------|-------|
| Add account | Cash or bank, name required. Each gets its own ledger account |
| Money in, money out | Date, account, category, amount (above 0), description (required), optional contact. The category cannot be cash, bank, receivable, or payable |
| Transfer | Source and destination must differ and both be active |
| Void | Owner and Accountant; reason required; reversal dated on the transaction date |

## 11. Posting Rules

| Event | Debit | Credit |
|-------|-------|--------|
| Invoice issued | Accounts Receivable | Revenue per line account; VAT Payable |
| Customer payment | Cash or Bank | Accounts Receivable; Customer Deposits for any excess |
| Bill approved | Expense or Asset per line account; VAT Receivable | Accounts Payable |
| Vendor payment | Accounts Payable | Cash or Bank |
| Money in | Cash or Bank | Chosen category |
| Money out | Chosen category | Cash or Bank |
| Transfer | Destination account | Source account |
| Void | Lines of the original journal, swapped | |
| Year-end closing | Revenue balances; Retained Earnings if a loss | Expense balances; Retained Earnings if a profit |

## 12. Reports, Dashboard, Audit

### 12.1 Reports (FR-100 to FR-104) - Built, API

All reports use posted journal lines only.

| Report | Input | Content and check |
|--------|-------|-------------------|
| Profit and loss | Date range | Revenue, cost of sales, operating expenses, other income and expenses; gross, operating, and net profit. Year-end journals excluded |
| Balance sheet | As-of date | Current and fixed assets, current and long-term liabilities, equity including current earnings. Assets equal liabilities plus equity |
| Cash flow (indirect) | Date range | Operating, investing, financing. Opening cash plus net change equals closing cash |
| Trial balance | Date range | Opening, debit, credit, closing per account. Debits equal credits |
| General ledger | Account, date range | Opening balance, entries with running balance, closing balance |

Every report can be exported to Excel and printed or saved as PDF from the browser.

API: profit and loss and the balance sheet also take a comparison period or date (FR-105). Excel export is built; PDF stays with the browser.

### 12.2 Dashboard (FR-110, FR-111) - Built, API

Cash balance, money in and out per month (transfers and opening balances excluded), revenue, expenses, net profit, open receivables and payables, overdue counts, and receivable aging (current, 1-30, 31-60, over 60 days). Overdue is derived from the due date and is never stored.

API: profit figures are shown only to roles that may see reports. It also shows payables due within 7 days, bills awaiting approval, and days sales outstanding over the last 90 days.

### 12.3 Audit Trail (FR-120, FR-121) - Built, API

Read-only list for Owner, Accountant, and Viewer. Filters: user, entity, date range, action, and search text. Exportable to Excel.

API: filters by user, record type, and record only. Date range, action, and text search filters and the Excel export are not built yet. Each entry records the IP address and browser of the request.

## 13. Planned Functions

Specifications for Phase 2 (P1) and Phase 3 (P2). Each is **Planned** unless marked otherwise. Tax and legal rules follow the reference documents listed in [PRD section 1](01-prd.md#source-documents).

### 13.1 Accounting Standard and Tax Profile (FR-015, FR-016, FR-024, FR-025) - P1, Built in part, API

- Built: the Owner selects PSAK, SAK EP, or SAK EMKM. Changing it after posting needs a confirmation (`STANDARD_CHANGE_NEEDS_CONFIRM`) and is recorded in the audit trail. Leaving PSAK is refused while an account uses fair value (`FAIR_VALUE_IN_USE`).
- Built: NPWP is validated as 16 digits. PKP status enables VAT fields; VAT on a document line of a non-PKP company is refused (`NOT_PKP`).
- Built: each account has a fiscal status (profit and loss accounts only), tax object code, and valuation method. Fair value is refused outside PSAK (`FAIR_VALUE_NOT_ALLOWED`). The report line is the account category.
- Planned: report layouts per standard.

### 13.2 VAT and Withholding Tax (FR-090 to FR-093, FR-096) - P1

| Item | Specification |
|------|---------------|
| VAT | Rate 11% or 12%, default 11% as in the reference journal example. Editable. PKP status enables VAT fields |
| Price mode | Tax inclusive or exclusive per document |
| Withholding | PPh 21, 23, 26, 4(2) selected by tax object code |
| Posting | Net amount, VAT, and withholding lines in one journal. Example in [PRD 8.1](01-prd.md#81-automatic-tax-journal-example) |
| Export | Data export compatible with Coretax, e-Faktur, and e-Bupot; records missing required data are listed before export |

### 13.3 Period Hard Lock (FR-044, BR-11) - P1, Built, API

Owner only, on a closed period, oldest first (`NOT_CLOSED`, `EARLIER_NOT_LOCKED`), with a warning that it cannot be undone. A hard-locked period rejects postings, voids, and reopening (`PERIOD_HARD_LOCKED`). The check runs when a transaction is saved, before anything else is written. User and time are recorded.

### 13.4 Fixed Assets (FR-130 to FR-132) - P1, fair value P2

- Register: name, acquisition date and cost, commercial life in months, fiscal group, fiscal method.
- A month-end run posts commercial depreciation to the ledger and records fiscal depreciation in the tax sub-ledger. A period cannot be run twice.
- Fair value and impairment are available only to PSAK companies.

### 13.5 Fiscal Reconciliation and Deferred Tax (FR-094, FR-095) - P1

- Fiscal profit = commercial profit + positive corrections - negative corrections. Each correction drills down to its account.
- Accounts without a fiscal status are listed before the calculation.
- Deferred tax = temporary difference x corporate rate (default 22%). The journal is shown for review before posting.

### 13.6 Bank Import and Reconciliation (FR-053, FR-054) - P1, API

CSV or Excel import with a preview and error list before saving. The system suggests matches by amount and date; the user confirms each one.

API: the import (CSV or `.xlsx`) checks opening balance plus lines against the closing balance (`STATEMENT_UNBALANCED`) and asks to confirm a file imported before (`DUPLICATE_STATEMENT`). A statement line matches one ledger line of the same amount. A bank fee or interest line can be recorded and matched in one step, and a line can be excluded. Reconciling needs every line matched or excluded (`LINES_UNMATCHED`) and freezes the statement until it is reopened. A matched transaction cannot be voided until it is unmatched.

### 13.7 Document Archive (FR-140 to FR-146)

| Function | Specification | Priority |
|----------|---------------|----------|
| Retention | Records and attachments are kept at least 10 years; removal of an attachment on a posted record is refused. Built; API: the database itself refuses the removal, and files are copied nightly to a second location | P0 |
| Integrity | Attachments encrypted; SHA-256 recorded on upload and checked on download. API: encrypted at rest in storage, and a file that no longer matches its hash is refused (`ATTACHMENT_CORRUPT`) | P1 |
| Search | By account code, tax year, contact, document number, and OCR text | P1 |
| Access log | Every open and download records user and time. API: every attachment download is written to the audit trail | P1 |
| Camera scan | From the mobile browser, attached to a transaction | P1 |
| Signature and e-Meterai | Through a licensed provider | P2 |
| Push and tracking link | Approval notifications; a status link that shows no financial data beyond the document status | P2 |

### 13.8 Other Planned Items

| Requirement | Summary | Priority |
|-------------|---------|----------|
| FR-006, FR-007 | Two-factor login; switching between companies | P1 |
| FR-023, FR-123, FR-125 | CSV import and export; company backup | P1 |
| FR-036, FR-037 | Recurring journals; multi-currency | P1 |
| FR-066, FR-067, FR-069 | Quotes and credit notes; aging report and reminders; payment links | P1 |
| FR-075, FR-076 | Purchase orders and debit notes; payable aging and alerts | P1 |
| FR-080 to FR-082 | Products, stock, warehouses | P1 |
| FR-105, FR-106, FR-112, FR-124 | Comparisons, branch or project filters, trend charts, receipt OCR | P1 |
| FR-068, FR-077, FR-083, FR-107, FR-108, FR-113, FR-126, FR-127 | Recurring invoices, multi-step approval, costing methods, report builder, notes to the financial statements (CaLK), ratios and budgets, public API, AI assistant | P2 |

API, built already: comparison reports (FR-105, see 12.1); receivable and payable aging reports (part of FR-067, reminders not yet); company data export as a ZIP of CSV files with the attached files (FR-125); API keys for integrations, per company with a fixed role (part of FR-126, webhooks not yet).

## 14. Gaps Between the Prototype and the Requirements

| # | Gap | Requirement |
|---|-----|-------------|
| 1 | No backend: data is in the browser, so tenant isolation, encryption, password hashing, and email delivery are simulated. The API provides these, except real email delivery, which waits for the choice of an email provider | NFR-021 to NFR-024 |
| 2 | Audit records have no IP address, because the browser cannot see it. The API records it | [05](05-data-model.md) |
| 3 | PDF output relies on the browser print function. The API renders invoice PDFs itself (FR-063); reports are still printed from the browser (FR-104) | FR-063, FR-104 |

## 15. Traceability

| Section | PRD requirements | Use cases | User stories |
|---------|------------------|-----------|--------------|
| 4 Authentication and users | FR-001 to FR-005 | UC-01 to UC-03 | US-001, US-004, US-005 |
| 5 Company setup | FR-010 to FR-016 | UC-01, UC-04, UC-05 | US-001 to US-003 |
| 6 Chart of accounts | FR-020 to FR-022, FR-024 | UC-04 | US-002 |
| 7 Journals and periods | FR-030 to FR-035, FR-040 to FR-043 | UC-06, UC-07, UC-15, UC-16 | US-010 to US-015 |
| 8 Sales | FR-060 to FR-065 | UC-08 to UC-10 | US-020 to US-024 |
| 9 Purchases | FR-070 to FR-074 | UC-11, UC-12 | US-030 to US-032 |
| 10 Cash and bank | FR-050 to FR-052 | UC-13, UC-14 | US-040, US-041 |
| 12 Reports, dashboard, audit | FR-100 to FR-104, FR-110, FR-111, FR-120, FR-121 | UC-17, UC-18 | US-050 to US-054, US-070 |
| 13 Planned | Remaining FR | UC-19 to UC-24 | Remaining US |

## 16. Open Points

1. Should Staff see financial statements? The current answer is no.
2. Should vendor overpayments or advances be supported, as customer deposits are?
3. The business questions in [PRD section 14](01-prd.md#14-open-questions) also apply.
