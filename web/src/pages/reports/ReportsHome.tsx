import { Link } from 'react-router-dom'
import { useT } from '../../i18n'
import { PageHeader } from '../../ui/kit'

const REPORTS = [
  { to: '/reports/profit-loss', title: 'Profit and loss', body: 'Revenue minus expenses for a date range. Is the business making money?' },
  { to: '/reports/balance-sheet', title: 'Balance sheet', body: 'What the company owns, owes and the owner’s equity on a date.' },
  { to: '/reports/cash-flow', title: 'Cash flow', body: 'Where cash came from and where it went, by operating, investing and financing (indirect method).' },
  { to: '/reports/trial-balance', title: 'Trial balance', body: 'Every account’s movement and balance, to prove debits equal credits before reporting.' },
  { to: '/reports/general-ledger', title: 'General ledger', body: 'All entries of one account with a running balance, each traceable to its source document.' },
]

export function ReportsHome() {
  const t = useT()
  return (
    <>
      <PageHeader title={t('Reports')} subtitle={t('Built from posted journals only. Drafts never appear. Every figure opens the entries behind it.')} />
      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {REPORTS.map((r) => (
          <li key={r.to}>
            <Link to={r.to} className="flex h-full flex-col gap-1.5 rounded-lg border border-line bg-surface px-4 py-3.5 hover:border-brand">
              <span className="text-[15px] font-semibold">{t(r.title)}</span>
              <span className="flex-1 text-xs text-muted">{t(r.body)}</span>
              <span className="text-xs font-medium text-brand">{t('Open report')} →</span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  )
}
