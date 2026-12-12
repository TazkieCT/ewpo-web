# Process Flows

## 1. Onboarding

```mermaid
flowchart TD
    A([Start]) --> B[Sign up with email and password]
    B --> C[Verify email]
    C --> D[Create company profile]
    D --> E[Choose CoA template]
    E --> F[Seed chart of accounts and periods]
    F --> G{Have existing balances?}
    G -- Yes --> H[Enter opening balances]
    H --> I{Debits equal credits?}
    I -- No --> H
    I -- Yes --> J[Post opening journal]
    G -- No --> K[Skip]
    J --> L[Invite team members]
    K --> L
    L --> M([Dashboard ready])
```

## 2. Order to Cash (Sales)

```mermaid
flowchart TD
    A([Start]) --> B[Create invoice draft]
    B --> C{Ready to issue?}
    C -- No --> B
    C -- Yes --> D[Approve and number invoice]
    D --> E[Post journal: Dr AR, Cr Revenue and VAT]
    E --> F[Send PDF by email]
    F --> G[Status: Sent]
    G --> H{Payment received?}
    H -- No --> I{Past due date?}
    I -- Yes --> J[Status: Overdue and send reminder]
    J --> H
    I -- No --> H
    H -- Partial --> K[Post payment: Dr Cash, Cr AR]
    K --> L[Status: Partially Paid]
    L --> H
    H -- Full --> M[Post payment: Dr Cash, Cr AR]
    M --> N[Status: Paid]
    N --> O([End])
```

## 3. Procure to Pay (Purchases)

```mermaid
flowchart TD
    A([Start]) --> B[Staff records bill and attaches document]
    B --> C[Submit for approval]
    C --> D{Accountant decision}
    D -- Reject --> E[Return to draft with comment]
    E --> B
    D -- Approve --> F[Post journal: Dr Expense, Cr AP]
    F --> G[Status: Approved]
    G --> H{Pay now?}
    H -- No --> I[Wait for due date and alert]
    I --> H
    H -- Yes --> J[Record payment: Dr AP, Cr Cash]
    J --> K{Fully paid?}
    K -- No --> L[Status: Partially Paid]
    L --> H
    K -- Yes --> M[Status: Paid]
    M --> N([End])
```

## 4. Journal Posting Validation

```mermaid
flowchart TD
    A([Post journal]) --> B{At least 2 lines?}
    B -- No --> X[Reject: not enough lines]
    B -- Yes --> C{Debit equals credit?}
    C -- No --> Y[Reject: show difference]
    C -- Yes --> D{All accounts active?}
    D -- No --> Z[Reject: inactive account]
    D -- Yes --> E{Period open?}
    E -- No --> W[Reject: period closed]
    E -- Yes --> F[Assign journal number]
    F --> G[Save as Posted]
    G --> H[Write audit log]
    H --> I([Done])
```

## 5. Month-End Close

```mermaid
flowchart TD
    A([Month ends]) --> B[Enter remaining transactions]
    B --> C[Reconcile bank accounts]
    C --> D[Post adjusting journals]
    D --> E[Run trial balance]
    E --> F{Balanced and reviewed?}
    F -- No --> D
    F -- Yes --> G[Run close checklist]
    G --> H{Blocking issues?}
    H -- Yes --> D
    H -- No --> I[Close period]
    I --> J{Last period of fiscal year?}
    J -- Yes --> K[Year-end closing to Retained Earnings]
    J -- No --> L[Generate reports]
    K --> L
    L --> M([End])
```

From Phase 2, month-end also runs depreciation and fiscal reconciliation:

```mermaid
flowchart TD
    A([Month-end batch]) --> B[Calculate commercial and fiscal depreciation]
    B --> C[Post commercial depreciation to the general ledger]
    B --> D[Record fiscal depreciation in the tax sub-ledger]
    C --> E[Sum permanent differences into fiscal corrections]
    D --> F[Compare commercial and fiscal amounts]
    E --> G[Fiscal reconciliation report]
    F --> H[Temporary difference x corporate tax rate]
    H --> I[Post deferred tax asset or liability]
    G --> J[Review reports]
    I --> J
    J --> K([Close period])
```

The deferred tax balance follows the cumulative temporary difference. Fiscal depreciation ahead of commercial gives a liability; the reverse gives an asset.

### 5.1 Taxed Sale or Purchase

```mermaid
flowchart TD
    A([Enter transaction]) --> B{Period open?}
    B -- No --> X[Reject: period locked]
    B -- Yes --> C[Read PKP status and tax object code]
    C --> D[Calculate DPP, VAT and withholding tax]
    D --> E[Build net, VAT, withholding and AR or AP lines]
    E --> F{Debit equals credit?}
    F -- No --> Y[Reject]
    F -- Yes --> G[Save document and journal in one database transaction]
    G --> H[Store attachment encrypted with SHA-256 hash]
    H --> I[Write audit log with user and IP address]
    I --> J([Done])
```

## 6. Invoice Status Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Draft
    Draft --> Sent: approve and send
    Draft --> [*]: delete draft
    Sent --> PartiallyPaid: partial payment
    Sent --> Paid: full payment
    Sent --> Overdue: due date passed
    Overdue --> PartiallyPaid: partial payment
    Overdue --> Paid: full payment
    PartiallyPaid --> Paid: remaining paid
    PartiallyPaid --> Overdue: due date passed
    Sent --> Void: void
    Overdue --> Void: void
    Paid --> Void: void after unapplying payments
    Void --> [*]
    Paid --> [*]
```

## 7. Accounting Period Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Open
    Open --> Closed: close period (soft lock)
    Closed --> Open: reopen (Owner only)
    Closed --> HardLocked: hard lock after audit or tax filing
    HardLocked --> [*]
```

Hard lock is planned for Phase 2. The MVP has Open and Closed only.

## 8. Sequence: Create and Send Invoice

```mermaid
sequenceDiagram
    actor Staff
    participant UI as Web App
    participant API as Backend API
    participant DB as Database
    participant Q as Job Queue
    participant Mail as Email Service

    Staff->>UI: Fill invoice and click Approve and Send
    UI->>API: POST /invoices
    API->>DB: Begin transaction
    API->>DB: Insert invoice and lines
    API->>DB: Insert journal and journal lines
    API->>DB: Insert audit log
    API->>DB: Commit
    API-->>UI: 201 Created (invoice number)
    API->>Q: Enqueue send-invoice job
    Q->>API: Render PDF
    Q->>Mail: Send email with PDF
    Mail-->>Q: Delivery status
    Q->>DB: Update invoice send status
    UI-->>Staff: Show invoice as Sent
```

## 9. Sequence: Record Customer Payment

```mermaid
sequenceDiagram
    actor Staff
    participant UI as Web App
    participant API as Backend API
    participant DB as Database

    Staff->>UI: Choose customer and enter payment
    UI->>API: GET /customers/{id}/open-invoices
    API->>DB: Query open invoices
    DB-->>API: Invoices
    API-->>UI: Invoice list
    Staff->>UI: Allocate amount and submit
    UI->>API: POST /payments
    API->>DB: Begin transaction
    API->>API: Validate allocation and period
    API->>DB: Insert payment and allocations
    API->>DB: Post journal (Dr Cash, Cr AR)
    API->>DB: Update invoice balances and statuses
    API->>DB: Write audit log
    API->>DB: Commit
    API-->>UI: 201 Created
    UI-->>Staff: Show updated balances
```

## 10. Sequence: Generate Profit and Loss Report

```mermaid
sequenceDiagram
    actor User
    participant UI as Web App
    participant API as Backend API
    participant DB as Database
    participant Cache as Cache

    User->>UI: Select report and date range
    UI->>API: GET /reports/profit-loss?from=&to=
    API->>API: Check permission and company scope
    API->>Cache: Look up cached result
    alt Cache hit
        Cache-->>API: Cached report
    else Cache miss
        API->>DB: Aggregate posted journal lines by account
        DB-->>API: Balances
        API->>API: Group by account type and compute net profit
        API->>Cache: Store result
    end
    API-->>UI: Report data
    UI-->>User: Render report with drill-down links
```

## 11. Sequence: Close Period

```mermaid
sequenceDiagram
    actor Acc as Accountant
    participant UI as Web App
    participant API as Backend API
    participant DB as Database

    Acc->>UI: Open Period Close
    UI->>API: GET /periods/{id}/close-checklist
    API->>DB: Check drafts, unbalanced entries, reconciliations
    DB-->>API: Results
    API-->>UI: Checklist with warnings and blockers
    Acc->>UI: Confirm close
    UI->>API: POST /periods/{id}/close
    API->>DB: Begin transaction
    API->>DB: Verify no blockers
    API->>DB: Set period status Closed
    API->>DB: Write audit log
    API->>DB: Commit
    API-->>UI: 200 OK
    UI-->>Acc: Period shown as Closed
```
