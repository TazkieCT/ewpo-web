import type { DocLineInput } from '../../api/invoices'
import { scoped, useApp } from '../../app/useApp'
import { companyIsPkp } from '../../domain/compliance'
import { documentTotals, lineAmounts } from '../../domain/documents'
import { D } from '../../domain/money'
import type { AccountType, DocLine } from '../../domain/types'
import { useT } from '../../i18n'
import { Button, cx, Input, MoneyInput, MoneyText, Select, table } from '../../ui/kit'
import { AccountSelect } from '../../ui/widgets'

export interface LineRow extends DocLineInput {
  key: number
}

let key = 1
export function blankDocLine(accountId = ''): LineRow {
  return { key: key++, description: '', quantity: '1', unitPrice: '', discountPct: '0', taxRateId: '', accountId }
}

export function rowsFrom(lines: DocLine[]): LineRow[] {
  return lines.map((l) => ({ key: key++, description: l.description, quantity: l.quantity, unitPrice: l.unitPrice, discountPct: l.discountPct, taxRateId: l.taxRateId ?? '', accountId: l.accountId }))
}

export function asDocLines(rows: LineRow[]): DocLine[] {
  return rows.map((r) => ({ id: String(r.key), description: r.description, quantity: r.quantity || '0', unitPrice: r.unitPrice || '0', discountPct: r.discountPct || '0', taxRateId: r.taxRateId || undefined, accountId: r.accountId }))
}

// Line items for invoices and bills (FR-061, FR-071): quantity, price,
// discount and tax, with totals worked out as they are typed.
export function DocLinesEditor({ rows, onChange, accountTypes, accountLabel, defaultAccountId, compact }: { rows: LineRow[]; onChange: (rows: LineRow[]) => void; accountTypes: AccountType[]; accountLabel: string; defaultAccountId?: string; compact?: boolean }) {
  const t = useT()
  const { db, companyId, company } = useApp()
  const taxRates = scoped(db.taxRates, companyId).filter((r) => r.isActive)
  // FR-016: VAT only for a PKP. Rows that already carry tax keep the column so it can be removed.
  const showTax = companyIsPkp(company) || rows.some((r) => r.taxRateId)
  const update = (k: number, patch: Partial<LineRow>) => onChange(rows.map((r) => (r.key === k ? { ...r, ...patch } : r)))
  const totals = documentTotals(asDocLines(rows), db.taxRates)
  return (
    <div>
      <div className={cx(table.wrap, 'rounded-md border border-line')}>
        <table className={table.table}>
          <thead>
            <tr>
              <th className={cx(table.th, compact ? 'min-w-36' : 'min-w-48')}>{t('Description')}</th>
              <th className={cx(table.th, compact ? 'min-w-52' : 'min-w-52')}>{accountLabel}</th>
              <th className={cx(table.thNum, compact ? 'w-16' : 'w-20')}>{t('Qty')}</th>
              <th className={cx(table.thNum, compact ? 'min-w-28' : 'w-36')}>{t('Price')}</th>
              <th className={cx(table.thNum, compact ? 'w-16' : 'w-20')}>{t('Disc %')}</th>
              {showTax && <th className={cx(table.th, compact ? 'min-w-32' : 'w-36')}>{t('Tax')}</th>}
              <th className={cx(table.thNum, compact ? 'min-w-20' : 'w-36')}>{t('Amount')}</th>
              <th className={cx(table.th, 'w-10')} />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const amount = lineAmounts({ quantity: r.quantity || '0', unitPrice: r.unitPrice || '0', discountPct: r.discountPct || '0', taxRateId: r.taxRateId || undefined }, db.taxRates)
              return (
                <tr key={r.key}>
                  <td className="border-b border-line px-2 py-1.5">
                    <Input aria-label={t('Description line {row}', { row: i + 1 })} value={r.description} onChange={(e) => update(r.key, { description: e.target.value })} placeholder={t('What was sold or bought')} />
                  </td>
                  <td className="border-b border-line px-2 py-1.5">
                    <AccountSelect value={r.accountId} onChange={(v) => update(r.key, { accountId: v })} types={accountTypes} exclude={(a) => Boolean(a.systemKey)} includeInactiveId={r.accountId} />
                  </td>
                  <td className="border-b border-line px-2 py-1.5">
                    <Input aria-label={t('Quantity line {row}', { row: i + 1 })} inputMode="decimal" className="text-right num" value={r.quantity} onChange={(e) => update(r.key, { quantity: e.target.value.replace(',', '.') })} />
                  </td>
                  <td className="border-b border-line px-2 py-1.5">
                    <MoneyInput aria-label={t('Price line {row}', { row: i + 1 })} value={r.unitPrice} onChange={(v) => update(r.key, { unitPrice: v })} />
                  </td>
                  <td className="border-b border-line px-2 py-1.5">
                    <Input aria-label={t('Discount line {row}', { row: i + 1 })} inputMode="decimal" className="text-right num" value={r.discountPct} onChange={(e) => update(r.key, { discountPct: e.target.value.replace(',', '.') })} />
                  </td>
                  {showTax && <td className="border-b border-line px-2 py-1.5">
                    <Select aria-label={t('Tax line {row}', { row: i + 1 })} value={r.taxRateId} onChange={(e) => update(r.key, { taxRateId: e.target.value })}>
                      <option value="">{t('No tax')}</option>
                      {taxRates.map((tr) => (
                        <option key={tr.id} value={tr.id}>
                          {tr.name}
                        </option>
                      ))}
                    </Select>
                  </td>}
                  <td className={cx(table.tdNum, 'align-middle')}>
                    <MoneyText value={amount.net} />
                  </td>
                  <td className="border-b border-line px-1 py-1.5 text-center">
                    <button
                      type="button"
                      className="rounded px-2 py-1 text-muted hover:bg-canvas hover:text-danger disabled:opacity-30"
                      disabled={rows.length <= 1}
                      onClick={() => onChange(rows.filter((x) => x.key !== r.key))}
                      aria-label={t('Remove line {row}', { row: i + 1 })}
                    >
                      ×
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <div className="mt-2 flex flex-wrap items-start justify-between gap-4">
        <Button size="sm" onClick={() => onChange([...rows, blankDocLine(defaultAccountId ?? rows[rows.length - 1]?.accountId ?? '')])}>
          {t('Add line')}
        </Button>
        <Totals subtotal={totals.subtotal} tax={totals.taxTotal} total={totals.total} />
      </div>
    </div>
  )
}

export function Totals({ subtotal, tax, total, paid, className }: { subtotal: string; tax: string; total: string; paid?: string; className?: string }) {
  const t = useT()
  return (
    <dl className={cx('grid min-w-64 grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm', className)}>
      <dt className="text-muted">{t('Subtotal')}</dt>
      <dd className="text-right">
        <MoneyText value={subtotal} />
      </dd>
      <dt className="text-muted">{t('Tax')}</dt>
      <dd className="text-right">
        <MoneyText value={tax} />
      </dd>
      <dt className="border-t border-line pt-1 font-semibold">{t('Total')} (IDR)</dt>
      <dd className="border-t border-line pt-1 text-right">
        <MoneyText value={total} strong />
      </dd>
      {paid !== undefined && (
        <>
          <dt className="text-muted">{t('Paid')}</dt>
          <dd className="text-right">
            <MoneyText value={paid} />
          </dd>
          <dt className="font-semibold">{t('Balance due')}</dt>
          <dd className="text-right">
            <MoneyText value={D(total).minus(D(paid))} strong />
          </dd>
        </>
      )}
    </dl>
  )
}
