import Decimal from 'decimal.js'
import { Link } from 'react-router-dom'
import { hasOpeningJournal } from '../api/company'
import { scoped, useApp } from '../app/useApp'
import { addDays, periodLabel } from '../domain/dates'
import { balanceDue, isOverdue } from '../domain/documents'
import { D } from '../domain/money'
import { accountTotals, normalBalance, profitLoss } from '../domain/reports'
import { useLang, useT } from '../i18n'
import { cx, LinkButton, MoneyText, PageHeader, Panel, StatusBadge } from '../ui/kit'

interface Attention {
  key: string
  text: string
  amount?: Decimal
  to: string
  tone: 'danger' | 'warn' | 'info'
}

// Dashboard (FR-110, FR-111). The first thing on it is what needs doing, then
// where the cash is; this month's result comes after.
export function Dashboard() {
  const t = useT()
  const { lang } = useLang()
  const { db, companyId, today, can, user, money } = useApp()

  const invoices = scoped(db.invoices, companyId)
  const bills = scoped(db.bills, companyId)
  const period = db.periods.find((p) => p.companyId === companyId && p.startDate <= today && p.endDate >= today)

  const openInvoices = invoices.filter((i) => i.status === 'sent' || i.status === 'partially_paid')
  const overdueInvoices = openInvoices.filter((i) => isOverdue(i, today))
  const openBills = bills.filter((b) => b.status === 'approved' || b.status === 'partially_paid')
  const overdueBills = openBills.filter((b) => isOverdue(b, today))
  const dueSoon = openBills.filter((b) => !isOverdue(b, today) && b.dueDate <= addDays(today, 7))
  const sumDue = (list: Array<{ total: string; amountPaid: string }>) => list.reduce((acc, d) => acc.plus(balanceDue(d)), new Decimal(0))

  const attention: Attention[] = []
  if (overdueInvoices.length) attention.push({ key: 'ovi', tone: 'danger', text: t('{count} overdue invoices to follow up', { count: overdueInvoices.length }), amount: sumDue(overdueInvoices), to: '/sales/invoices?status=overdue' })
  const failed = invoices.filter((i) => i.sendStatus === 'failed' && i.status !== 'void')
  if (failed.length) attention.push({ key: 'fail', tone: 'danger', text: t('{count} invoices could not be emailed', { count: failed.length }), to: '/sales/invoices?send=failed' })
  if (can('bills.approve')) {
    const waiting = bills.filter((b) => b.status === 'submitted')
    if (waiting.length) attention.push({ key: 'appr', tone: 'warn', text: t('{count} bills waiting for your approval', { count: waiting.length }), amount: sumDue(waiting), to: '/purchases/bills?status=submitted' })
  }
  const returned = bills.filter((b) => b.status === 'draft' && b.rejectionComment && b.createdBy === user?.id)
  if (returned.length) attention.push({ key: 'ret', tone: 'warn', text: t('{count} of your bills were returned with comments', { count: returned.length }), to: '/purchases/bills?status=draft' })
  if (overdueBills.length) attention.push({ key: 'ovb', tone: 'danger', text: t('{count} bills are past their due date', { count: overdueBills.length }), amount: sumDue(overdueBills), to: '/purchases/bills?status=overdue' })
  if (dueSoon.length) attention.push({ key: 'soon', tone: 'info', text: t('{count} bills due in the next 7 days', { count: dueSoon.length }), amount: sumDue(dueSoon), to: '/purchases/bills?status=open' })
  const drafts = scoped(db.journals, companyId).filter((j) => j.status === 'draft' && (can('journals.post') || j.createdBy === user?.id))
  if (drafts.length) attention.push({ key: 'dj', tone: 'info', text: can('journals.post') ? t('{count} draft journals to review and post', { count: drafts.length }) : t('{count} of your draft journals are waiting for an accountant', { count: drafts.length }), to: '/journals?status=draft' })
  if (can('periods.close')) {
    const stale = db.periods.filter((p) => p.companyId === companyId && p.status === 'open' && p.endDate < today && p.endDate >= addDays(today, -62))
    if (stale.length) attention.push({ key: 'close', tone: 'info', text: t('{count} past periods are still open. Close the month when it is reviewed.', { count: stale.length }), to: '/periods' })
  }
  if (can('opening.edit') && !hasOpeningJournal(db, companyId) && !db.journals.some((j) => j.companyId === companyId && j.status === 'posted')) {
    attention.push({ key: 'open', tone: 'info', text: t('Opening balances are not entered yet'), to: '/accounts/opening-balances' })
  }

  const totals = accountTotals(db, companyId, { to: today })
  const banks = scoped(db.bankAccounts, companyId).filter((b) => b.isActive)
  const cash = banks.map((b) => {
    const account = db.accounts.find((a) => a.id === b.accountId)!
    return { bank: b, balance: normalBalance(account, totals.get(account.id)) }
  })
  const cashTotal = cash.reduce((acc, c) => acc.plus(c.balance), new Decimal(0))
  const pl = period && can('reports.view') ? profitLoss(db, companyId, period.startDate, today) : undefined

  return (
    <>
      <PageHeader
        title={t('Dashboard')}
        subtitle={
          period ? (
            <span className="flex items-center gap-2">
              {t('Current period: {period}', { period: periodLabel(period.startDate, lang) })} <StatusBadge status={period.status} />
            </span>
          ) : undefined
        }
        actions={
          <>
            {can('documents.create') && (
              <LinkButton to="/sales/invoices/new" variant="primary">
                {t('New invoice')}
              </LinkButton>
            )}
            {can('payments.create') && <LinkButton to="/sales/payments/new">{t('Receive payment')}</LinkButton>}
            {can('documents.create') && <LinkButton to="/purchases/bills/new">{t('Record bill')}</LinkButton>}
            {can('cash.create') && <LinkButton to="/cash/new?type=out">{t('Money spent')}</LinkButton>}
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Panel title={t('Needs attention')} bodyClass="p-0">
          {attention.length === 0 ? (
            <p className="px-4 py-6 text-sm text-muted">{t('Nothing needs attention right now. New overdue invoices, bills to approve and open periods will show up here.')}</p>
          ) : (
            <ul className="divide-y divide-line">
              {attention.map((a) => (
                <li key={a.key}>
                  <Link to={a.to} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-canvas">
                    <span className="flex items-center gap-2.5">
                      <span aria-hidden className={cx('h-2 w-2 shrink-0 rounded-full', a.tone === 'danger' ? 'bg-danger' : a.tone === 'warn' ? 'bg-warn' : 'bg-info')} />
                      <span className="text-sm">{a.text}</span>
                    </span>
                    {a.amount && <MoneyText value={a.amount} className="text-sm text-muted" />}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title={t('Cash position today')} actions={<Link to="/cash" className="text-[13px] text-brand hover:underline">{t('Cash and bank')}</Link>} bodyClass="p-0">
          <ul className="divide-y divide-line">
            {cash.map((c) => (
              <li key={c.bank.id} className="flex items-center justify-between px-4 py-2.5 text-sm">
                <span>{c.bank.name}</span>
                <MoneyText value={c.balance} className={c.balance.isNegative() ? 'text-danger' : ''} />
              </li>
            ))}
            <li className="flex items-center justify-between bg-canvas/60 px-4 py-2.5 text-sm font-semibold">
              <span>{t('Total cash')}</span>
              <MoneyText value={cashTotal} />
            </li>
          </ul>
        </Panel>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <Panel title={t('Receivables')} actions={<Link to="/sales/invoices?status=open" className="text-[13px] text-brand hover:underline">{t('Open invoices')}</Link>}>
          <Figure label={t('Customers owe you')} value={money(sumDue(openInvoices))} />
          <p className="mt-1 text-[13px] text-muted">
            {t('{open} open invoices, {overdue} overdue', { open: openInvoices.length, overdue: overdueInvoices.length })}
            {overdueInvoices.length > 0 && <> · <span className="text-danger">{money(sumDue(overdueInvoices))} {t('overdue')}</span></>}
          </p>
        </Panel>
        <Panel title={t('Payables')} actions={<Link to="/purchases/bills?status=open" className="text-[13px] text-brand hover:underline">{t('Open bills')}</Link>}>
          <Figure label={t('You owe vendors')} value={money(sumDue(openBills))} />
          <p className="mt-1 text-[13px] text-muted">
            {t('{open} open bills, {overdue} overdue', { open: openBills.length, overdue: overdueBills.length })}
            {overdueBills.length > 0 && <> · <span className="text-danger">{money(sumDue(overdueBills))} {t('overdue')}</span></>}
          </p>
        </Panel>
      </div>

      {pl && period && (
        <Panel
          className="mt-4"
          title={t('{period} so far', { period: periodLabel(period.startDate, lang) })}
          actions={<Link to={`/reports/profit-loss?from=${period.startDate}&to=${today}`} className="text-[13px] text-brand hover:underline">{t('Profit and loss')}</Link>}
        >
          <div className="grid gap-4 sm:grid-cols-3">
            <Figure label={t('Revenue')} value={money(pl.revenueTotal)} />
            <Figure label={t('Expenses')} value={money(pl.expenseTotal)} />
            <Figure label={pl.netProfit.isNegative() ? t('Net loss') : t('Net profit')} value={money(pl.netProfit)} tone={pl.netProfit.isNegative() ? 'text-danger' : 'text-ok'} />
          </div>
          {D(pl.revenueTotal).isZero() && D(pl.expenseTotal).isZero() && <p className="mt-3 text-[13px] text-muted">{t('No revenue or expenses posted this month yet. Issue an invoice or record a bill to see them here.')}</p>}
        </Panel>
      )}
    </>
  )
}

function Figure({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div>
      <p className="text-[13px] text-muted">{label}</p>
      <p className={cx('text-xl font-semibold num', tone)}>{value}</p>
    </div>
  )
}
