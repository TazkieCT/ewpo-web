import Decimal from 'decimal.js'
import type { ReactNode } from 'react'
import { Link, NavLink, useSearchParams } from 'react-router-dom'
import { scoped, useApp } from '../../app/useApp'
import { percentChange } from '../../domain/dashboard'
import { addDays, addMonths, daysInMonth, parseISO, toISO } from '../../domain/dates'
import { balanceSheet, cashFlow, generalLedger, profitLoss, trialBalance, type ReportSection } from '../../domain/reports'
import type { Account } from '../../domain/types'
import { useLang, useT } from '../../i18n'
import { Button, cx, EmptyState, Field, Input, Notice, PageHeader, Panel, Select, table } from '../../ui/kit'
import { AccountSelect, SOURCE_LABEL, sourceLink } from '../../ui/widgets'
import { b, downloadExcel, n, type Cell } from './export'

// ---------- shared pieces ----------

function useRange(kind: 'range' | 'asof') {
  const { db, companyId, today } = useApp()
  const [params, setParams] = useSearchParams()
  const fy = db.fiscalYears.find((f) => f.companyId === companyId && f.startDate <= today && f.endDate >= today)
  const { y, m } = parseISO(today)
  const monthStart = toISO(y, m, 1)
  const from = params.get('from') ?? (kind === 'range' ? (fy?.startDate ?? monthStart) : '')
  const to = params.get('to') ?? today
  const set = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v)
      else next.delete(k)
    }
    setParams(next, { replace: true })
  }
  const presets: Array<{ key: string; label: string; from: string; to: string }> = []
  const last = addMonths(y, m, -1)
  presets.push({ key: 'this_month', label: 'This month', from: monthStart, to: toISO(y, m, daysInMonth(y, m)) })
  presets.push({ key: 'last_month', label: 'Last month', from: toISO(last.y, last.m, 1), to: toISO(last.y, last.m, daysInMonth(last.y, last.m)) })
  if (fy) {
    presets.push({ key: 'this_fy', label: 'This fiscal year', from: fy.startDate, to: fy.endDate })
    const prev = db.fiscalYears.find((f) => f.companyId === companyId && f.endDate < fy.startDate && f.endDate >= toISO(parseISO(fy.startDate).y - 1, parseISO(fy.startDate).m, 1))
    if (prev) presets.push({ key: 'last_fy', label: 'Last fiscal year', from: prev.startDate, to: prev.endDate })
  }
  return { from, to, set, presets, params }
}

function RangeFilter({ from, to, set, presets, asOf }: { from: string; to: string; set: (p: Record<string, string>) => void; presets: Array<{ key: string; label: string; from: string; to: string }>; asOf?: boolean }) {
  const t = useT()
  const current = presets.find((p) => (asOf ? p.to === to : p.from === from && p.to === to))?.key ?? 'custom'
  return (
    <div className="no-print mb-4 flex flex-wrap items-end gap-3">
      <Field label={t('Period')} className="w-48">
        {(id) => (
          <Select
            id={id}
            value={current}
            onChange={(e) => {
              const p = presets.find((x) => x.key === e.target.value)
              if (p) set(asOf ? { to: p.to } : { from: p.from, to: p.to })
            }}
          >
            {presets.map((p) => (
              <option key={p.key} value={p.key}>
                {asOf ? t('End of {label}', { label: t(p.label).toLowerCase() }) : t(p.label)}
              </option>
            ))}
            <option value="custom">{t('Custom')}</option>
          </Select>
        )}
      </Field>
      {!asOf && (
        <Field label={t('From')} className="w-44">
          {(id) => <Input id={id} type="date" value={from} onChange={(e) => set({ from: e.target.value })} />}
        </Field>
      )}
      <Field label={asOf ? t('As of') : t('To')} className="w-44">
        {(id) => <Input id={id} type="date" value={to} onChange={(e) => set({ to: e.target.value })} />}
      </Field>
    </div>
  )
}

const REPORT_TABS = [
  { to: '/reports/balance-sheet', label: 'Balance sheet' },
  { to: '/reports/profit-loss', label: 'Profit and loss' },
  { to: '/reports/cash-flow', label: 'Cash flow' },
  { to: '/reports/trial-balance', label: 'Trial balance' },
  { to: '/reports/general-ledger', label: 'General ledger' },
]

// Switches between the statements without going back to the report list.
function ReportTabs() {
  const t = useT()
  return (
    <nav aria-label={t('Reports')} className="no-print mb-3 flex flex-wrap gap-1">
      {REPORT_TABS.map((r) => (
        <NavLink key={r.to} to={r.to} className={({ isActive }) => cx('inline-flex h-7 items-center rounded-xs border px-2.5 text-xs font-semibold', isActive ? 'border-brand bg-brand-soft text-brand shadow-[inset_0_-2px_0_var(--color-brand)]' : 'border-line-strong bg-surface hover:bg-canvas')}>
          {t(r.label)}
        </NavLink>
      ))}
    </nav>
  )
}

function ReportFrame({ title, period, filters, onExcel, children, check }: { title: string; period: string; filters: ReactNode; onExcel?: () => void; children: ReactNode; check?: ReactNode }) {
  const t = useT()
  const { company, can } = useApp()
  return (
    <>
      <ReportTabs />
      <div className="no-print">
        <PageHeader
          back={{ to: '/reports', label: t('Reports') }}
          title={title}
          subtitle={period}
          actions={
            can('data.export') && (
              <>
                <Button onClick={() => window.print()}>{t('PDF / print')}</Button>
                {onExcel && <Button onClick={onExcel}>{t('Excel')}</Button>}
              </>
            )
          }
        />
        {filters}
      </div>
      <div className="mb-4 hidden print:block">
        <p className="text-base font-semibold">{company?.name}</p>
        <p className="text-lg font-semibold">{title}</p>
        <p className="text-sm text-muted">{period} · IDR</p>
      </div>
      {check}
      <Panel bodyClass="p-0">{children}</Panel>
    </>
  )
}

function SummaryCards({ items }: { items: Array<{ label: string; value: Decimal; note?: string }> }) {
  const { money } = useApp()
  return (
    <div className="no-print mb-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {items.map((x) => (
        <div key={x.label} className="border border-line-strong bg-surface px-3.5 py-2.5">
          <p className="text-[11px] font-bold tracking-[0.05em] text-muted uppercase">{x.label}</p>
          <p className={cx('num text-lg font-semibold', x.value.isNegative() && 'text-danger')}>{money(x.value)}</p>
          {x.note && <p className="text-xs text-muted">{x.note}</p>}
        </div>
      ))}
    </div>
  )
}

function glLink(accountId: string, from: string, to: string) {
  return `/reports/general-ledger?account=${accountId}&from=${from}&to=${to}`
}

function Amount({ value, strong }: { value: Decimal; strong?: boolean }) {
  const { money } = useApp()
  return <span className={cx('num', strong && 'font-semibold', value.isNegative() && 'text-danger')}>{money(value)}</span>
}

function SectionRows({ section, from, to, title, noTotal }: { section: ReportSection; from: string; to: string; title: string; noTotal?: boolean }) {
  const t = useT()
  if (section.rows.length === 0) return null
  return (
    <>
      <tr>
        <td colSpan={2} className="px-4 pt-4 pb-1 text-xs font-semibold text-muted">
          {title}
        </td>
      </tr>
      {section.rows.map((r) => (
        <tr key={r.account.id} className={table.row}>
          <td className="py-1.5 pr-3 pl-7">
            <Link to={glLink(r.account.id, from, to)} className="hover:text-brand hover:underline">
              <span className="text-muted">{r.account.code}</span> {r.account.name}
            </Link>
          </td>
          <td className="px-4 py-1.5 text-right">
            <Amount value={r.amount} />
          </td>
        </tr>
      ))}
      {!noTotal && <tr>
        <td className="border-t border-line py-1.5 pr-3 pl-7 font-medium">{t('Total {section}', { section: title.toLowerCase() })}</td>
        <td className="border-t border-line px-4 py-1.5 text-right">
          <Amount value={section.total} strong />
        </td>
      </tr>}
    </>
  )
}

function TotalRow({ label, value, strong = true, double }: { label: string; value: Decimal; strong?: boolean; double?: boolean }) {
  return (
    <tr className={cx('bg-canvas/60', double && 'border-b-4 border-double border-line-strong')}>
      <td className={cx('px-4 py-2', strong && 'font-semibold')}>{label}</td>
      <td className="px-4 py-2 text-right">
        <Amount value={value} strong={strong} />
      </td>
    </tr>
  )
}

function sectionCells(title: string, s: ReportSection, t: (k: string, p?: Record<string, string>) => string): Cell[][] {
  if (!s.rows.length) return []
  return [[b(title)], ...s.rows.map((r) => [`${r.account.code} ${r.account.name}`, n(r.amount)] as Cell[]), [b(t('Total {section}', { section: title.toLowerCase() })), n(s.total, true)]]
}

// ---------- Profit and loss (FR-100) ----------

export function ProfitLossReport() {
  const t = useT()
  const { lang } = useLang()
  const { db, companyId, date, company } = useApp()
  const r = useRange('range')
  const pl = profitLoss(db, companyId, r.from, r.to)
  const [revenue, cogs, expense, otherIncome, otherExpense] = pl.sections
  const period = t('{from} to {to}', { from: date(r.from), to: date(r.to) })
  const empty = pl.sections.every((s) => s.rows.length === 0)
  const margin = (v: Decimal, base: Decimal) => (base.isZero() ? '' : t('{pct}% of revenue', { pct: v.div(base).times(100).toNumber().toLocaleString(lang === 'id' ? 'id-ID' : 'en-GB', { maximumFractionDigits: 1 }) }))
  return (
    <ReportFrame
      title={t('Profit and loss')}
      period={period}
      filters={<RangeFilter {...r} />}
      check={
        !empty && (
          <SummaryCards
            items={[
              { label: t('Revenue'), value: revenue.total },
              { label: t('Gross profit'), value: pl.grossProfit, note: margin(pl.grossProfit, revenue.total) },
              { label: t('Operating profit'), value: pl.operatingProfit, note: margin(pl.operatingProfit, revenue.total) },
              { label: pl.netProfit.isNegative() ? t('Net loss') : t('Net profit'), value: pl.netProfit, note: margin(pl.netProfit, revenue.total) },
            ]}
          />
        )
      }
      onExcel={() =>
        downloadExcel(`profit-loss-${r.from}-${r.to}`, t('Profit and loss'), [
          [b(company?.name ?? '')],
          [b(t('Profit and loss')), period],
          [],
          ...sectionCells(t('Revenue'), revenue, t),
          ...sectionCells(t('Cost of sales'), cogs, t),
          [b(t('Gross profit')), n(pl.grossProfit, true)],
          ...sectionCells(t('Operating expenses'), expense, t),
          [b(t('Operating profit')), n(pl.operatingProfit, true)],
          ...sectionCells(t('Other income'), otherIncome, t),
          ...sectionCells(t('Other expenses'), otherExpense, t),
          [b(t('Net profit')), n(pl.netProfit, true)],
        ])
      }
    >
      {empty ? (
        <EmptyState title={t('No revenue or expenses posted in this period.')} body={t('Choose another period, or issue invoices and approve bills to see figures here.')} />
      ) : (
        <table className="w-full text-sm">
          <tbody>
            <SectionRows section={revenue} from={r.from} to={r.to} title={t('Revenue')} />
            <SectionRows section={cogs} from={r.from} to={r.to} title={t('Cost of sales')} />
            <TotalRow label={t('Gross profit')} value={pl.grossProfit} />
            <SectionRows section={expense} from={r.from} to={r.to} title={t('Operating expenses')} />
            <TotalRow label={t('Operating profit')} value={pl.operatingProfit} />
            <SectionRows section={otherIncome} from={r.from} to={r.to} title={t('Other income')} />
            <SectionRows section={otherExpense} from={r.from} to={r.to} title={t('Other expenses')} />
            <TotalRow label={pl.netProfit.isNegative() ? t('Net loss') : t('Net profit')} value={pl.netProfit} double />
          </tbody>
        </table>
      )}
    </ReportFrame>
  )
}

// ---------- Balance sheet (FR-101) ----------

export function BalanceSheetReport() {
  const t = useT()
  const { db, companyId, date, company, money } = useApp()
  const { lang } = useLang()
  const r = useRange('asof')
  const compare = r.params.get('compare') ?? 'month'
  const bs = balanceSheet(db, companyId, r.to)
  const fy = db.fiscalYears.find((f) => f.companyId === companyId && f.startDate <= r.to && f.endDate >= r.to)
  const glFrom = fy?.startDate ?? r.to
  const { y, m } = parseISO(r.to)
  // Comparison date (FR-105): end of last month or of the previous fiscal year.
  const compareTo = compare === 'month' ? addDays(toISO(y, m, 1), -1) : compare === 'year' ? addDays(fy?.startDate ?? toISO(y, 1, 1), -1) : undefined
  const prior = compareTo ? balanceSheet(db, companyId, compareTo) : undefined
  const period = t('As of {date}', { date: date(r.to) })
  const [current, fixed] = bs.assets
  const [curLiab, ltLiab] = bs.liabilities

  type Row = { key: string; kind: 'head' | 'account' | 'total' | 'grand'; label: string; code?: string; to?: string; a?: Decimal; b?: Decimal }
  const rows: Row[] = []
  // Accounts with a balance on either date, so nothing disappears from view.
  const addSection = (title: string, now: ReportSection, before: ReportSection | undefined, total = true) => {
    const byId = new Map<string, { account: Account; a: Decimal; b: Decimal }>()
    for (const x of now.rows) byId.set(x.account.id, { account: x.account, a: x.amount, b: new Decimal(0) })
    for (const x of before?.rows ?? []) byId.set(x.account.id, { account: x.account, a: byId.get(x.account.id)?.a ?? new Decimal(0), b: x.amount })
    if (!byId.size) return
    rows.push({ key: `h-${title}`, kind: 'head', label: title })
    for (const x of [...byId.values()].sort((p, q) => p.account.code.localeCompare(q.account.code))) {
      rows.push({ key: x.account.id, kind: 'account', code: x.account.code, label: x.account.name, to: glLink(x.account.id, glFrom, r.to), a: x.a, b: x.b })
    }
    if (total) rows.push({ key: `t-${title}`, kind: 'total', label: t('Total {section}', { section: title.toLowerCase() }), a: now.total, b: before?.total })
  }
  addSection(t('Current assets'), current, prior?.assets[0])
  addSection(t('Fixed assets'), fixed, prior?.assets[1])
  rows.push({ key: 'assets', kind: 'grand', label: t('Total assets'), a: bs.totalAssets, b: prior?.totalAssets })
  addSection(t('Current liabilities'), curLiab, prior?.liabilities[0])
  addSection(t('Long-term liabilities'), ltLiab, prior?.liabilities[1])
  rows.push({ key: 'liabilities', kind: 'total', label: t('Total liabilities'), a: bs.totalLiabilities, b: prior?.totalLiabilities })
  addSection(t('Equity'), bs.equity, prior?.equity, false)
  rows.push({ key: 'earnings', kind: 'account', label: t('Current year earnings'), to: fy ? `/reports/profit-loss?from=${fy.startDate}&to=${r.to}` : undefined, a: bs.currentEarnings, b: prior?.currentEarnings })
  rows.push({ key: 'equity', kind: 'total', label: t('Total equity'), a: bs.totalEquity, b: prior?.totalEquity })
  rows.push({ key: 'all', kind: 'grand', label: t('Total liabilities and equity'), a: bs.totalLiabilities.plus(bs.totalEquity), b: prior?.totalLiabilities.plus(prior.totalEquity) })

  const change = (row: Row) => (row.a && row.b ? row.a.minus(row.b) : undefined)
  const percent = (row: Row) => (row.a && row.b ? percentChange(row.a, row.b) : undefined)
  const cellClass = 'px-4 py-1.5 text-right'

  return (
    <ReportFrame
      title={t('Balance sheet')}
      period={compareTo ? t('As of {date}, compared with {other}', { date: date(r.to), other: date(compareTo) }) : period}
      filters={
        <>
          <RangeFilter {...r} asOf />
          <div className="no-print -mt-1 mb-4 w-64">
            <Field label={t('Compare with')}>
              {(id) => (
                <Select id={id} value={compare} onChange={(e) => r.set({ compare: e.target.value })}>
                  <option value="month">{t('End of last month')}</option>
                  <option value="year">{t('End of last fiscal year')}</option>
                  <option value="none">{t('No comparison')}</option>
                </Select>
              )}
            </Field>
          </div>
        </>
      }
      check={!bs.balanced && <Notice tone="danger" className="mb-4">{t('Assets do not equal liabilities plus equity. Contact support: this should never happen.')}</Notice>}
      onExcel={() =>
        downloadExcel(`balance-sheet-${r.to}`, t('Balance sheet'), [
          [b(company?.name ?? '')],
          [b(t('Balance sheet')), period],
          [],
          [b(t('Account')), b(date(r.to)), ...(compareTo ? [b(date(compareTo)), b(t('Change'))] : [])],
          ...rows.map((row): Cell[] =>
            row.kind === 'head'
              ? [b(row.label)]
              : [
                  row.code ? `${row.code} ${row.label}` : row.label,
                  n(row.a!, row.kind !== 'account'),
                  ...(compareTo ? [n(row.b ?? new Decimal(0)), n(change(row) ?? new Decimal(0))] : []),
                ],
          ),
        ])
      }
    >
      <div className={table.wrap}>
        <table className="w-full text-sm">
          <thead>
            <tr>
              <th className={table.th}>{t('Account')}</th>
              <th className={table.thNum}>{date(r.to)}</th>
              {compareTo && (
                <>
                  <th className={table.thNum}>{date(compareTo)}</th>
                  <th className={table.thNum}>{t('Change')}</th>
                  <th className={table.thNum}>%</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) =>
              row.kind === 'head' ? (
                <tr key={row.key}>
                  <td colSpan={compareTo ? 5 : 2} className="px-4 pt-4 pb-1 text-xs font-semibold text-muted">
                    {row.label}
                  </td>
                </tr>
              ) : (
                <tr key={row.key} className={cx(row.kind === 'account' ? table.row : 'bg-canvas/60 font-semibold', row.kind === 'grand' && 'border-b-4 border-double border-line-strong')}>
                  <td className={cx('py-1.5 pr-3', row.kind === 'account' ? 'pl-7' : 'pl-4')}>
                    {row.to ? (
                      <Link to={row.to} className="hover:text-brand hover:underline">
                        {row.code && <span className="mr-1.5 font-mono text-xs text-muted">{row.code}</span>}
                        {row.label}
                      </Link>
                    ) : (
                      row.label
                    )}
                  </td>
                  <td className={cellClass}>
                    <Amount value={row.a!} />
                  </td>
                  {compareTo && (
                    <>
                      <td className={cellClass}>{row.b && <Amount value={row.b} />}</td>
                      <td className={cellClass}>{change(row) && <span className="num">{money(change(row)!)}</span>}</td>
                      <td className={cx(cellClass, 'num text-muted')}>{percent(row) === undefined ? '—' : `${percent(row)!.toLocaleString(lang === 'id' ? 'id-ID' : 'en-GB')}%`}</td>
                    </>
                  )}
                </tr>
              ),
            )}
          </tbody>
        </table>
      </div>
    </ReportFrame>
  )
}

// ---------- Cash flow (FR-102) ----------

export function CashFlowReport() {
  const t = useT()
  const { db, companyId, date, company, money } = useApp()
  const r = useRange('range')
  const cf = cashFlow(db, companyId, r.from, r.to)
  const period = t('{from} to {to}', { from: date(r.from), to: date(r.to) })
  const lineRows = (lines: Array<{ account: Account; amount: Decimal }>) =>
    lines.map((l) => (
      <tr key={l.account.id} className={table.row}>
        <td className="py-1.5 pr-3 pl-7">
          <Link to={glLink(l.account.id, r.from, r.to)} className="hover:text-brand hover:underline">
            {cashFlowLabel(t, l.account, l.amount)}
          </Link>
        </td>
        <td className="px-4 py-1.5 text-right">
          <Amount value={l.amount} />
        </td>
      </tr>
    ))
  const head = (label: string) => (
    <tr>
      <td colSpan={2} className="px-4 pt-4 pb-1 text-xs font-semibold text-muted">
        {label}
      </td>
    </tr>
  )
  const cells = (lines: Array<{ account: Account; amount: Decimal }>): Cell[][] => lines.map((l) => [cashFlowLabel(t, l.account, l.amount), n(l.amount)])
  return (
    <ReportFrame
      title={t('Cash flow statement')}
      period={period}
      filters={<RangeFilter {...r} />}
      check={
        <>
          {!cf.reconciled && <Notice tone="danger" className="mb-4">{t('The cash flow does not reconcile to the cash balances. Contact support: this should never happen.')}</Notice>}
          <SummaryCards
            items={[
              { label: t('Net cash from operating activities'), value: cf.operatingTotal },
              { label: t('Net cash from investing activities'), value: cf.investingTotal },
              { label: t('Net cash from financing activities'), value: cf.financingTotal },
              { label: t('Net change in cash'), value: cf.netChange, note: `${t('Cash at the start')}: ${money(cf.openingCash)}` },
            ]}
          />
        </>
      }
      onExcel={() =>
        downloadExcel(`cash-flow-${r.from}-${r.to}`, t('Cash flow statement'), [
          [b(company?.name ?? '')],
          [b(t('Cash flow statement')), period],
          [],
          [b(t('Operating activities'))],
          [t('Net profit'), n(cf.netProfit)],
          ...(cf.nonCash.isZero() ? [] : [[t('Depreciation and other non-cash items'), n(cf.nonCash)]]),
          ...cells(cf.operating),
          [b(t('Net cash from operating activities')), n(cf.operatingTotal, true)],
          [b(t('Investing activities'))],
          ...cells(cf.investing),
          [b(t('Net cash from investing activities')), n(cf.investingTotal, true)],
          [b(t('Financing activities'))],
          ...cells(cf.financing),
          [b(t('Net cash from financing activities')), n(cf.financingTotal, true)],
          [b(t('Net change in cash')), n(cf.netChange, true)],
          [t('Cash at the start'), n(cf.openingCash)],
          [b(t('Cash at the end')), n(cf.closingCash, true)],
        ])
      }
    >
      <table className="w-full text-sm">
        <tbody>
          {head(t('Operating activities'))}
          <tr className={table.row}>
            <td className="py-1.5 pr-3 pl-7">
              <Link to={`/reports/profit-loss?from=${r.from}&to=${r.to}`} className="hover:text-brand hover:underline">
                {t('Net profit')}
              </Link>
            </td>
            <td className="px-4 py-1.5 text-right">
              <Amount value={cf.netProfit} />
            </td>
          </tr>
          {!cf.nonCash.isZero() && (
            <tr className={table.row}>
              <td className="py-1.5 pr-3 pl-7">{t('Depreciation and other non-cash items')}</td>
              <td className="px-4 py-1.5 text-right">
                <Amount value={cf.nonCash} />
              </td>
            </tr>
          )}
          {lineRows(cf.operating)}
          <TotalRow label={t('Net cash from operating activities')} value={cf.operatingTotal} />
          {head(t('Investing activities'))}
          {lineRows(cf.investing)}
          {cf.investing.length === 0 && <EmptyLine text={t('No investing activity')} />}
          <TotalRow label={t('Net cash from investing activities')} value={cf.investingTotal} />
          {head(t('Financing activities'))}
          {lineRows(cf.financing)}
          {cf.financing.length === 0 && <EmptyLine text={t('No financing activity')} />}
          <TotalRow label={t('Net cash from financing activities')} value={cf.financingTotal} />
          <TotalRow label={t('Net change in cash')} value={cf.netChange} />
          <tr>
            <td className="px-4 py-1.5">{t('Cash at the start')}</td>
            <td className="px-4 py-1.5 text-right">
              <Amount value={cf.openingCash} />
            </td>
          </tr>
          <TotalRow label={t('Cash at the end')} value={cf.closingCash} double />
        </tbody>
      </table>
    </ReportFrame>
  )
}

function EmptyLine({ text }: { text: string }) {
  return (
    <tr>
      <td colSpan={2} className="py-1.5 pl-7 text-muted">
        {text}
      </td>
    </tr>
  )
}

function cashFlowLabel(t: (k: string, p?: Record<string, string>) => string, a: Account, amount: Decimal): string {
  const isAsset = a.type === 'asset'
  const up = isAsset ? amount.isNegative() : amount.isPositive()
  return t(up ? 'Increase in {account}' : 'Decrease in {account}', { account: a.name })
}

// ---------- Trial balance (FR-035, FR-103) ----------

export function TrialBalanceReport() {
  const t = useT()
  const { db, companyId, date, company } = useApp()
  const r = useRange('range')
  const tb = trialBalance(db, companyId, r.from, r.to)
  const period = t('{from} to {to}', { from: date(r.from), to: date(r.to) })
  const side = (v: Decimal, want: 'd' | 'c') => (want === 'd' ? (v.isPositive() ? v : null) : v.isNegative() ? v.abs() : null)
  return (
    <ReportFrame
      title={t('Trial balance')}
      period={period}
      filters={<RangeFilter {...r} />}
      check={
        tb.rows.length > 0 && (
          <>
            <SummaryCards
              items={[
                { label: t('Debit'), value: tb.totalDebit },
                { label: t('Credit'), value: tb.totalCredit },
                { label: t('Closing debit'), value: tb.closingDebit },
                { label: t('Closing credit'), value: tb.closingCredit },
              ]}
            />
            <Notice tone={tb.balanced ? 'ok' : 'danger'} className="mb-4">
              {tb.balanced ? t('Balanced: total debits equal total credits.') : t('Not balanced. Contact support: this should never happen.')}
            </Notice>
          </>
        )
      }
      onExcel={() =>
        downloadExcel(`trial-balance-${r.from}-${r.to}`, t('Trial balance'), [
          [b(company?.name ?? '')],
          [b(t('Trial balance')), period],
          [],
          [b(t('Code')), b(t('Account')), b(t('Opening')), b(t('Debit')), b(t('Credit')), b(t('Closing debit')), b(t('Closing credit'))],
          ...tb.rows.map((row) => [row.account.code, row.account.name, n(row.opening), n(row.debit), n(row.credit), n(side(row.closing, 'd') ?? '0'), n(side(row.closing, 'c') ?? '0')] as Cell[]),
          [b(t('Total')), '', '', n(tb.totalDebit, true), n(tb.totalCredit, true), n(tb.closingDebit, true), n(tb.closingCredit, true)],
        ])
      }
    >
      {tb.rows.length === 0 ? (
        <EmptyState title={t('No posted entries yet.')} body={t('Post opening balances or a first transaction to see the trial balance.')} />
      ) : (
        <div className={table.wrap}>
          <table className={table.table}>
            <thead>
              <tr>
                <th className={table.th}>{t('Account')}</th>
                <th className={table.thNum}>{t('Opening')}</th>
                <th className={table.thNum}>{t('Debit')}</th>
                <th className={table.thNum}>{t('Credit')}</th>
                <th className={table.thNum}>{t('Closing debit')}</th>
                <th className={table.thNum}>{t('Closing credit')}</th>
              </tr>
            </thead>
            <tbody>
              {tb.rows.map((row) => {
                const cd = side(row.closing, 'd')
                const cc = side(row.closing, 'c')
                return (
                  <tr key={row.account.id} className={table.row}>
                    <td className={table.td}>
                      <Link to={glLink(row.account.id, r.from, r.to)} className="hover:text-brand hover:underline">
                        <span className="text-muted">{row.account.code}</span> {row.account.name}
                      </Link>
                    </td>
                    <td className={table.tdNum}>
                      <Amount value={row.opening} />
                    </td>
                    <td className={table.tdNum}>{row.debit.isZero() ? '' : <Amount value={row.debit} />}</td>
                    <td className={table.tdNum}>{row.credit.isZero() ? '' : <Amount value={row.credit} />}</td>
                    <td className={table.tdNum}>{cd ? <Amount value={cd} /> : ''}</td>
                    <td className={table.tdNum}>{cc ? <Amount value={cc} /> : ''}</td>
                  </tr>
                )
              })}
            </tbody>
            <tfoot>
              <tr className="bg-canvas/60 font-semibold">
                <td className="px-3 py-2">{t('Total')}</td>
                <td />
                <td className="px-3 py-2 text-right">
                  <Amount value={tb.totalDebit} strong />
                </td>
                <td className="px-3 py-2 text-right">
                  <Amount value={tb.totalCredit} strong />
                </td>
                <td className="px-3 py-2 text-right">
                  <Amount value={tb.closingDebit} strong />
                </td>
                <td className="px-3 py-2 text-right">
                  <Amount value={tb.closingCredit} strong />
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      <p className="no-print border-t border-line px-3 py-2 text-xs text-muted">{t('Opening is shown debit-positive; a negative opening is a credit balance.')}</p>
    </ReportFrame>
  )
}

// ---------- General ledger (FR-034, FR-103) ----------

export function GeneralLedgerReport() {
  const t = useT()
  const { db, companyId, date, company } = useApp()
  const r = useRange('range')
  const accountId = r.params.get('account') ?? scoped(db.accounts, companyId).sort((a, c) => a.code.localeCompare(c.code))[0]?.id ?? ''
  const gl = accountId ? generalLedger(db, companyId, accountId, r.from, r.to) : undefined
  const period = t('{from} to {to}', { from: date(r.from), to: date(r.to) })
  const contact = (id?: string) => (id ? db.contacts.find((c) => c.id === id)?.name : undefined)
  return (
    <ReportFrame
      title={gl ? `${t('General ledger')}: ${gl.account.code} ${gl.account.name}` : t('General ledger')}
      period={period}
      check={
        gl && (
          <SummaryCards
            items={[
              { label: t('Opening balance'), value: gl.opening },
              { label: t('Debit'), value: gl.totalDebit },
              { label: t('Credit'), value: gl.totalCredit },
              { label: t('Closing balance'), value: gl.closing, note: t('Entries: {n}', { n: String(gl.entries.length) }) },
            ]}
          />
        )
      }
      filters={
        <div className="mb-3 flex flex-wrap items-end gap-3">
          <Field label={t('Account')} className="w-80">
            {(id) => <AccountSelect id={id} value={accountId} onChange={(v) => r.set({ account: v })} includeInactiveId={accountId} />}
          </Field>
          <RangeFilter {...r} />
        </div>
      }
      onExcel={
        gl &&
        (() =>
          downloadExcel(`ledger-${gl.account.code}-${r.from}-${r.to}`, gl.account.code, [
            [b(company?.name ?? '')],
            [b(`${t('General ledger')}: ${gl.account.code} ${gl.account.name}`), period],
            [],
            [b(t('Date')), b(t('Journal')), b(t('Memo')), b(t('Debit')), b(t('Credit')), b(t('Balance'))],
            ['', '', t('Opening balance'), '', '', n(gl.opening)],
            ...gl.entries.map((e) => [e.journal.entryDate, e.journal.number ?? '', e.journal.memo, n(e.debit), n(e.credit), n(e.running)] as Cell[]),
            [b(t('Total')), '', '', n(gl.totalDebit, true), n(gl.totalCredit, true), n(gl.closing, true)],
          ]))
      }
    >
      {!gl ? (
        <EmptyState title={t('Choose an account.')} />
      ) : (
        <div className={table.wrap}>
          <table className={table.table}>
            <thead>
              <tr>
                <th className={table.th}>{t('Date')}</th>
                <th className={table.th}>{t('Journal')}</th>
                <th className={table.th}>{t('Memo')}</th>
                <th className={table.th}>{t('Source')}</th>
                <th className={table.thNum}>{t('Debit')}</th>
                <th className={table.thNum}>{t('Credit')}</th>
                <th className={table.thNum}>{t('Balance')}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className={cx(table.td, 'text-muted')} colSpan={6}>
                  {t('Opening balance')}
                </td>
                <td className={table.tdNum}>
                  <Amount value={gl.opening} />
                </td>
              </tr>
              {gl.entries.map((e) => {
                const src = sourceLink(db, e.journal)
                return (
                  <tr key={e.line.id} className={table.row}>
                    <td className={cx(table.td, 'num')}>{date(e.journal.entryDate)}</td>
                    <td className={table.td}>
                      <Link to={`/journals/${e.journal.id}`} className="text-brand hover:underline">
                        {e.journal.number}
                      </Link>
                    </td>
                    <td className={table.td}>
                      {e.journal.memo}
                      {(e.line.description || e.line.contactId) && <p className="text-xs text-muted">{[e.line.description, contact(e.line.contactId)].filter(Boolean).join(' · ')}</p>}
                    </td>
                    <td className={cx(table.td, 'text-muted')}>
                      {src ? (
                        <Link to={src.to} className="hover:text-brand hover:underline">
                          {t(SOURCE_LABEL[e.journal.sourceType])} {src.label}
                        </Link>
                      ) : (
                        t(SOURCE_LABEL[e.journal.sourceType])
                      )}
                    </td>
                    <td className={table.tdNum}>{e.debit.isZero() ? '' : <Amount value={e.debit} />}</td>
                    <td className={table.tdNum}>{e.credit.isZero() ? '' : <Amount value={e.credit} />}</td>
                    <td className={table.tdNum}>
                      <Amount value={e.running} />
                    </td>
                  </tr>
                )
              })}
              {gl.entries.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-4 text-muted">
                    {t('No entries in this period.')}
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr className="bg-canvas/60 font-semibold">
                <td className="px-3 py-2" colSpan={4}>
                  {t('Closing balance')}
                </td>
                <td className="px-3 py-2 text-right">
                  <Amount value={gl.totalDebit} strong />
                </td>
                <td className="px-3 py-2 text-right">
                  <Amount value={gl.totalCredit} strong />
                </td>
                <td className="px-3 py-2 text-right">
                  <Amount value={gl.closing} strong />
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </ReportFrame>
  )
}
