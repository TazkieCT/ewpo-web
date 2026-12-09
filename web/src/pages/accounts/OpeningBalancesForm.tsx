import { useMemo, useState } from 'react'
import { postOpeningBalances } from '../../api/company'
import { scoped, useApp } from '../../app/useApp'
import { D, sum } from '../../domain/money'
import type { AccountType } from '../../domain/types'
import { useT } from '../../i18n'
import { Button, cx, ErrorNotice, Field, Input, MoneyInput, MoneyText, Notice, table, useAction } from '../../ui/kit'
import { TYPE_LABEL } from '../../ui/widgets'

// FR-012 / US-003: one opening journal on the start date; it must balance.
export function OpeningBalancesForm({ onDone, secondary }: { onDone: () => void; secondary?: React.ReactNode }) {
  const t = useT()
  const { db, companyId, today, money } = useApp()
  const fy = db.fiscalYears.find((f) => f.companyId === companyId && f.startDate <= today && f.endDate >= today)
  const [date, setDate] = useState(fy?.startDate ?? today)
  const [showPl, setShowPl] = useState(false)
  const [values, setValues] = useState<Record<string, { debit: string; credit: string }>>({})
  const action = useAction()

  const accounts = useMemo(
    () =>
      scoped(db.accounts, companyId)
        .filter((a) => a.isActive)
        .sort((a, b) => a.code.localeCompare(b.code)),
    [db.accounts, companyId],
  )
  const types: AccountType[] = showPl ? ['asset', 'liability', 'equity', 'revenue', 'expense'] : ['asset', 'liability', 'equity']
  const entries = Object.entries(values)
  const debit = sum(entries.map(([, v]) => v.debit || '0'))
  const credit = sum(entries.map(([, v]) => v.credit || '0'))
  const difference = debit.minus(credit)
  const ready = !debit.isZero() && difference.isZero()

  function set(id: string, side: 'debit' | 'credit', v: string) {
    setValues((prev) => {
      const cur = prev[id] ?? { debit: '', credit: '' }
      // One side per account: typing a debit clears the credit and vice versa.
      const next = side === 'debit' ? { debit: v, credit: v && !D(v).isZero() ? '' : cur.credit } : { credit: v, debit: v && !D(v).isZero() ? '' : cur.debit }
      return { ...prev, [id]: next }
    })
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-4">
        <Field label={t('Start date')} hint={t('Usually the first day of the fiscal year or of the month you start using Ewpo.')} className="w-64">
          {(id) => <Input id={id} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}
        </Field>
        <label className="flex items-center gap-2 pb-2 text-sm">
          <input type="checkbox" checked={showPl} onChange={(e) => setShowPl(e.target.checked)} />
          {t('Also show income and expense accounts (starting mid-year)')}
        </label>
      </div>
      <Notice tone="info">
        {t('Enter what each account held at the start date. Receivables and payables are entered as totals; unpaid invoices from before the start date are not tracked per customer in this version.')}
      </Notice>
      <div className={cx(table.wrap, 'rounded-md border border-line')}>
        <table className={table.table}>
          <thead>
            <tr>
              <th className={table.th}>{t('Account')}</th>
              <th className={cx(table.thNum, 'w-44')}>{t('Debit')}</th>
              <th className={cx(table.thNum, 'w-44')}>{t('Credit')}</th>
            </tr>
          </thead>
          {types.map((type) => (
            <tbody key={type}>
              <tr>
                <td colSpan={3} className="bg-canvas/60 px-3 py-1.5 text-xs font-semibold text-muted">
                  {t(TYPE_LABEL[type])}
                </td>
              </tr>
              {accounts
                .filter((a) => a.type === type && a.subtype !== 'retained_earnings')
                .map((a) => (
                  <tr key={a.id}>
                    <td className={table.td}>
                      <span className="text-muted">{a.code}</span> {a.name}
                    </td>
                    <td className="border-b border-line px-2 py-1">
                      <MoneyInput aria-label={`${t('Debit')} ${a.name}`} value={values[a.id]?.debit ?? ''} onChange={(v) => set(a.id, 'debit', v)} />
                    </td>
                    <td className="border-b border-line px-2 py-1">
                      <MoneyInput aria-label={`${t('Credit')} ${a.name}`} value={values[a.id]?.credit ?? ''} onChange={(v) => set(a.id, 'credit', v)} />
                    </td>
                  </tr>
                ))}
            </tbody>
          ))}
          <tfoot>
            <tr className="font-semibold">
              <td className="px-3 py-2">{t('Total')}</td>
              <td className="px-3 py-2 text-right">
                <MoneyText value={debit} />
              </td>
              <td className="px-3 py-2 text-right">
                <MoneyText value={credit} />
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className={cx('text-sm', difference.isZero() ? 'text-ok' : 'text-danger')}>
          {debit.isZero() && credit.isZero()
            ? t('Enter at least one balance.')
            : difference.isZero()
              ? t('Debits equal credits. Ready to post.')
              : t('Out of balance by {amount}. Debits must equal credits.', { amount: money(difference.abs()) })}
        </p>
        <div className="flex gap-2">
          {secondary}
          <Button
            variant="primary"
            disabled={!ready || action.pending}
            onClick={() =>
              action.run(async () => {
                await postOpeningBalances(
                  date,
                  entries.map(([accountId, v]) => ({ accountId, debit: v.debit, credit: v.credit })).filter((l) => !D(l.debit).isZero() || !D(l.credit).isZero()),
                )
                onDone()
              })
            }
          >
            {t('Post opening balances')}
          </Button>
        </div>
      </div>
      <ErrorNotice error={action.error} />
    </div>
  )
}
