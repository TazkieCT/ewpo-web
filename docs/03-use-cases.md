# Use Cases

Mermaid has no native UML use case diagram, so each diagram below uses a flowchart: actors are rectangles, use cases are ovals, and the system boundary is a subgraph. `include` and `extend` relationships are dashed arrows.

## 1. Actors

| Actor | Description |
|-------|-------------|
| Owner | Full control of the company account |
| Accountant | Posts and reviews entries, closes periods |
| Staff | Enters daily transactions as drafts |
| Viewer | Read-only access (auditor, advisor) |
| Email Service | External system that sends invoices and notifications |
| OCR Service | External system that reads receipts (Phase 2) |

## 2. Overall System Use Case Diagram

```mermaid
flowchart LR
    Owner([Owner])
    Acc([Accountant])
    Staff([Staff])
    Viewer([Viewer])
    Mail([Email Service])

    subgraph Ewpo["Ewpo System"]
        direction TB
        UC1(Manage company and settings)
        UC2(Manage users and roles)
        UC3(Manage chart of accounts)
        UC4(Record journal entries)
        UC5(Manage sales)
        UC6(Manage purchases)
        UC7(Manage cash and bank)
        UC8(Close accounting period)
        UC9(View reports)
        UC10(View dashboard)
        UC11(View audit trail)
        UC12(Export data)
    end

    Owner --- UC1
    Owner --- UC2
    Owner --- UC8
    Owner --- UC10
    Acc --- UC3
    Acc --- UC4
    Acc --- UC8
    Acc --- UC9
    Staff --- UC5
    Staff --- UC6
    Staff --- UC7
    Owner --- UC9
    Viewer --- UC9
    Viewer --- UC11
    Owner --- UC11
    Acc --- UC12
    Owner --- UC12
    UC5 --- Mail
```

## 3. Module Use Case Diagrams

### 3.1 Authentication and User Management

```mermaid
flowchart LR
    Guest([Guest])
    User([Registered User])
    Owner([Owner])

    subgraph Auth["Authentication and Users"]
        A1(Register account)
        A2(Create company)
        A3(Log in)
        A4(Reset password)
        A5(Log out)
        A6(Invite user)
        A7(Assign role)
        A8(Deactivate user)
        A9(Enable 2FA)
        A10(Switch company)
    end

    Guest --- A1
    A1 -.->|include| A2
    Guest --- A4
    User --- A3
    User --- A5
    User --- A9
    User --- A10
    Owner --- A6
    A6 -.->|include| A7
    Owner --- A8
```

### 3.2 Core Accounting

```mermaid
flowchart LR
    Acc([Accountant])
    Owner([Owner])

    subgraph Core["Core Accounting"]
        C1(Manage accounts)
        C2(Create manual journal)
        C3(Validate balance)
        C4(Post journal)
        C5(Reverse journal)
        C6(View general ledger)
        C7(View trial balance)
        C8(Enter opening balances)
        C9(Close period)
        C10(Reopen period)
        C11(Run year-end closing)
        C12(Schedule recurring journal)
        C13(Hard lock period)
        C14(Manage fixed assets)
        C15(Run depreciation)
        C16(Reconcile fiscal profit)
        C17(Post deferred tax)
    end

    Acc --- C1
    Acc --- C2
    C2 -.->|include| C3
    Acc --- C4
    Acc --- C5
    C5 -.->|include| C2
    Acc --- C6
    Acc --- C7
    Owner --- C8
    Acc --- C9
    Owner --- C10
    C11 -.->|extend| C9
    Acc --- C12
    Owner --- C13
    Acc --- C14
    Acc --- C15
    Acc --- C16
    C17 -.->|extend| C16
```

### 3.3 Sales

```mermaid
flowchart LR
    Staff([Staff])
    Acc([Accountant])
    Mail([Email Service])

    subgraph Sales["Sales"]
        S1(Manage customers)
        S2(Create invoice)
        S3(Send invoice)
        S4(Generate PDF)
        S5(Record payment)
        S6(Apply payment to invoices)
        S7(Void invoice)
        S8(View receivables)
        S9(Issue credit note)
        S10(Send payment reminder)
    end

    Staff --- S1
    Staff --- S2
    Staff --- S5
    Staff --- S8
    S3 -.->|include| S4
    S3 --- Mail
    S2 -.->|extend| S3
    S5 -.->|include| S6
    Acc --- S7
    Acc --- S9
    S10 --- Mail
    S8 -.->|extend| S10
```

### 3.4 Purchases

```mermaid
flowchart LR
    Staff([Staff])
    Acc([Accountant])
    OCR([OCR Service])

    subgraph Purch["Purchases"]
        P1(Manage vendors)
        P2(Record bill)
        P3(Attach document)
        P4(Approve bill)
        P5(Pay vendor)
        P6(Void bill)
        P7(View payables)
        P8(Scan receipt)
    end

    Staff --- P1
    Staff --- P2
    P2 -.->|extend| P3
    P2 -.->|extend| P8
    P8 --- OCR
    Acc --- P4
    Staff --- P5
    Acc --- P6
    Staff --- P7
```

### 3.5 Cash, Bank, Reports

```mermaid
flowchart LR
    Staff([Staff])
    Acc([Accountant])
    Owner([Owner])
    Viewer([Viewer])

    subgraph CBR["Cash, Bank and Reports"]
        B1(Manage bank accounts)
        B2(Record cash in)
        B3(Record cash out)
        B4(Transfer between accounts)
        B5(Import bank statement)
        B6(Reconcile bank)
        R1(Profit and loss)
        R2(Balance sheet)
        R3(Cash flow)
        R4(Export to PDF or Excel)
        R5(Compare periods)
    end

    Staff --- B2
    Staff --- B3
    Staff --- B4
    Acc --- B1
    Acc --- B5
    B6 -.->|include| B5
    Acc --- B6
    Owner --- R1
    Owner --- R2
    Owner --- R3
    Viewer --- R1
    Viewer --- R2
    R1 -.->|extend| R4
    R2 -.->|extend| R4
    R3 -.->|extend| R4
    R1 -.->|extend| R5
```

## 4. Use Case Index

| ID | Name | Primary actor | Priority |
|----|------|---------------|----------|
| UC-01 | Register and create company | Guest | P0 |
| UC-02 | Log in | User | P0 |
| UC-03 | Invite user and assign role | Owner | P0 |
| UC-04 | Set up chart of accounts | Owner/Accountant | P0 |
| UC-05 | Enter opening balances | Owner | P0 |
| UC-06 | Create and post manual journal | Accountant | P0 |
| UC-07 | Reverse journal | Accountant | P0 |
| UC-08 | Create and send invoice | Staff | P0 |
| UC-09 | Record customer payment | Staff | P0 |
| UC-10 | Void invoice | Accountant | P0 |
| UC-11 | Record and approve bill | Staff/Accountant | P0 |
| UC-12 | Pay vendor | Staff | P0 |
| UC-13 | Record cash in/out | Staff | P0 |
| UC-14 | Transfer between accounts | Staff | P0 |
| UC-15 | Close accounting period | Accountant | P0 |
| UC-16 | Reopen period | Owner | P0 |
| UC-17 | View financial reports | Owner/Viewer | P0 |
| UC-18 | View audit trail | Owner/Viewer | P0 |
| UC-19 | Reconcile bank | Accountant | P1 |
| UC-20 | Scan receipt (OCR) | Staff | P1 |
| UC-21 | Register asset and run depreciation | Accountant | P1 |
| UC-22 | Reconcile fiscal profit and post deferred tax | Accountant | P1 |
| UC-23 | Hard lock period | Owner | P1 |
| UC-24 | Search documents and view access log | Accountant/Viewer | P1 |

## 5. Use Case Specifications

### UC-01: Register and Create Company

| Item | Description |
|------|-------------|
| Actor | Guest |
| Goal | Create an account and a first company |
| Preconditions | The email is not already registered |
| Trigger | Guest opens the sign-up page |
| Main flow | 1. Guest enters name, email, and password. 2. System sends a verification email. 3. Guest verifies the email. 4. Guest enters company name, tax ID, fiscal year start, and currency. 5. Guest chooses a CoA template. 6. System creates the company, seeds the chart of accounts, and assigns the Owner role. 7. System opens the dashboard. |
| Alternative flows | 2a. Email already used: system offers login or password reset. 3a. Verification link expired: system resends a new link. |
| Postconditions | User is Owner of a new company with a seeded chart of accounts and open periods |
| Business rules | BR-09 |

### UC-06: Create and Post Manual Journal

| Item | Description |
|------|-------------|
| Actor | Accountant |
| Goal | Record an adjustment that has no source document |
| Preconditions | Accountant is logged in; the target period is open |
| Main flow | 1. Accountant opens New Journal. 2. Enters date, memo, and lines (account, debit or credit, optional description). 3. System shows running totals. 4. Accountant optionally attaches files. 5. Accountant selects Post. 6. System validates the entry and assigns a journal number. 7. System saves the journal as Posted and writes an audit log entry. |
| Alternative flows | 6a. Debit does not equal credit: system blocks posting and shows the difference. 6b. Date falls in a closed period: system rejects with a message. 6c. A line uses an inactive account: system rejects the line. 5a. Accountant selects Save Draft: system stores the journal without posting. |
| Postconditions | Journal is posted and appears in the ledger and trial balance |
| Business rules | BR-01, BR-02, BR-03 |

### UC-08: Create and Send Invoice

| Item | Description |
|------|-------------|
| Actor | Staff |
| Goal | Bill a customer |
| Preconditions | Customer exists or can be created; the invoice date is in an open period |
| Main flow | 1. Staff opens New Invoice and selects a customer. 2. System fills payment terms and due date. 3. Staff adds line items (description, quantity, price, discount, tax). 4. System calculates subtotal, tax, and total. 5. Staff saves as Draft or selects Approve and Send. 6. System assigns an invoice number and posts the journal (Dr Accounts Receivable, Cr Revenue and tax payable). 7. System generates the PDF and emails it to the customer. 8. Status becomes Sent. |
| Alternative flows | 5a. Staff saves as Draft: no journal is posted. 7a. Email delivery fails: system marks the send as failed and offers a retry. 1a. Customer missing: Staff creates the customer inline. |
| Postconditions | Invoice is Sent, receivable is increased, journal is linked to the invoice |
| Business rules | BR-03, BR-06 |

### UC-09: Record Customer Payment

| Item | Description |
|------|-------------|
| Actor | Staff |
| Goal | Record money received against one or more invoices |
| Preconditions | The customer has at least one open invoice; a cash or bank account exists |
| Main flow | 1. Staff opens Receive Payment and selects the customer. 2. System lists open invoices. 3. Staff enters the date, amount, method, and deposit account. 4. Staff allocates the amount to invoices. 5. System validates the allocation. 6. System posts Dr Cash/Bank, Cr Accounts Receivable. 7. System updates each invoice status to Partially Paid or Paid. |
| Alternative flows | 5a. Amount exceeds the total outstanding: system asks to record the excess as a customer deposit. 5b. Allocation is greater than an invoice balance: system blocks it. |
| Postconditions | Invoice balances reduced, payment journal posted |
| Business rules | BR-05 |

### UC-10: Void Invoice

| Item | Description |
|------|-------------|
| Actor | Accountant |
| Goal | Cancel an invoice issued by mistake |
| Preconditions | Invoice is Sent, Partially Paid, or Paid; its period is open |
| Main flow | 1. Accountant opens the invoice and selects Void. 2. System asks for a reason. 3. System checks for linked payments. 4. System posts a reversing journal. 5. Status becomes Void and the entry is logged. |
| Alternative flows | 3a. Linked payments exist: system requires unapplying the payments first. 1a. Period is closed: system blocks the void and suggests a credit note. |
| Postconditions | Invoice no longer counts as a receivable; the original and reversing journals both remain visible |
| Business rules | BR-02, BR-03 |

### UC-11: Record and Approve Bill

| Item | Description |
|------|-------------|
| Actor | Staff (record), Accountant (approve) |
| Goal | Capture a vendor bill and recognize the expense and payable |
| Preconditions | Vendor exists or can be created |
| Main flow | 1. Staff opens New Bill and selects the vendor. 2. Staff enters the bill number, dates, and lines with expense accounts. 3. Staff attaches the vendor document. 4. Staff submits for approval. 5. Accountant reviews and approves. 6. System posts Dr Expense/Asset (and tax receivable), Cr Accounts Payable. |
| Alternative flows | 5a. Accountant rejects with a comment: bill returns to Draft. 2a. Duplicate vendor bill number: system warns before saving. |
| Postconditions | Bill is Approved, payable is increased, journal is posted |

### UC-15: Close Accounting Period

| Item | Description |
|------|-------------|
| Actor | Accountant |
| Goal | Lock a month after review |
| Preconditions | All earlier periods are closed; no draft entries remain dated in the period, or the user confirms |
| Main flow | 1. Accountant opens Period Close. 2. System runs a checklist: unbalanced entries, draft documents, unreconciled accounts. 3. Accountant reviews warnings. 4. Accountant confirms the close. 5. System locks the period and writes an audit log entry. |
| Alternative flows | 2a. Blocking errors found: system lists them and prevents the close. 4a. Final period of the fiscal year: system also runs year-end closing to Retained Earnings. |
| Postconditions | Period is Closed (soft locked); postings dated in it are rejected |
| Business rules | BR-03, BR-11 |

### UC-22: Reconcile Fiscal Profit and Post Deferred Tax

| Item | Description |
|------|-------------|
| Actor | Accountant |
| Goal | Move from commercial profit to fiscal profit and record deferred tax |
| Preconditions | Accounts have a fiscal status; depreciation has run for the period |
| Main flow | 1. Accountant opens Fiscal Reconciliation and picks a range. 2. System lists positive and negative corrections for permanent differences. 3. System lists temporary differences, including commercial against fiscal depreciation. 4. System calculates deferred tax at the configured corporate rate. 5. Accountant reviews and posts the journal. |
| Alternative flows | 2a. Accounts without a fiscal status: system lists them and asks for the status first. 5a. Period is locked: system rejects the posting. |
| Postconditions | Reconciliation is saved; deferred tax asset or liability is posted |
| Business rules | BR-01, BR-03 |

### UC-23: Hard Lock Period

| Item | Description |
|------|-------------|
| Actor | Owner |
| Goal | Make an audited or tax-reported period permanent |
| Preconditions | Period is Closed |
| Main flow | 1. Owner selects the period and chooses Hard Lock. 2. System warns that this cannot be undone. 3. Owner confirms. 4. System locks the period and records the user and time. |
| Postconditions | Period can never be reopened |
| Business rules | BR-11 |

### UC-17: View Financial Reports

| Item | Description |
|------|-------------|
| Actor | Owner, Accountant, Viewer |
| Goal | See financial position and performance |
| Preconditions | The user has report permission |
| Main flow | 1. User chooses a report. 2. User selects a date range or as-of date and optional filters. 3. System computes the report from posted journals. 4. User drills into any line to see ledger entries and then the source document. 5. User exports to PDF or Excel if needed. |
| Alternative flows | 3a. No data in range: system shows an empty state. 3b. Large report: system shows a progress indicator and then the result. |
| Postconditions | None (read-only) |
