# Personas and User Stories

## 1. Personas

### Budi, Small Business Owner
- **Role:** Owner of a trading company, 12 employees.
- **Goals:** Know cash position daily, see who owes him money, stop relying on spreadsheets.
- **Pain points:** Little accounting knowledge, late reports from the outside accountant.
- **Ewpo role:** Owner.

### Sari, Finance and Admin Staff
- **Role:** Handles daily invoices, bills, and payments.
- **Goals:** Enter data quickly and avoid mistakes.
- **Pain points:** Duplicate entry, hunting for receipts, unclear debit/credit.
- **Ewpo role:** Staff.

### Rina, Accountant
- **Role:** In-house or external accountant serving one or more companies.
- **Goals:** Reliable ledger, easy review and correction, clean period closing, audit-ready records.
- **Pain points:** Messy source data, no audit trail, month-end rush.
- **Ewpo role:** Accountant.

### Andi, Auditor or Advisor
- **Role:** External reviewer.
- **Goals:** Read-only access to reports and traceability back to source documents.
- **Ewpo role:** Viewer.

## 2. Role and Permission Matrix

Legend: **F** full, **C** create/edit own drafts, **R** read only, **-** no access.

| Capability | Owner | Accountant | Staff | Viewer |
|------------|:-----:|:----------:|:-----:|:------:|
| Company settings | F | R | - | - |
| Invite/manage users | F | - | - | - |
| Chart of accounts | F | F | R | R |
| Manual journals | F | F | C (draft) | R |
| Post journals | F | F | - | - |
| Invoices and bills | F | F | C | R |
| Void documents | F | F | - | - |
| Record payments | F | F | C | R |
| Cash and bank | F | F | C | R |
| Close/reopen period | F | Close only | - | - |
| Hard lock period (proposed) | F | - | - | - |
| Fixed assets | F | F | R | R |
| Fiscal reconciliation and deferred tax | F | F | - | R |
| Reports | F | F | R (limited) | R |
| Audit trail | F | R | - | R |
| Export data | F | F | - | R |

## 3. User Stories

Priority and acceptance criteria apply to the MVP unless marked otherwise.

### Epic A: Account and Company Setup

| ID | Story | Priority |
|----|-------|----------|
| US-001 | As a new user, I want to sign up and create my company so that I can start using Ewpo. | P0 |
| US-002 | As an owner, I want to pick a chart of accounts template for my industry so that I do not build accounts from scratch. | P0 |
| US-003 | As an owner, I want to enter opening balances so that my books start from the correct position. | P0 |
| US-004 | As an owner, I want to invite staff and an accountant with specific roles so that they only access what they need. | P0 |
| US-005 | As a user, I want to reset my password by email so that I can regain access. | P0 |
| US-006 | As an accountant, I want to switch between companies so that I can serve multiple clients. | P1 |

**Acceptance criteria, US-003:**
- Given a start date, when I enter balances for accounts, then the system requires total debits to equal total credits before saving.
- Opening balances create a single opening journal dated on the start date.

### Epic B: Core Accounting

| ID | Story | Priority |
|----|-------|----------|
| US-010 | As an accountant, I want to create a manual journal so that I can record adjustments. | P0 |
| US-011 | As an accountant, I want the system to block unbalanced journals so that the books stay correct. | P0 |
| US-012 | As an accountant, I want to reverse a posted journal so that I can correct errors without deleting history. | P0 |
| US-013 | As an accountant, I want a ledger per account with drill-down to the source document so that I can trace any number. | P0 |
| US-014 | As an accountant, I want a trial balance so that I can verify the books before reporting. | P0 |
| US-015 | As an accountant, I want to close a period so that no one changes finalized numbers. | P0 |
| US-016 | As an accountant, I want recurring journals so that I do not retype monthly entries. | P1 |

**Acceptance criteria, US-011:**
- Saving a journal with total debit not equal to total credit shows an error with the difference.
- A journal needs at least two lines and one debit and one credit.

**Acceptance criteria, US-015:**
- After closing, creating or posting any entry dated in that period is rejected with a clear message.
- Only Owner can reopen, and the reopen is recorded in the audit trail.

### Epic C: Sales

| ID | Story | Priority |
|----|-------|----------|
| US-020 | As a staff member, I want to create a customer so that I can invoice them. | P0 |
| US-021 | As a staff member, I want to create and send an invoice by email so that customers receive it quickly. | P0 |
| US-022 | As a staff member, I want to record a customer payment, including partial payments, so that balances stay accurate. | P0 |
| US-023 | As an owner, I want to see overdue invoices so that I can follow up. | P0 |
| US-024 | As an accountant, I want to void an invoice so that errors are corrected with a reversal. | P0 |
| US-025 | As an owner, I want automatic payment reminders so that customers pay on time. | P1 |
| US-026 | As a staff member, I want to issue a credit note so that I can handle returns. | P1 |

**Acceptance criteria, US-022:**
- A payment can be applied to one or more invoices of the same customer.
- Paying less than the balance sets the invoice to Partially Paid.
- Paying more than the balance asks me to record the excess as a customer deposit.

### Epic D: Purchases

| ID | Story | Priority |
|----|-------|----------|
| US-030 | As a staff member, I want to record a vendor bill and attach the document so that expenses are tracked with proof. | P0 |
| US-031 | As an accountant, I want to approve bills before they affect the books so that staff cannot post unchecked entries. | P0 |
| US-032 | As a staff member, I want to record vendor payments so that payables decrease correctly. | P0 |
| US-033 | As an owner, I want due-date alerts for bills so that I avoid late fees. | P1 |
| US-034 | As an owner, I want multi-step approval for large bills so that spending is controlled. | P2 |

### Epic E: Cash and Bank

| ID | Story | Priority |
|----|-------|----------|
| US-040 | As a staff member, I want to record cash in and cash out quickly so that daily transactions are captured. | P0 |
| US-041 | As an owner, I want to transfer funds between accounts so that internal movements are recorded. | P0 |
| US-042 | As an accountant, I want to import a bank statement so that I can reconcile faster. | P1 |
| US-043 | As an accountant, I want suggested matches during reconciliation so that I save time. | P1 |

### Epic F: Reports and Dashboard

| ID | Story | Priority |
|----|-------|----------|
| US-050 | As an owner, I want a profit and loss report so that I know if the business is profitable. | P0 |
| US-051 | As an owner, I want a balance sheet so that I know what the company owns and owes. | P0 |
| US-052 | As an owner, I want a cash flow statement so that I understand where cash came from and went. | P0 |
| US-053 | As an accountant, I want to export reports to PDF and Excel so that I can share them. | P0 |
| US-054 | As an owner, I want a dashboard so that I see key numbers when I log in. | P0 |
| US-055 | As an owner, I want to compare this month to last month so that I see trends. | P1 |
| US-056 | As an owner, I want to filter reports by branch or project so that I see performance per unit. | P1 |

### Epic G: Tax (Indonesia)

| ID | Story | Priority |
|----|-------|----------|
| US-060 | As an accountant, I want VAT applied on invoices and bills so that tax is recorded correctly. | P1 |
| US-061 | As an accountant, I want withholding tax on vendor payments so that obligations are tracked. | P1 |
| US-062 | As an accountant, I want a tax summary and a Coretax-compatible export so that I can prepare filings. | P1 |
| US-063 | As an accountant, I want each account to carry a fiscal status so that fiscal corrections are collected automatically. | P1 |
| US-064 | As an accountant, I want a fiscal reconciliation and deferred tax calculation so that I can prepare the annual corporate tax return. | P1 |
| US-065 | As an accountant, I want one asset to carry commercial and fiscal depreciation so that I do not keep a second spreadsheet. | P1 |
| US-066 | As an owner, I want to choose PSAK, SAK EP, or SAK EMKM so that reports follow the right standard. | P1 |

**Acceptance criteria, US-064:**
- Fiscal profit equals commercial profit plus positive corrections minus negative corrections, and each correction drills down to its account.
- The deferred tax journal is shown for review before it is posted.

### Epic H: Audit and Data

| ID | Story | Priority |
|----|-------|----------|
| US-070 | As an auditor, I want an audit trail so that I can see who changed what and when. | P0 |
| US-071 | As an accountant, I want to attach files to transactions so that evidence stays with the entry. | P0 |
| US-072 | As a staff member, I want to upload a receipt and get a draft entry so that I save typing. | P1 |
| US-073 | As an owner, I want to export all company data so that I own my data. | P1 |
| US-074 | As a developer, I want a public API so that I can integrate Ewpo with other systems. | P2 |
| US-075 | As an auditor, I want to see who opened or downloaded a document so that access to evidence is traceable. | P1 |
| US-076 | As a staff member, I want to find a document by account, tax year, contact, or number so that I can answer audit requests quickly. | P1 |
| US-077 | As an owner, I want to sign documents and apply e-Meterai from my phone so that documents are finalized faster. | P2 |
