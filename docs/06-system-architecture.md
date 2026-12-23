# System Architecture

This document describes a proposed architecture. Technology choices are recommendations and can change after the team agrees on a stack.

## 1. System Context

```mermaid
flowchart LR
    Owner([Owner])
    Acc([Accountant])
    Staff([Staff])
    Viewer([Viewer])

    Ewpo[[Ewpo Web Application]]

    Mail[(Email Service)]
    OCR[(OCR Service)]
    Storage[(Object Storage)]
    Pay[(Payment Gateway)]
    Bank[(Bank CSV files)]

    Owner --> Ewpo
    Acc --> Ewpo
    Staff --> Ewpo
    Viewer --> Ewpo
    Ewpo --> Mail
    Ewpo --> OCR
    Ewpo --> Storage
    Ewpo -.->|Phase 3| Pay
    Bank -->|import| Ewpo
```

## 2. Container Diagram

```mermaid
flowchart TB
    subgraph Client
        Browser[Web App<br/>SPA in the browser]
    end

    subgraph Backend
        Gateway[API Gateway / Reverse Proxy]
        API[Backend API<br/>REST + business logic]
        Worker[Background Worker<br/>PDF, email, imports, reports]
    end

    subgraph Data
        DB[(PostgreSQL)]
        Cache[(Redis)]
        Files[(Object Storage<br/>S3 compatible)]
        Queue[[Job Queue]]
    end

    Browser -->|HTTPS| Gateway
    Gateway --> API
    API --> DB
    API --> Cache
    API --> Files
    API --> Queue
    Queue --> Worker
    Worker --> DB
    Worker --> Files
    Worker --> Mail[(Email Service)]
```

## 3. Backend Module Structure

The backend is a modular monolith: one deployable unit, with clear internal module boundaries.

```mermaid
flowchart TB
    subgraph API["Backend API"]
        Auth[Auth and Users]
        Company[Company and Settings]
        Ledger[Ledger Engine<br/>journals, periods, validation]
        Sales[Sales]
        Purch[Purchases]
        Cash[Cash and Bank]
        Tax[Tax]
        Assets[Fixed Assets]
        Inv[Inventory]
        Report[Reporting]
        Audit[Audit Log]
        Files[Attachments]
    end

    Sales --> Ledger
    Purch --> Ledger
    Cash --> Ledger
    Inv --> Ledger
    Tax --> Ledger
    Assets --> Ledger
    Tax --> Assets
    Report --> Ledger
    Sales --> Audit
    Purch --> Audit
    Ledger --> Audit
    Auth --> Company
```

**Key design rule:** every module that affects money goes through the Ledger Engine. Only the Ledger Engine writes journals, so balance, period, and immutability rules live in one place.

Accounting standards are configuration on top of the ledger (valuation defaults and report layouts), so PSAK, SAK EP, SAK EMKM, and later SAK Syariah do not need separate ledgers.

Planned integrations from Phase 2 and 3: tax data export compatible with Coretax, e-Faktur, and e-Bupot, and licensed electronic signature and e-Meterai providers.

## 4. Recommended Technology Stack

| Layer | Recommendation | Reason |
|-------|----------------|--------|
| Frontend | React or Vue with TypeScript | Large ecosystem, strong typing for money-related forms |
| UI | Component library plus a design system | Consistent screens, faster build |
| Backend | Node.js (NestJS) or Laravel or Go | Team choice; all handle REST and background jobs |
| Database | PostgreSQL | ACID transactions, NUMERIC type, row-level security |
| Cache and queue | Redis | Report caching, job queue |
| File storage | S3-compatible storage; chosen: SeaweedFS, self-hosted (Apache-2.0) | Attachments and logos; open source, runs on our own server, and any S3-compatible service can replace it |
| PDF | Server-side PDF rendering; chosen: a PDF library (PDFKit) rather than a headless browser | Invoice PDFs attached to email, at a few MB of memory instead of several hundred; reports are printed from the browser |
| Auth | Session or JWT with refresh tokens, argon2 or bcrypt hashing | Standard and secure |
| Hosting | Container-based (Docker) | Portable across cloud providers |
| CI/CD | GitHub Actions | Repository is on GitHub |

## 5. Multi-Tenancy

- **Model:** shared database, shared schema, `company_id` on every business row.
- **Enforcement:** the API sets the active company from the authenticated membership. Row-level security in PostgreSQL provides a second layer.
- **Testing:** automated tests attempt cross-tenant reads and writes and must fail.

## 6. Security Architecture

| Area | Measure |
|------|---------|
| Transport | TLS everywhere, HSTS |
| Authentication | Hashed passwords, rate limiting, optional TOTP 2FA |
| Authorization | Role-based checks per endpoint, plus company scope check |
| Data at rest | Database and storage encryption |
| Input | Server-side validation, parameterized queries, output encoding |
| Files | Type checked from file contents, size limits, malware scan hook (planned). Downloads go through the API, so each is permission-checked and logged |
| Audit | Append-only audit log for sensitive actions, with user, time, and IP address; document open and download logging |
| Document integrity | SHA-256 hash of each attachment, checked on retrieval |
| Retention | Records and attachments kept at least 10 years; older files may then move to cold storage |
| Data location | Production data and backups hosted in Indonesia (UU KUP article 28) |
| Secrets | Environment-based secrets, never in the repository |
| Backups | Daily, encrypted, restore tested regularly |
| Compliance | Align with Indonesian personal data protection law (UU PDP) |

## 7. Deployment View

```mermaid
flowchart TB
    User([Users]) --> CDN[CDN and static hosting]
    User --> LB[Load Balancer]
    LB --> A1[API instance 1]
    LB --> A2[API instance 2]
    A1 --> PG[(PostgreSQL primary)]
    A2 --> PG
    PG --> PGR[(PostgreSQL replica)]
    A1 --> R[(Redis)]
    A2 --> R
    W[Worker instance] --> R
    W --> PG
    A1 --> S3[(Object Storage)]
    PG --> BK[(Encrypted daily backups)]
```

Environments: **local** (Docker Compose), **staging** (production-like with test data), **production**.

## 8. API Conventions

| Topic | Convention |
|-------|-----------|
| Style | REST over JSON |
| Versioning | URL prefix `/api/v1` |
| Auth | Bearer token or session cookie |
| Company scope | Derived from the session; never trusted from client input |
| Errors | Consistent shape: `code`, `message`, `details[]` |
| Pagination | Cursor or page-based, with `limit` and total count where needed |
| Idempotency | `Idempotency-Key` header on payment and posting endpoints |
| Dates and money | ISO 8601 dates; money as decimal strings |

### Sample Endpoints

| Method | Path | Purpose |
|--------|------|---------|
| POST | `/auth/login` | Log in |
| GET | `/accounts` | List chart of accounts |
| POST | `/journals` | Create a journal (draft or posted) |
| POST | `/journals/{id}/reverse` | Reverse a posted journal |
| POST | `/invoices` | Create an invoice |
| POST | `/invoices/{id}/send` | Send an invoice by email |
| POST | `/invoices/{id}/void` | Void an invoice |
| POST | `/payments` | Record a payment with allocations |
| POST | `/bills/{id}/approve` | Approve a bill |
| POST | `/periods/{id}/close` | Close a period |
| GET | `/reports/profit-loss` | Profit and loss |
| GET | `/reports/balance-sheet` | Balance sheet |
| GET | `/reports/cash-flow` | Cash flow |
| GET | `/audit-logs` | Search the audit trail |

## 9. Key Technical Decisions

| # | Decision | Rationale |
|---|----------|-----------|
| D1 | Modular monolith first | Simpler to build and operate; split later if needed |
| D2 | Double-entry ledger as the single source of truth | Every report derives from posted journal lines |
| D3 | Immutable posted journals with reversal | Auditability and trust |
| D4 | Decimal money type, no floats | Prevent rounding errors |
| D5 | Background jobs for PDF, email, import, heavy reports | Keep the UI responsive |
| D6 | Shared schema with row-level security | Cost-effective tenant isolation |
| D7 | Cache computed reports with invalidation on posting | Fast dashboards without stale data |
| D8 | Two depreciation calculations per asset, one ledger | Commercial figures go to the ledger, fiscal figures to a tax sub-ledger |
| D9 | No delete or amount-update endpoint for posted journals | Legal evidence value of the books |
