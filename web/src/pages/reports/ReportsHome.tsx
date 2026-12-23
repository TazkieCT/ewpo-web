import { Link } from 'react-router-dom'
import { useT } from '../../i18n'
import { cx, PageHeader, Panel, table } from '../../ui/kit'

const REPORTS = [
  { code: 'FS-01', to: '/reports/profit-loss', title: 'Profit and loss', body: 'Revenue minus expenses for a date range. Is the business making money?' },
  { code: 'FS-02', to: '/reports/balance-sheet', title: 'Balance sheet', body: 'What the company owns, owes and the owner’s equity on a date.' },
  { code: 'FS-03', to: '/reports/cash-flow', title: 'Cash flow', body: 'Where cash came from and where it went, by operating, investing and financing (indirect method).' },
  { code: 'GL-01', to: '/reports/trial-balance', title: 'Trial balance', body: 'Every account’s movement and balance, to prove debits equal credits before reporting.' },
  { code: 'GL-02', to: '/reports/general-ledger', title: 'General ledger', body: 'All entries of one account with a running balance, each traceable to its source document.' },
]

export function ReportsHome() {
  const t = useT()
  return (
    <>
      <PageHeader title={t('Reports')} subtitle={t('Built from posted journals only. Drafts never appear. Every figure opens the entries behind it.')} />
      <Panel bodyClass="p-0">
        <table className={table.table}>
          <thead>
            <tr>
              <th className={cx(table.th, 'w-20')}>{t('Code')}</th>
              <th className={cx(table.th, 'w-56')}>{t('Reports')}</th>
              <th className={table.th}>{t('Description')}</th>
              <th className={table.th}>
                <span className="sr-only">{t('Open report')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {REPORTS.map((r) => (
              <tr key={r.to} className={table.row}>
                <td className={cx(table.td, 'font-mono text-xs text-muted')}>{r.code}</td>
                <td className={table.td}>
                  <Link to={r.to} className="font-semibold text-brand hover:underline">
                    {t(r.title)}
                  </Link>
                </td>
                <td className={cx(table.td, 'text-muted')}>{t(r.body)}</td>
                <td className={cx(table.td, 'text-right whitespace-nowrap')}>
                  <Link to={r.to} className="text-xs font-semibold text-brand hover:underline">
                    {t('Open report')} →
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
    </>
  )
}
