import { Link, useParams } from 'react-router-dom'
import { useApp } from '../../app/useApp'
import { balanceDue, lineAmounts } from '../../domain/documents'
import { D } from '../../domain/money'
import { useT } from '../../i18n'
import { Button, Notice } from '../../ui/kit'

// FR-063: the invoice PDF. The preview uses the browser's "Save as PDF"; the
// planned backend renders the same layout server-side (docs/06, PDF row).
export function InvoicePrint() {
  const t = useT()
  const { id } = useParams()
  const { db, companyId, money, date } = useApp()
  const inv = db.invoices.find((i) => i.id === id && i.companyId === companyId)
  if (!inv || inv.status === 'draft') return <div className="p-6"><Notice tone="warn">{t('Only issued invoices have a PDF.')}</Notice></div>
  const company = db.companies.find((c) => c.id === companyId)!
  const customer = db.contacts.find((c) => c.id === inv.contactId)!
  return (
    <div className="min-h-screen bg-canvas py-6 print:bg-white print:py-0">
      <div className="no-print mx-auto mb-4 flex max-w-[800px] items-center justify-between px-4">
        <Link to={`/sales/invoices/${inv.id}`} className="text-sm text-muted hover:text-ink">
          ← {t('Back to invoice')}
        </Link>
        <Button variant="primary" onClick={() => window.print()}>
          {t('Print or save as PDF')}
        </Button>
      </div>
      <article className="mx-auto max-w-[800px] bg-white p-10 text-[13px] text-ink shadow-sm print:shadow-none">
        <header className="flex items-start justify-between gap-6 border-b-2 border-ink pb-4">
          <div>
            {company.logoDataUrl && <img src={company.logoDataUrl} alt="" className="mb-2 h-12" />}
            <p className="text-base font-semibold">{company.name}</p>
            <p className="whitespace-pre-line text-muted">{company.address}</p>
            {company.taxId && <p className="text-muted">NPWP {company.taxId}</p>}
          </div>
          <div className="text-right">
            <p className="text-2xl font-semibold tracking-tight">{inv.status === 'void' ? `${t('Invoice')} (${t('Void')})` : t('Invoice')}</p>
            <p className="num">{inv.number}</p>
          </div>
        </header>
        <section className="mt-5 grid grid-cols-2 gap-6">
          <div>
            <p className="text-xs font-semibold text-muted">{t('Bill to')}</p>
            <p className="font-medium">{customer.name}</p>
            <p className="whitespace-pre-line text-muted">{customer.address}</p>
            {customer.taxId && <p className="text-muted">NPWP {customer.taxId}</p>}
          </div>
          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 self-start text-right">
            <dt className="text-muted">{t('Invoice date')}</dt>
            <dd className="num">{date(inv.issueDate)}</dd>
            <dt className="text-muted">{t('Due date')}</dt>
            <dd className="num">{date(inv.dueDate)}</dd>
          </dl>
        </section>
        <table className="mt-6 w-full border-collapse">
          <thead>
            <tr className="border-b border-ink text-left text-xs">
              <th className="py-2 pr-2">{t('Description')}</th>
              <th className="py-2 pr-2 text-right">{t('Qty')}</th>
              <th className="py-2 pr-2 text-right">{t('Price')}</th>
              <th className="py-2 pr-2 text-right">{t('Disc %')}</th>
              <th className="py-2 text-right">{t('Amount')}</th>
            </tr>
          </thead>
          <tbody>
            {inv.lines.map((l) => (
              <tr key={l.id} className="border-b border-line">
                <td className="py-2 pr-2">{l.description}</td>
                <td className="py-2 pr-2 text-right num">{l.quantity}</td>
                <td className="py-2 pr-2 text-right num">{money(l.unitPrice)}</td>
                <td className="py-2 pr-2 text-right num">{D(l.discountPct).isZero() ? '' : l.discountPct}</td>
                <td className="py-2 text-right num">{money(lineAmounts(l, db.taxRates).net)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <dl className="mt-4 ml-auto grid w-72 grid-cols-[1fr_auto] gap-x-4 gap-y-1">
          <dt className="text-muted">{t('Subtotal')}</dt>
          <dd className="text-right num">{money(inv.subtotal)}</dd>
          <dt className="text-muted">{t('Tax')}</dt>
          <dd className="text-right num">{money(inv.taxTotal)}</dd>
          <dt className="border-t border-ink pt-1 font-semibold">{t('Total')} (IDR)</dt>
          <dd className="border-t border-ink pt-1 text-right font-semibold num">{money(inv.total)}</dd>
          {!D(inv.amountPaid).isZero() && (
            <>
              <dt className="text-muted">{t('Paid')}</dt>
              <dd className="text-right num">{money(inv.amountPaid)}</dd>
              <dt className="font-semibold">{t('Balance due')}</dt>
              <dd className="text-right font-semibold num">{money(balanceDue(inv))}</dd>
            </>
          )}
        </dl>
        {inv.notes && <p className="mt-8 whitespace-pre-line border-t border-line pt-3 text-muted">{inv.notes}</p>}
      </article>
    </div>
  )
}
