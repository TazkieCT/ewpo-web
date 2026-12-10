import type { ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Guard, Shell } from './app/Shell'
import { useApp } from './app/useApp'
import { LanguageProvider } from './i18n'
import { ToastProvider } from './ui/toast'
import { AcceptInvite, CheckEmail, ForgotPassword, Login, Outbox, Register, ResetPassword, VerifyEmail } from './pages/auth/AuthPages'
import { Onboarding } from './pages/onboarding/Onboarding'
import { Dashboard } from './pages/Dashboard'
import { WorkQueuePage } from './pages/queue/WorkQueue'
import { AccountsPage } from './pages/accounts/AccountsPage'
import { OpeningBalancesPage } from './pages/accounts/OpeningBalances'
import { JournalDetail, JournalForm, JournalList } from './pages/journals/Journals'
import { ContactDetail, ContactsPage } from './pages/contacts/Contacts'
import { InvoiceDetail, InvoiceList } from './pages/sales/Invoices'
import { InvoiceForm } from './pages/sales/InvoiceForm'
import { InvoicePrint } from './pages/sales/InvoicePrint'
import { BillDetail, BillList } from './pages/purchases/Bills'
import { BillForm } from './pages/purchases/BillForm'
import { PaymentDetail, PaymentForm, PaymentList } from './pages/payments/Payments'
import { CashDetail, CashForm, CashPage } from './pages/cash/Cash'
import { PeriodsPage } from './pages/periods/Periods'
import { ReportsHome } from './pages/reports/ReportsHome'
import { BalanceSheetReport, CashFlowReport, GeneralLedgerReport, ProfitLossReport, TrialBalanceReport } from './pages/reports/Reports'
import { AuditPage } from './pages/audit/Audit'
import { SettingsPage } from './pages/settings/Settings'

function RequireAuth({ children }: { children: ReactNode }) {
  const { user } = useApp()
  const location = useLocation()
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  return <>{children}</>
}

// Onboarding (process flow 1) must finish before the books open.
function RequireCompany({ children }: { children: ReactNode }) {
  const { company, membership } = useApp()
  if (!company || !membership) return <Navigate to="/onboarding" replace />
  if (company.onboardingStep !== 'done') return <Navigate to="/onboarding" replace />
  return <>{children}</>
}

export default function App() {
  return (
    <LanguageProvider>
      <ToastProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/check-email" element={<CheckEmail />} />
            <Route path="/verify-email" element={<VerifyEmail />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/accept-invite" element={<AcceptInvite />} />
            <Route path="/outbox" element={<Outbox />} />
            <Route
              path="/onboarding"
              element={
                <RequireAuth>
                  <Onboarding />
                </RequireAuth>
              }
            />
            <Route
              path="/sales/invoices/:id/print"
              element={
                <RequireAuth>
                  <RequireCompany>
                    <Guard perm="documents.view">
                      <InvoicePrint />
                    </Guard>
                  </RequireCompany>
                </RequireAuth>
              }
            />
            <Route
              element={
                <RequireAuth>
                  <RequireCompany>
                    <Shell />
                  </RequireCompany>
                </RequireAuth>
              }
            >
              <Route index element={<Dashboard />} />
              <Route path="queue" element={<WorkQueuePage />} />

              <Route path="sales/invoices" element={<Guard perm="documents.view"><InvoiceList /></Guard>} />
              <Route path="sales/invoices/new" element={<Guard perm="documents.create"><InvoiceForm /></Guard>} />
              <Route path="sales/invoices/:id" element={<Guard perm="documents.view"><InvoiceDetail /></Guard>} />
              <Route path="sales/invoices/:id/edit" element={<Guard perm="documents.create"><InvoiceForm /></Guard>} />
              <Route path="sales/payments" element={<Guard perm="documents.view"><PaymentList direction="in" /></Guard>} />
              <Route path="sales/payments/new" element={<Guard perm="payments.create"><PaymentForm direction="in" /></Guard>} />
              <Route path="sales/payments/:id" element={<Guard perm="documents.view"><PaymentDetail /></Guard>} />
              <Route path="sales/customers" element={<Guard perm="documents.view"><ContactsPage kind="customer" /></Guard>} />
              <Route path="sales/customers/:id" element={<Guard perm="documents.view"><ContactDetail kind="customer" /></Guard>} />

              <Route path="purchases/bills" element={<Guard perm="documents.view"><BillList /></Guard>} />
              <Route path="purchases/bills/new" element={<Guard perm="documents.create"><BillForm /></Guard>} />
              <Route path="purchases/bills/:id" element={<Guard perm="documents.view"><BillDetail /></Guard>} />
              <Route path="purchases/bills/:id/edit" element={<Guard perm="documents.create"><BillForm /></Guard>} />
              <Route path="purchases/payments" element={<Guard perm="documents.view"><PaymentList direction="out" /></Guard>} />
              <Route path="purchases/payments/new" element={<Guard perm="payments.create"><PaymentForm direction="out" /></Guard>} />
              <Route path="purchases/payments/:id" element={<Guard perm="documents.view"><PaymentDetail /></Guard>} />
              <Route path="purchases/vendors" element={<Guard perm="documents.view"><ContactsPage kind="vendor" /></Guard>} />
              <Route path="purchases/vendors/:id" element={<Guard perm="documents.view"><ContactDetail kind="vendor" /></Guard>} />

              <Route path="cash" element={<Guard perm="documents.view"><CashPage /></Guard>} />
              <Route path="cash/new" element={<Guard perm="cash.create"><CashForm /></Guard>} />
              <Route path="cash/:id" element={<Guard perm="documents.view"><CashDetail /></Guard>} />

              <Route path="journals" element={<Guard perm="journals.view"><JournalList /></Guard>} />
              <Route path="journals/new" element={<Guard perm="journals.draft"><JournalForm /></Guard>} />
              <Route path="journals/:id" element={<Guard perm="journals.view"><JournalDetail /></Guard>} />
              <Route path="journals/:id/edit" element={<Guard perm="journals.draft"><JournalForm /></Guard>} />
              <Route path="accounts" element={<Guard perm="accounts.view"><AccountsPage /></Guard>} />
              <Route path="accounts/opening-balances" element={<Guard perm="opening.edit"><OpeningBalancesPage /></Guard>} />
              <Route path="periods" element={<Guard perm="periods.view"><PeriodsPage /></Guard>} />

              <Route path="reports" element={<Guard perm="reports.view"><ReportsHome /></Guard>} />
              <Route path="reports/profit-loss" element={<Guard perm="reports.view"><ProfitLossReport /></Guard>} />
              <Route path="reports/balance-sheet" element={<Guard perm="reports.view"><BalanceSheetReport /></Guard>} />
              <Route path="reports/cash-flow" element={<Guard perm="reports.view"><CashFlowReport /></Guard>} />
              <Route path="reports/trial-balance" element={<Guard perm="reports.view"><TrialBalanceReport /></Guard>} />
              <Route path="reports/general-ledger" element={<Guard perm="reports.view"><GeneralLedgerReport /></Guard>} />
              <Route path="audit" element={<Guard perm="audit.view"><AuditPage /></Guard>} />
              <Route path="settings" element={<Guard perm="settings.view"><SettingsPage /></Guard>} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </LanguageProvider>
  )
}
