# Ewpo web app (frontend)

The browser app for Ewpo, built from the product docs in [`../docs`](../docs). It covers the MVP (P0) scope of the PRD and follows the process flows in [04-process-flows.md](../docs/04-process-flows.md).

There is no backend yet. A mock backend in `src/api` runs in the browser and stores data in `localStorage`. It applies the same business rules the real API must apply (BR-01 to BR-09), so every flow works end to end. Emails go to a simulated outbox at `/outbox`.

## Run it

```bash
cd web
npm install
npm run dev        # http://localhost:5173
npm test           # ledger, flow and translation tests (Vitest)
npm run build      # typecheck and production build
```

To start fresh, clear the site data for localhost in the browser (or run `localStorage.clear()` in the console).

## Stack

React 19, TypeScript, Vite, Tailwind CSS 4, React Router 7, decimal.js for money. Docs/06 recommends "React or Vue with TypeScript"; the final stack decision (roadmap Phase 0) is still open.

## Structure

| Path | What it holds |
|------|---------------|
| `src/domain` | Pure accounting logic with no UI: types (docs/05), money, ledger engine, document totals, reports, permissions, chart-of-accounts templates |
| `src/api` | Mock backend: one module per API area in docs/06. Every write runs in one atomic transaction and writes the audit log |
| `src/pages` | Screens, grouped by module |
| `src/ui` | Shared components (form controls, tables, dialogs, status badges, attachments) |
| `src/i18n` | Indonesian (default) and English text. English strings are the keys; `id.ts` holds the Indonesian |

**Swapping in the real backend:** pages call only `src/api/*` and read data through `useApp()`. Replace the `src/api` modules with HTTP calls to `/api/v1` and move reads to fetched queries. `src/domain` stays as the reference implementation and the test oracle for the server.

## Flows and screens

| Doc flow / use case | Screens |
|---------------------|---------|
| Flow 1, UC-01 Onboarding | `/register` → `/check-email` → `/outbox` → `/verify-email` → `/login` → `/onboarding` (company, CoA template, opening balances, invite team) → `/` |
| UC-02 Log in, password reset | `/login`, `/forgot-password`, `/reset-password` |
| UC-03 Invite user | `/settings?tab=users`, `/accept-invite` |
| UC-04, UC-05 Chart of accounts, opening balances | `/accounts`, `/accounts/opening-balances` |
| UC-06, UC-07, Flow 4 Journals | `/journals`, `/journals/new`, `/journals/:id` (post, reverse) |
| Flow 2, UC-08 to UC-10 Order to cash | `/sales/invoices/new` → `/sales/invoices/:id` (approve and send, PDF, retry email, void) → `/sales/payments/new` |
| Flow 3, UC-11, UC-12 Procure to pay | `/purchases/bills/new` → submit → approve or reject → `/purchases/payments/new` |
| UC-13, UC-14 Cash in/out, transfers | `/cash`, `/cash/new?type=in|out|transfer` |
| Flow 5, UC-15, UC-16 Month-end close | `/periods` (checklist, close, year-end, reopen) |
| UC-17 Reports | `/reports/*`: profit and loss, balance sheet, cash flow, trial balance, general ledger, with drill-down to source documents and PDF/Excel export |
| UC-18 Audit trail | `/audit` |

## Decisions where the docs left room

These are interpretations, not settled requirements. Each needs a product decision.

1. **Staff and posting.** The permission matrix gives Staff "C" on invoices and payments, but UC-08 and UC-09 have Staff approve, send and record payments. The app follows the use cases: Staff can issue invoices, record payments and cash. Staff save manual journals as drafts only, and only Owner or Accountant approve bills.
2. **"Reports R (limited)" for Staff.** Read here as no financial statements; Staff see receivables and payables through the sales and purchases lists.
3. **Drafts must balance.** US-011 says saving an unbalanced journal shows an error, so drafts are checked too, not only posted journals.
4. **Bill status "Awaiting approval".** FR-072 lists no submitted state. UC-11 needs one between Draft and Approved, so it was added.
5. **Void date.** Invoices and bills are reversed on their own date, so their period must still be open (UC-10 1a). Payments and cash are reversed the same way.
6. **Periods reopen latest first.** This keeps the UC-15 rule that all earlier periods are closed.
7. **Overdue is derived** from the due date and never stored, so it cannot go stale.
8. **Account subtype.** Added to the account model (not in docs/05) because the cash flow statement needs to know which balances are cash, working capital, investing or financing.
9. **Rounding.** Line amounts are rounded half-up to 2 decimals; totals are sums of rounded lines.

## Compliance features from the reference documents

Built from the PDFs in `docs/` (PRD FR-015, FR-016, FR-024, FR-044, FR-140, FR-141):

| Feature | Where |
|---------|-------|
| Accounting standard (PSAK, SAK EP, SAK EMKM) and PKP status; 16-digit NPWP | Onboarding and `/settings` |
| Fiscal status, tax object code and valuation method per account; fair value only under PSAK | `/accounts` |
| VAT only for a PKP company; PPN 11% and 12% rates | Invoice and bill lines |
| Hard lock of closed periods, Owner only, oldest first, never reopened | `/periods` |
| A closed period must be reopened before a correction | `/periods` |
| Attachments get a SHA-256 hash and cannot be removed once the record is posted | Attachment panels |

Data saved before these fields existed is read as SAK EP and PKP, so existing documents keep their VAT.

## Not in this build

- P1 and P2 features: withholding tax and the automatic tax journal, fiscal reconciliation and deferred tax, fixed assets, tax export, multi-currency, bank import and reconciliation, inventory, recurring entries, credit notes, reminders, multi-company switching, 2FA.
- Applying a customer deposit to a later invoice. Deposits are recorded as a liability; using them needs a credit-note style flow (P1).
- Server-side PDF rendering. The invoice PDF uses the browser's "Save as PDF".
- Emails are generated in English only.
- The mock backend hashes passwords with SHA-256 for convenience. The real backend must use argon2 or bcrypt (NFR-021).
- Attachments are limited to 1 MB because they live in browser storage.
