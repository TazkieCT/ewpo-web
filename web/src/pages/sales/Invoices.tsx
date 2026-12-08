import Decimal from 'decimal.js'
import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { deleteInvoiceDraft, issueInvoice, sendInvoice, voidInvoice } from '../../api/invoices'
import { scoped, useApp } from '../../app/useApp'
import { balanceDue, daysOverdue, displayStatus, isOverdue, lineAmounts } from '../../domain/documents'
import type { Invoice } from '../../domain/types'
import { useT } from '../../i18n'
import { Button, cx, Dl, EmptyState, ErrorNotice, Input, LinkButton, MoneyText, Notice, PageHeader, Panel, ReasonDialog, Select, StatusBadge, table, useAction } from '../../ui/kit'
import { useToast } from '../../ui/toast'
import { Attachments, JournalRef } from '../../ui/widgets'
import { Totals } from '../shared/DocLines'

export const DOC_FILTERS = ['', 'draft', 'open', 'overdue', 'paid', 'void'] as const

export function matchesFilter(d: { status: string; dueDate: string }, filter: string, today: string): boolean {
  switch (filter) {
    case '':
      return true
    case 'open':
      return ['sent', 'approved', 'partially_paid'].includes(d.status)
    case 'overdue':
      return isOverdue(d, today)
    default:
      return d.status === filter
  }
}

export function InvoiceList() {
  const t = useT()
  const { db, companyId, today, can, date } = useApp()
  const [params, setParams] = useSearchParams()
  const status = params.get('status') ?? ''
  const send = params.get('send') ?? ''
  const q = (params.get('q') ?? '').toLowerCase()
  const customer = (id: string) => db.contacts.find((c) => c.id === id)?.name ?? ''
  const invoices = scoped(db.invoices, companyId)
    .filter((i) => matchesFilter(i, status, today) && (!send || (i.sendStatus === send && i.status !== 'void')))
    .filter((i) => !q || (i.number ?? '').toLowerCase().includes(q) || customer(i.contactId).toLowerCase().includes(q))
    .sort((a, b) => b.issueDate.localeCompare(a.issueDate) || (b.number ?? '~').localeCompare(a.number ?? '~'))
  const outstanding = invoices.filter((i) => ['sent', 'partially_paid'].includes(i.status)).reduce((acc, i) => acc.plus(balanceDue(i)), new Decimal(0))
  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params)
    if (v) next.set(k, v)
    else next.delete(k)
    setParams(next, { replace: true })
  }
  const filtered = Boolean(status || send || q)
  return (
    <>
      <PageHeader
        title={t('Invoices')}
        actions={
          <>
            {can('payments.create') && <LinkButton to="/sales/payments/new">{t('Receive payment')}</LinkButton>}
            {can('documents.create') && (
              <LinkButton to="/sales/invoices/new" variant="primary">
                {t('New invoice')}
              </LinkButton>
            )}
          </>
        }
      />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Input className="max-w-xs" placeholder={t('Search number or customer')} aria-label={t('Search number or customer')} value={params.get('q') ?? ''} onChange={(e) => set('q', e.target.value)} />
        <Select className="w-44" aria-label={t('Status')} value={status} onChange={(e) => set('status', e.target.value)}>
          <option value="">{t('All statuses')}</option>
          <option value="draft">{t('Draft')}</option>
          <option value="open">{t('Unpaid')}</option>
          <option value="overdue">{t('Overdue')}</option>
          <option value="paid">{t('Paid')}</option>
          <option value="void">{t('Void')}</option>
        </Select>
        {send && (
          <Button size="sm" onClick={() => set('send', '')}>
            {t('Email failed')} ×
          </Button>
        )}
      </div>
      <Panel bodyClass="p-0">
        {invoices.length === 0 ? (
          <EmptyState
            title={filtered ? t('No invoices match these filters.') : t('No invoices yet.')}
            body={filtered ? t('Clear the filters to see all invoices.') : t('Create your first invoice. It stays a draft until you approve and send it.')}
            action={!filtered && can('documents.create') ? <LinkButton to="/sales/invoices/new" variant="primary">{t('New invoice')}</LinkButton> : undefined}
          />
        ) : (
          <div className={table.wrap}>
            <table className={table.table}>
              <thead>
                <tr>
                  <th className={table.th}>{t('Number')}</th>
                  <th className={table.th}>{t('Customer')}</th>
                  <th className={table.th}>{t('Date')}</th>
                  <th className={table.th}>{t('Due')}</th>
                  <th className={table.thNum}>{t('Total')}</th>
                  <th className={table.thNum}>{t('Balance due')}</th>
                  <th className={table.th}>{t('Status')}</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((i) => {
                  const st = displayStatus(i, today)
                  return (
                    <tr key={i.id} className={table.row}>
                      <td className={table.td}>
                        <Link to={`/sales/invoices/${i.id}`} className="font-medium text-brand hover:underline">
                          {i.number ?? t('Draft')}
                        </Link>
                      </td>
                      <td className={table.td}>{customer(i.contactId)}</td>
                      <td className={cx(table.td, 'num')}>{date(i.issueDate)}</td>
                      <td className={cx(table.td, 'num')}>
                        {date(i.dueDate)}
                        {st === 'overdue' && <p className="text-xs text-danger">{t('{days} days late', { days: daysOverdue(i.dueDate, today) })}</p>}
                      </td>
                      <td className={table.tdNum}>
                        <MoneyText value={i.total} />
                      </td>
                      <td className={table.tdNum}>{['sent', 'partially_paid'].includes(i.status) ? <MoneyText value={balanceDue(i)} /> : '—'}</td>
                      <td className={table.td}>
                        <div className="flex flex-wrap gap-1">
                          <StatusBadge status={st} />
                          {i.sendStatus === 'failed' && i.status !== 'void' && <StatusBadge status="failed" />}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
              {!outstanding.isZero() && (
                <tfoot>
                  <tr>
                    <td colSpan={5} className="px-3 py-2 text-right text-sm text-muted">
                      {t('Outstanding in this list')}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <MoneyText value={outstanding} strong />
                    </td>
                    <td />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        )}
      </Panel>
    </>
  )
}

export function InvoiceDetail() {
  const t = useT()
  const navigate = useNavigate()
  const toast = useToast()
  const { id } = useParams()
  const { db, companyId, today, can, date, user } = useApp()
  const [voiding, setVoiding] = useState(false)
  const action = useAction()
  const inv = db.invoices.find((i) => i.id === id && i.companyId === companyId)
  if (!inv) return <Notice tone="warn">{t('Invoice not found.')}</Notice>
  const customer = db.contacts.find((c) => c.id === inv.contactId)!
  const status = displayStatus(inv, today)
  const payments = scoped(db.payments, companyId).filter((p) => p.allocations.some((a) => a.invoiceId === inv.id))
  const livePayments = payments.filter((p) => p.status === 'posted')
  const issued = inv.status !== 'draft'
  const open = inv.status === 'sent' || inv.status === 'partially_paid'
  const editableDraft = inv.status === 'draft' && can('documents.create') && (can('documents.void') || inv.createdBy === user?.id)

  return (
    <>
      <PageHeader
        back={{ to: '/sales/invoices', label: t('Invoices') }}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {inv.number ?? t('Draft invoice')} <StatusBadge status={status} />
          </span>
        }
        subtitle={
          <Link to={`/sales/customers/${customer.id}`} className="hover:text-brand hover:underline">
            {customer.name}
          </Link>
        }
        actions={
          <>
            {editableDraft && (
              <>
                <Button
                  variant="danger"
                  onClick={async () => {
                    const ok = await action.run(async () => {
                      await deleteInvoiceDraft(inv.id)
                      return true
                    })
                    if (ok) {
                      toast(t('Draft deleted'))
                      navigate('/sales/invoices')
                    }
                  }}
                >
                  {t('Delete draft')}
                </Button>
                <LinkButton to={`/sales/invoices/${inv.id}/edit`}>{t('Edit')}</LinkButton>
                <Button
                  variant="primary"
                  disabled={action.pending}
                  onClick={async () => {
                    const res = await action.run(() => issueInvoice(inv.id))
                    if (res) toast(res.sendStatus === 'sent' ? t('Invoice {number} issued and emailed', { number: res.number ?? '' }) : t('Invoice {number} issued, but the email failed', { number: res.number ?? '' }))
                  }}
                >
                  {t('Approve and send')}
                </Button>
              </>
            )}
            {issued && (
              <a href={`/sales/invoices/${inv.id}/print`} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center rounded-md border border-line-strong bg-surface px-3.5 text-sm font-medium hover:bg-canvas">
                {t('PDF / print')}
              </a>
            )}
            {issued && inv.status !== 'void' && can('documents.create') && (
              <Button
                disabled={action.pending}
                onClick={async () => {
                  const res = await action.run(() => sendInvoice(inv.id))
                  if (res) toast(res.sendStatus === 'sent' ? t('Invoice emailed to {email}', { email: customer.email }) : t('The email failed again'))
                }}
              >
                {inv.sendStatus === 'failed' ? t('Retry email') : t('Send again')}
              </Button>
            )}
            {issued && inv.status !== 'void' && can('documents.void') && (
              <Button variant="danger" onClick={() => setVoiding(true)}>
                {t('Void')}
              </Button>
            )}
            {open && can('payments.create') && (
              <LinkButton to={`/sales/payments/new?customer=${customer.id}&invoice=${inv.id}`} variant="primary">
                {t('Receive payment')}
              </LinkButton>
            )}
          </>
        }
      />
      <ErrorNotice error={action.error} className="mb-4" />
      {inv.sendStatus === 'failed' && inv.status !== 'void' && (
        <Notice tone="danger" className="mb-4" title={t('The invoice email was not delivered')}>
          {t('Reason: {error}.', { error: t(inv.sendError ?? '') })}{' '}
          {can('documents.create') && (
            <Link to={`/sales/customers/${customer.id}`} className="underline">
              {t('Check the customer email address, then retry.')}
            </Link>
          )}
        </Notice>
      )}
      {inv.status === 'void' && (
        <Notice tone="info" className="mb-4" title={t('Voided')}>
          {t('Reason: {reason}. The original journal and its reversal both stay in the books.', { reason: inv.voidReason ?? '' })}
        </Notice>
      )}
      {inv.status === 'draft' && (
        <Notice tone="info" className="mb-4">
          {t('This is a draft. It has no number and does not affect the books until it is approved.')}
        </Notice>
      )}
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="flex flex-col gap-4">
          <Panel bodyClass="p-0">
            <InvoiceLinesTable invoice={inv} />
            <div className="flex justify-end border-t border-line p-4">
              <Totals subtotal={inv.subtotal} tax={inv.taxTotal} total={inv.total} paid={issued ? inv.amountPaid : undefined} />
            </div>
            {inv.notes && <p className="border-t border-line px-4 py-3 text-sm text-muted">{inv.notes}</p>}
          </Panel>
          {payments.length > 0 && (
            <Panel title={t('Payments')} bodyClass="p-0">
              <div className={table.wrap}>
                <table className={table.table}>
                  <tbody>
                    {payments.map((p) => (
                      <tr key={p.id}>
                        <td className={table.td}>
                          <Link to={`/sales/payments/${p.id}`} className="text-brand hover:underline">
                            {p.number}
                          </Link>
                        </td>
                        <td className={cx(table.td, 'num')}>{date(p.paymentDate)}</td>
                        <td className={table.tdNum}>
                          <MoneyText value={p.allocations.find((a) => a.invoiceId === inv.id)!.amount} />
                        </td>
                        <td className={table.td}>
                          <StatusBadge status={p.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}
        </div>
        <div className="flex flex-col gap-4">
          <Panel title={t('Details')}>
            <Dl
              items={[
                [t('Invoice date'), date(inv.issueDate)],
                [t('Due date'), <span key="d" className={status === 'overdue' ? 'text-danger' : ''}>{date(inv.dueDate)}{status === 'overdue' ? ` · ${t('{days} days late', { days: daysOverdue(inv.dueDate, today) })}` : ''}</span>],
                [t('Email'), issued ? (inv.sendStatus === 'sent' ? t('Sent to {email}', { email: customer.email }) : inv.sendStatus === 'failed' ? t('Failed') : t('Not sent')) : t('Not sent')],
                [t('Journal'), <JournalRef key="j" journalId={inv.journalId} />],
                ...(inv.voidJournalId ? ([[t('Void journal'), <JournalRef key="vj" journalId={inv.voidJournalId} />]] as Array<[string, React.ReactNode]>) : []),
              ]}
            />
          </Panel>
          <Panel title={t('Attachments')}>
            <Attachments entityType="invoice" entityId={inv.id} canEdit={can('documents.create')} />
          </Panel>
        </div>
      </div>
      <ReasonDialog
        open={voiding}
        onClose={() => setVoiding(false)}
        title={t('Void invoice {number}', { number: inv.number ?? '' })}
        description={
          livePayments.length > 0
            ? t('This invoice has {count} payments. Void those payments first; then the invoice can be voided.', { count: livePayments.length })
            : t('Voiding posts a reversing journal on the invoice date. The invoice stays visible with status Void.')
        }
        label={t('Reason')}
        confirmLabel={t('Void invoice')}
        onConfirm={async (reason) => {
          await voidInvoice(inv.id, reason)
          toast(t('Invoice voided'))
        }}
      />
    </>
  )
}

export function InvoiceLinesTable({ invoice }: { invoice: Pick<Invoice, 'lines'> }) {
  const t = useT()
  const { db } = useApp()
  return (
    <div className={table.wrap}>
      <table className={table.table}>
        <thead>
          <tr>
            <th className={table.th}>{t('Description')}</th>
            <th className={table.th}>{t('Account')}</th>
            <th className={table.thNum}>{t('Qty')}</th>
            <th className={table.thNum}>{t('Price')}</th>
            <th className={table.thNum}>{t('Disc %')}</th>
            <th className={table.th}>{t('Tax')}</th>
            <th className={table.thNum}>{t('Amount')}</th>
          </tr>
        </thead>
        <tbody>
          {invoice.lines.map((l) => {
            const a = db.accounts.find((x) => x.id === l.accountId)
            const tax = db.taxRates.find((x) => x.id === l.taxRateId)
            return (
              <tr key={l.id}>
                <td className={table.td}>{l.description}</td>
                <td className={cx(table.td, 'text-muted')}>
                  {a?.code} {a?.name}
                </td>
                <td className={table.tdNum}>{l.quantity}</td>
                <td className={table.tdNum}>
                  <MoneyText value={l.unitPrice} />
                </td>
                <td className={table.tdNum}>{l.discountPct === '0' ? '' : l.discountPct}</td>
                <td className={cx(table.td, 'text-muted')}>{tax?.name ?? '—'}</td>
                <td className={table.tdNum}>
                  <MoneyText value={lineAmounts(l, db.taxRates).net} />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
