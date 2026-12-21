# Non-Functional Requirements and Roadmap

## 1. Non-Functional Requirements

### 1.1 Performance

| ID | Requirement |
|----|-------------|
| NFR-001 | Standard pages load in under 2 seconds at the 95th percentile. |
| NFR-002 | API responses for common reads are under 500 ms at the 95th percentile. |
| NFR-003 | Reports over 100,000 journal lines finish in under 10 seconds. |
| NFR-004 | Posting a journal or invoice completes in under 1 second. |

### 1.2 Availability and Reliability

| ID | Requirement |
|----|-------------|
| NFR-010 | Target monthly uptime of 99.5% at launch, rising to 99.9%. |
| NFR-011 | Daily automated backups, kept for at least 30 days. |
| NFR-012 | Recovery point objective (RPO) of 24 hours or better; recovery time objective (RTO) of 4 hours or better. |
| NFR-013 | Restore from backup is tested at least quarterly. |
| NFR-014 | All posting operations are atomic: a document and its journal are saved together or not at all. |

### 1.3 Security and Privacy

| ID | Requirement |
|----|-------------|
| NFR-020 | All traffic uses TLS 1.2 or higher. |
| NFR-021 | Passwords are hashed with a modern algorithm (argon2 or bcrypt). |
| NFR-022 | Role-based access control is enforced server-side on every endpoint. |
| NFR-023 | Cross-company data access is impossible, and covered by automated tests. |
| NFR-024 | Sensitive data is encrypted at rest. |
| NFR-025 | Login attempts are rate limited, and lockout or a delay applies after repeated failures. |
| NFR-026 | The audit log is append-only and kept for at least 10 years. |
| NFR-027 | Personal data handling follows Indonesian data protection law. |
| NFR-028 | The application passes an OWASP Top 10 review before launch. |
| NFR-029 | Transactions, attachments, and their backups needed as records are retained for at least 10 years and hosted in Indonesia. The 30-day period in NFR-011 covers operational backups only. |

### 1.4 Accuracy and Data Integrity

| ID | Requirement |
|----|-------------|
| NFR-030 | Money uses fixed-precision decimals. Rounding rules are documented and tested. |
| NFR-031 | The trial balance always balances, verified by automated checks. |
| NFR-032 | Posted data is immutable. |
| NFR-033 | Imports are validated and show a preview with errors before committing. |
| NFR-034 | Attachment integrity is verifiable through stored SHA-256 hashes. |

### 1.5 Usability and Accessibility

| ID | Requirement |
|----|-------------|
| NFR-040 | UI is available in Indonesian and English. |
| NFR-041 | Works on current versions of Chrome, Edge, Firefox, and Safari. |
| NFR-042 | Responsive layout usable on phone, tablet, and desktop browsers. |
| NFR-043 | Meets WCAG 2.1 level AA for core flows. |
| NFR-044 | Plain-language labels alongside accounting terms (for example "Money received" next to "Debit cash"). |
| NFR-045 | A new user can issue a first invoice within 15 minutes with the onboarding wizard. |

### 1.6 Scalability and Maintainability

| ID | Requirement |
|----|-------------|
| NFR-050 | Supports 1,000 active companies and 5,000 concurrent users on the initial architecture. |
| NFR-051 | Horizontal scaling of the API and worker layers. |
| NFR-052 | Automated tests: unit tests for all ledger rules, integration tests for each module, end-to-end tests for core flows. |
| NFR-053 | Continuous integration runs tests and linting on every pull request. |
| NFR-054 | Database changes are made through versioned migrations. |
| NFR-055 | Logging, metrics, and error tracking are available in every environment. |

### 1.7 Localization

| ID | Requirement |
|----|-------------|
| NFR-060 | Default timezone is Asia/Jakarta (WIB) and is configurable per company. |
| NFR-061 | Number and date formats follow the company setting (for example 1.234.567,89 or 1,234,567.89). |
| NFR-062 | IDR is the default currency, with additional currencies in Phase 2. |

## 2. Roadmap

```mermaid
gantt
    title Ewpo Roadmap (indicative)
    dateFormat  YYYY-MM-DD
    axisFormat  %b %Y

    section Phase 0: Discovery
    Documentation and PRD           :done,    p0a, 2026-12-01, 14d
    UX research and wireframes      :active,  p0b, 2026-12-15, 21d
    Tech stack decision             :         p0c, 2026-12-15, 7d

    section Phase 1: MVP
    Foundation (auth, company, CoA) :         p1a, 2027-01-12, 28d
    Ledger engine and periods       :         p1b, 2027-02-09, 28d
    Sales and purchases             :         p1c, 2027-03-09, 35d
    Cash, reports, dashboard        :         p1d, 2027-04-13, 28d
    Hardening and beta              :         p1e, 2027-05-11, 21d

    section Phase 2: Growth
    Tax (VAT, Coretax export), multi-currency :   p2a, 2027-06-01, 35d
    Bank import and reconciliation  :         p2b, 2027-07-06, 28d
    Fixed assets, fiscal reconciliation, deferred tax :p2e, after p2a, 35d
    Inventory and PO                :         p2c, 2027-08-03, 35d
    OCR, payment links, notifications :       p2d, 2027-09-07, 28d

    section Phase 3: Advanced
    API and integrations            :         p3a, 2027-10-05, 35d
    Approvals and custom reports    :         p3b, 2027-11-09, 35d
    AI assistant                    :         p3c, 2027-12-14, 35d
```

Dates are indicative and will be revised after the team and stack are confirmed.

## 3. Phase Exit Criteria

### Phase 1 (MVP)
- All P0 requirements in the PRD are implemented and tested.
- Journal rules and statements match the reference documents in this folder.
- Zero known defects that break the balance rule.
- Security review passed and backups verified.
- At least 5 beta companies have used it for one full month-end close.

### Phase 2
- Tax module matches the reference documents, and the Coretax export is checked against the current tax authority specification.
- Fiscal reconciliation and deferred tax produce the results the reference documents describe on a sample company, including the automatic tax journal example in [PRD 8.1](01-prd.md#81-automatic-tax-journal-example).
- Hard lock and 10-year retention verified.
- Bank import, OCR, and payment links available.
- Bank reconciliation reduces reconciliation time by 50% in beta feedback.

### Phase 3
- Public API documented with versioning policy.
- Approval workflow supports configurable thresholds.

## 4. Testing Strategy

| Level | Focus |
|-------|-------|
| Unit | Ledger validation, tax calculation, dual depreciation, deferred tax, rounding, status transitions |
| Integration | API endpoints with a real database, tenant isolation |
| End to end | Onboarding, order-to-cash, procure-to-pay, month-end close |
| Property based | Random journals always balance; reversal restores the original balances |
| Security | Authorization matrix tests, dependency scanning, penetration test before launch |
| Performance | Load tests on reports and posting with large datasets |
| Acceptance | A sample company with known expected statements, derived from the reference documents |

## 5. Risk Register

| # | Risk | Likelihood | Impact | Mitigation | Owner |
|---|------|-----------|--------|-----------|-------|
| R1 | Accounting logic error | Medium | High | Property tests, checks against the reference documents, sample company checks | Tech lead |
| R2 | Tax rules change | Medium | Medium | Configurable rates, check tax authority releases each quarter | Product |
| R3 | Data breach or tenant leak | Low | High | Row-level security, tests, security review | Tech lead |
| R4 | Scope creep | High | Medium | Phase gates and a prioritized backlog | Product |
| R5 | Low adoption by non-accountants | Medium | High | Onboarding wizard, plain language, templates | Product and design |
| R6 | Performance degrades with large data | Medium | Medium | Indexes, caching, load tests early | Tech lead |
| R7 | Strong incumbents | High | Medium | Focus on simplicity, speed, and price for small businesses | Product |

## 6. Definition of Done (for any feature)

- Acceptance criteria met and demoed.
- Unit and integration tests written and passing.
- Authorization and tenant scope verified.
- Audit logging in place for state-changing actions.
- Indonesian and English text provided.
- Accessibility check on new screens.
- Documentation updated.
