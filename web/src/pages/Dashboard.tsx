import Decimal from 'decimal.js'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { scoped, useApp } from '../app/useApp'
import { workQueue } from '../app/workQueue'
import { cashBalance, cashMovements, percentChange, receivableAging, salesOutstandingDays } from '../domain/dashboard'
import { addDays, monthName, parseISO, periodLabel, toISO } from '../domain/dates'
import { balanceDue, isOverdue } from '../domain/documents'
import { accountTotals, normalBalance, profitLoss } from '../domain/reports'
import { useLang, useT } from '../i18n'
import { Button, cx, PageHeader, Panel, table } from '../ui/kit'
import { TaskTable } from '../ui/TaskTable'
import { ACTION_LABEL, ENTITY_LABEL } from './audit/Audit'
import { b, downloadExcel, n, type Cell } from './reports/export'

type Range = 'month' | 'quarter' | 'year'

const AGING = [
  { key: 'current', label: 'Not yet due', color: 'bg-[#7aa9b1]' },
  { key: 'd30', label: '1–30 days', color: 'bg-[#e0a43a]' },
  { key: 'd60', label: '31–60 days', color: 'bg-[#c4661f]' },
  { key: 'older', label: 'Over 60 days', color: 'bg-[#962818]' },
] as const

const link = 'text-xs font-semibold text-brand hover:underline'

// Dashboard (FR-110, FR-111): a band of key figures, cash movement and aging,
// then the work queue beside balances and activity.
export function Dashboard() {
  const t = useT()
  const { lang } = useLang()
  const { db, companyId, today, can, user, money, date, timestamp } = useApp()
  const [range, setRange] = useState<Range>('month')

  const sum = (list: Array<{ total: string; amountPaid: string }>) => list.reduce((acc, d) => acc.plus(balanceDue(d)), new Decimal(0))
  const invoices = scoped(db.invoices, companyId)
  const openInvoices = invoices.filter((i) => i.status === 'sent' || i.status === 'partially_paid')
  const overdueInvoices = openInvoices.filter((i) => isOverdue(i, today))
  const openBills = scoped(db.bills, companyId).filter((x) => x.status === 'approved' || x.status === 'partially_paid')
  const dueSoon = openBills.filter((x) => !isOverdue(x, today) && x.dueDate <= addDays(today, 7))
  const receivable = sum(openInvoices)
  const payable = sum(openBills)

  const { y, m } = parseISO(today)
  const lastMonthEnd = addDays(toISO(y, m, 1), -1)
  const cashNow = cashBalance(db, companyId, today)
  const cashChange = percentChange(cashNow, cashBalance(db, companyId, lastMonthEnd))
  const apAccount = db.accounts.find((a) => a.companyId === companyId && a.systemKey === 'ap')
  const apAt = (asOf: string) => (apAccount ? normalBalance(apAccount, accountTotals(db, companyId, { to: asOf }).get(apAccount.id)) : new Decimal(0))
  const payableChange = percentChange(apAt(today), apAt(lastMonthEnd))
  const dso = salesOutstandingDays(invoices, receivable, today)

  const fiscalYear = db.fiscalYears.find((f) => f.companyId === companyId && f.startDate <= today && f.endDate >= today)
  const rangeStart: Record<Range, string> = {
    month: toISO(y, m, 1),
    quarter: toISO(y, m - ((m - 1) % 3), 1),
    year: fiscalYear?.startDate ?? toISO(y, 1, 1),
  }
  const ranges: Array<{ key: Range; text: string }> = [
    { key: 'month', text: t('This month') },
    { key: 'quarter', text: t('This quarter') },
    { key: 'year', text: t('Year to date') },
  ]
  const pl = can('reports.view') ? profitLoss(db, companyId, rangeStart[range], today) : undefined
  const margin = pl && !pl.revenueTotal.isZero() ? pl.netProfit.dividedBy(pl.revenueTotal).times(100).toDecimalPlaces(1).toNumber() : undefined

  const flows = cashMovements(db, companyId, today)
  const peak = Decimal.max(1, ...flows.map((f) => Decimal.max(f.in, f.out)))
  const barHeight = (v: Decimal) => `${v.dividedBy(peak).times(100).toNumber()}%`
  const netThisMonth = flows[flows.length - 1].in.minus(flows[flows.length - 1].out)

  const aging = receivableAging(invoices, today)
  const tasks = workQueue({ db, companyId, today, userId: user?.id, can, t, lang })

  const totals = accountTotals(db, companyId, { to: today })
  const banks = scoped(db.bankAccounts, companyId)
    .filter((x) => x.isActive)
    .map((bank) => {
      const account = db.accounts.find((a) => a.id === bank.accountId)!
      return { bank, balance: normalBalance(account, totals.get(account.id)) }
    })

  const activity = can('audit.view')
    ? scoped(db.auditLogs, companyId)
        .slice()
        .sort((a, c) => c.createdAt.localeCompare(a.createdAt))
        .slice(0, 5)
    : []
  const entityNumber = (type: string, id: string) => {
    if (type === 'invoice') return db.invoices.find((x) => x.id === id)?.number
    if (type === 'journal') return db.journals.find((x) => x.id === id)?.number
    if (type === 'bill') return db.bills.find((x) => x.id === id)?.vendorRef
    return db.contacts.find((x) => x.id === id)?.name
  }

  const exportExcel = () => {
    const rows: Cell[][] = [
      [b(t('Financial summary')), date(today)],
      [],
      [t('Cash and cash equivalents'), n(cashNow)],
      [t('Accounts receivable'), n(receivable)],
      [t('Accounts payable'), n(payable)],
      ...(pl ? [[t('Net profit'), n(pl.netProfit)] as Cell[]] : []),
      [],
      [b(t('Month')), b(t('Money in')), b(t('Money out'))],
      ...flows.map((f): Cell[] => [periodLabel(f.start, lang), n(f.in), n(f.out)]),
      [],
      [b(t('Receivable aging')), b(t('Invoices')), b(t('Amount'))],
      ...aging.map((a, i): Cell[] => [t(AGING[i].label), n(String(a.count)), n(a.amount)]),
    ]
    downloadExcel(`ewpo-dashboard-${today}`, t('Dashboard'), rows)
  }

  return (
    <>
      <PageHeader
        title={t('Financial summary')}
        subtitle={t('As of {date} · accrual basis · IDR', { date: date(today) })}
        actions={
          <>
            {pl && (
              <div role="group" aria-label={t('Range')} className="inline-flex overflow-hidden rounded-sm border border-line-strong bg-surface text-[13px]">
                {ranges.map((r) => (
                  <button key={r.key} type="button" aria-pressed={range === r.key} onClick={() => setRange(r.key)} className={cx('h-7 border-l border-line-strong px-2.5 font-semibold first:border-l-0', range === r.key ? 'bg-brand-soft text-brand shadow-[inset_0_-2px_0_var(--color-brand)]' : 'text-ink-2 hover:bg-head')}>
                    {r.text}
                  </button>
                ))}
              </div>
            )}
            {can('data.export') && (
              <Button size="sm" onClick={exportExcel}>
                {t('Export')}
              </Button>
            )}
          </>
        }
      />

      <div className="grid border border-line-strong bg-surface sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label={t('Cash and cash equivalents')} value={money(cashNow)} to="/cash">
          <Change value={cashChange} />
        </Kpi>
        <Kpi label={t('Accounts receivable')} value={money(receivable)} to="/sales/invoices?status=open">
          <span className={overdueInvoices.length ? 'font-medium text-danger' : 'text-muted'}>{overdueInvoices.length ? `${money(sum(overdueInvoices))} ${t('overdue')}` : t('Nothing overdue')}</span>
          {dso !== undefined && <span className="text-muted">{t('DSO {days} days', { days: dso })}</span>}
        </Kpi>
        <Kpi label={t('Accounts payable')} value={money(payable)} to="/purchases/bills?status=open">
          <Change value={payableChange} lowerIsBetter />
          {dueSoon.length > 0 && <span className="text-muted">{t('{amount} due within 7 days', { amount: money(sum(dueSoon)) })}</span>}
        </Kpi>
        {pl ? (
          <Kpi label={`${pl.netProfit.isNegative() ? t('Net loss') : t('Net profit')} · ${ranges.find((r) => r.key === range)!.text}`} value={money(pl.netProfit)} tone={pl.netProfit.isNegative() ? 'text-danger' : 'text-ok'} to={`/reports/profit-loss?from=${rangeStart[range]}&to=${today}`}>
            <span className="text-muted">{margin === undefined ? t('No revenue yet') : t('Margin {value}%', { value: margin.toLocaleString(lang === 'id' ? 'id-ID' : 'en-GB') })}</span>
          </Kpi>
        ) : (
          <Kpi label={t('Open tasks')} value={String(tasks.length)} to="/queue">
            <span className="text-muted">{t('See the work queue')}</span>
          </Kpi>
        )}
      </div>

      <div className="mt-3 grid gap-3 xl:grid-cols-[3fr_2fr]">
        <Panel
          title={t('Money in and out, 6 months')}
          actions={
            <span className="flex gap-3 text-xs text-muted">
              <span className="flex items-center gap-1">
                <span aria-hidden className="h-2.5 w-2.5 bg-series-in" /> {t('In')}
              </span>
              <span className="flex items-center gap-1">
                <span aria-hidden className="h-2.5 w-2.5 bg-series-out" /> {t('Out')}
              </span>
            </span>
          }
        >
          <div role="img" aria-label={flows.map((f) => `${periodLabel(f.start, lang)}: ${t('In')} ${money(f.in)}, ${t('Out')} ${money(f.out)}`).join('; ')} className="flex h-40 justify-around border-b border-ink-2 bg-[linear-gradient(to_top,var(--color-line)_1px,transparent_1px)] bg-[length:100%_25%]">
            {flows.map((f) => (
              <div key={f.start} title={`${periodLabel(f.start, lang)}\n${t('In')} ${money(f.in)}\n${t('Out')} ${money(f.out)}`} className="flex h-full items-end gap-[2px] px-3 hover:bg-brand-soft/50">
                <div className="w-4 rounded-t-[4px] bg-series-in" style={{ height: barHeight(f.in) }} />
                <div className="w-4 rounded-t-[4px] bg-series-out" style={{ height: barHeight(f.out) }} />
              </div>
            ))}
          </div>
          <div className="mt-1.5 flex justify-around text-[11px] text-muted">
            {flows.map((f) => (
              <span key={f.start}>{monthName(parseISO(f.start).m, lang).slice(0, 3)}</span>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted">
            {t('Net movement this month:')} <strong className={cx('num', netThisMonth.isNegative() ? 'text-danger' : 'text-ok')}>{money(netThisMonth)}</strong>
          </p>
        </Panel>

        <Panel title={t('Receivable aging')} actions={<Link to="/sales/invoices?status=open" className={link}>{t('Open invoices')}</Link>}>
          <div aria-hidden className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-head">
            {!receivable.isZero() && aging.map((a, i) => !a.amount.isZero() && <div key={a.key} className={AGING[i].color} style={{ width: `${a.amount.dividedBy(receivable).times(100).toNumber()}%` }} />)}
          </div>
          <table className={cx(table.table, 'mt-3')}>
            <thead>
              <tr>
                <th className={table.th}>{t('Age')}</th>
                <th className={table.thNum}>{t('Invoices')}</th>
                <th className={table.thNum}>{t('Amount')}</th>
              </tr>
            </thead>
            <tbody>
              {aging.map((a, i) => (
                <tr key={a.key}>
                  <td className={table.td}>
                    <span aria-hidden className={cx('mr-1.5 inline-block h-2.5 w-2.5 align-[-1px]', AGING[i].color)} />
                    {t(AGING[i].label)}
                  </td>
                  <td className={table.tdNum}>{a.count}</td>
                  <td className={table.tdNum}>{money(a.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      </div>

      <div className="mt-3 grid items-start gap-3 xl:grid-cols-[3fr_2fr]">
        <Panel
          className="min-w-0"
          title={
            <>
              {t('Work queue')} <span className="ml-1 rounded-xs bg-brand px-1.5 text-[11px] font-bold text-white">{tasks.length}</span>
            </>
          }
          actions={<Link to="/queue" className={link}>{t('See all')}</Link>}
          bodyClass="p-0"
        >
          {tasks.length === 0 ? <p className="px-3 py-5 text-sm text-muted">{t('Nothing needs attention right now. New overdue invoices, bills to approve and open periods will show up here.')}</p> : <TaskTable tasks={tasks.slice(0, 6)} />}
        </Panel>

        <div className="flex min-w-0 flex-col gap-3">
          <Panel title={t('Account balances')} actions={<Link to="/cash" className={link}>{t('Cash and bank')}</Link>} bodyClass="p-0">
            <ul className="divide-y divide-line">
              {banks.map(({ bank, balance }) => (
                <li key={bank.id} className="flex items-center justify-between gap-3 px-3 py-1.5">
                  <span>
                    {bank.name}
                    {bank.accountNumber && <span className="block font-mono text-xs text-muted">{bank.accountNumber}</span>}
                  </span>
                  <span className={cx('num', balance.isNegative() && 'text-danger')}>{money(balance)}</span>
                </li>
              ))}
              <li className="flex items-center justify-between border-t border-line-strong bg-head px-3 py-1.5 font-bold">
                <span>{t('Total cash')}</span>
                <span className="num">{money(banks.reduce((acc, x) => acc.plus(x.balance), new Decimal(0)))}</span>
              </li>
            </ul>
          </Panel>
          {activity.length > 0 && (
            <Panel title={t('Recent activity')} actions={<Link to="/audit" className={link}>{t('Audit trail')}</Link>}>
              <ol className="flex flex-col gap-2 text-xs">
                {activity.map((log) => (
                  <li key={log.id} className="flex justify-between gap-3">
                    <span className="min-w-0">
                      <strong>{db.users.find((u) => u.id === log.userId)?.fullName}</strong> · {t(ACTION_LABEL[log.action] ?? log.action)} {t(ENTITY_LABEL[log.entityType] ?? log.entityType)}{' '}
                      <span className="font-mono">{entityNumber(log.entityType, log.entityId)}</span>
                    </span>
                    <span className="num text-muted">{timestamp(log.createdAt)}</span>
                  </li>
                ))}
              </ol>
            </Panel>
          )}
        </div>
      </div>
    </>
  )
}

function Kpi({ label, value, tone, to, children }: { label: string; value: string; tone?: string; to: string; children: ReactNode }) {
  return (
    <Link to={to} className="group flex flex-col gap-0.5 border-line px-3.5 pt-2 pb-2.5 not-first:border-t hover:bg-brand-soft/40 sm:not-first:border-t-0 sm:[&:nth-child(n+3)]:border-t xl:[&:nth-child(n+3)]:border-t-0 sm:even:border-l xl:not-first:border-l">
      <span className="text-[11px] font-bold tracking-[0.05em] text-muted uppercase group-hover:text-brand">{label}</span>
      <span className={cx('text-[22px] leading-tight font-semibold whitespace-nowrap', tone)}>{value}</span>
      <span className="flex flex-wrap items-center justify-between gap-x-2 text-xs">{children}</span>
    </Link>
  )
}

// Percentage change against the end of last month.
function Change({ value, lowerIsBetter }: { value?: number; lowerIsBetter?: boolean }) {
  const t = useT()
  const { lang } = useLang()
  if (value === undefined) return <span className="text-muted">{t('No comparison yet')}</span>
  const good = lowerIsBetter ? value <= 0 : value >= 0
  return (
    <span className={cx('font-medium', good ? 'text-ok' : 'text-danger')}>
      {value >= 0 ? '▲' : '▼'} {Math.abs(value).toLocaleString(lang === 'id' ? 'id-ID' : 'en-GB')}% <span className="font-normal text-muted">{t('vs last month end')}</span>
    </span>
  )
}
