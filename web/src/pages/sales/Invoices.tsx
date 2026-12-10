import Decimal from 'decimal.js'
import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { deleteInvoiceDraft, issueInvoice, sendInvoice, voidInvoice } from '../../api/invoices'
import { scoped, useApp } from '../../app/useApp'
import { balanceDue, daysOverdue, displayStatus, isOverdue, lineAmounts } from '../../domain/documents'
import type { Invoice } from '../../domain/types'
import { useT } from '../../i18n'
import { ACTION_LABEL } from '../audit/Audit'
import { Button, cx, EmptyState, ErrorNotice, Input, LinkButton, MoneyText, Notice, PageHeader, Panel, ReasonDialog, StatusBadge, table, useAction } from '../../ui/kit'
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

const VIEWS = [
  { key: '', label: 'All' },
  { key: 'draft', label: 'Draft' },
  { key: 'open', label: 'Unpaid' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'paid', label: 'Settled' },
  { key: 'void', label: 'Voided' },
]

// Invoices as on the design canvas: the list stays on the left and the chosen
// invoice opens beside it. On narrow screens they are two separate views.
export function InvoiceList() {
  return <InvoicesWorkspace />
}

export function InvoiceDetail() {
  return <InvoicesWorkspace />
}

function InvoicesWorkspace() {
  const t = useT()
  const { id } = useParams()
  const { db, companyId, today, can, date, money } = useApp()
  const [params, setParams] = useSearchParams()
  const status = params.get('status') ?? ''
  const send = params.get('send') ?? ''
  const q = (params.get('q') ?? '').toLowerCase()
  const customer = (cid: string) => db.contacts.find((c) => c.id === cid)?.name ?? ''
  const all = scoped(db.invoices, companyId)
  const invoices = all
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
  const selectedId = id ?? invoices[0]?.id
  const query = params.toString() ? `?${params}` : ''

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
      <div className="grid items-start gap-3 xl:grid-cols-[330px_minmax(0,1fr)]">
        <section aria-label={t('Invoice list')} className={cx('min-w-0 rounded-lg border border-line bg-surface', id && 'hidden xl:block')}>
          <div className="flex flex-col gap-2 border-b border-line p-3">
            <Input className="h-8" placeholder={t('Search number or customer')} aria-label={t('Search number or customer')} value={params.get('q') ?? ''} onChange={(e) => set('q', e.target.value)} />
            <div role="group" aria-label={t('Status')} className="flex flex-wrap gap-1">
              {VIEWS.map((v) => (
                <button
                  key={v.key}
                  type="button"
                  aria-pressed={status === v.key}
                  onClick={() => set('status', v.key)}
                  className={cx('rounded-md border px-2 py-1 text-xs', status === v.key ? 'border-brand bg-brand-soft font-semibold text-brand' : 'border-transparent text-muted hover:bg-canvas')}
                >
                  {t(v.label)} <span className="num">{all.filter((i) => matchesFilter(i, v.key, today)).length}</span>
                </button>
              ))}
              {send && (
                <Button size="sm" onClick={() => set('send', '')}>
                  {t('Email failed')} ×
                </Button>
              )}
            </div>
          </div>
          <p className="flex justify-between gap-2 border-b border-line bg-canvas px-3 py-1.5 text-[11px] text-muted">
            <span>{t('{count} invoices', { count: invoices.length })}</span>
            <span className="num">{t('Outstanding {amount}', { amount: money(outstanding) })}</span>
          </p>
          {invoices.length === 0 ? (
            <EmptyState
              title={filtered ? t('No invoices match these filters.') : t('No invoices yet.')}
              body={filtered ? t('Clear the filters to see all invoices.') : t('Create your first invoice. It stays a draft until you approve and send it.')}
            />
          ) : (
            <ul className="max-h-[70vh] overflow-y-auto">
              {invoices.map((i) => {
                const st = displayStatus(i, today)
                const open = i.status === 'sent' || i.status === 'partially_paid'
                const current = i.id === selectedId
                return (
                  <li key={i.id} className="border-b border-line last:border-b-0">
                    <Link to={`/sales/invoices/${i.id}${query}`} aria-current={current || undefined} className={cx('grid grid-cols-[minmax(0,1fr)_auto] gap-x-2 gap-y-0.5 px-3 py-2.5', current ? 'bg-brand-soft shadow-[inset_3px_0_0_var(--color-brand)]' : 'hover:bg-canvas')}>
                      <span className="truncate">
                        <span className="font-mono text-xs font-medium">{i.number ?? t('Draft')}</span> · {customer(i.contactId)}
                      </span>
                      <span className="num text-right font-semibold">{money(open ? balanceDue(i) : i.total)}</span>
                      <span className={cx('text-xs', st === 'overdue' ? 'text-danger' : 'text-muted')}>
                        {t('Due {date}', { date: date(i.dueDate) })}
                        {st === 'overdue' && ` · ${t('{days} days late', { days: daysOverdue(i.dueDate, today) })}`}
                        {i.sendStatus === 'failed' && i.status !== 'void' && ` · ${t('Email failed')}`}
                      </span>
                      <span className="text-right">
                        <StatusBadge status={st} />
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
        <section aria-label={t('Invoice detail')} className={cx('min-w-0', !id && 'hidden xl:block')}>
          {id && (
            <Link to={`/sales/invoices${query}`} className="mb-2 inline-block text-[13px] text-muted hover:text-ink xl:hidden">
              ← {t('Invoices')}
            </Link>
          )}
          {selectedId ? <InvoicePanel key={selectedId} id={selectedId} /> : <Notice tone="info">{t('Choose an invoice to see its details.')}</Notice>}
        </section>
      </div>
    </>
  )
}

function InvoicePanel({ id }: { id: string }) {
  const t = useT()
  const navigate = useNavigate()
  const toast = useToast()
  const { db, companyId, today, can, date, user, money, timestamp } = useApp()
  const [tab, setTab] = useState<Tab>('lines')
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

  const journal = db.journals.find((j) => j.id === inv.journalId)
  const files = scoped(db.attachments, companyId).filter((x) => x.entityType === 'invoice' && x.entityId === inv.id)
  const history = scoped(db.auditLogs, companyId)
    .filter((l) => l.entityType === 'invoice' && l.entityId === inv.id)
    .sort((x, y) => y.createdAt.localeCompare(x.createdAt))
  const tabs: Array<{ key: Tab; text: string }> = [
    { key: 'lines', text: t('Lines') },
    { key: 'payments', text: `${t('Payments')} (${payments.length})` },
    { key: 'journal', text: t('Journal') },
    { key: 'files', text: `${t('Attachments')} (${files.length})` },
    ...(can('audit.view') ? [{ key: 'history' as Tab, text: `${t('History')} (${history.length})` }] : []),
  ]
  const step = inv.status === 'draft' ? 0 : inv.status === 'sent' ? 1 : inv.status === 'partially_paid' ? 2 : 3
  const steps = [t('Draft'), t('Approved and sent'), t('Partially paid'), t('Settled')]

  return (
    <div className="flex flex-col gap-3">
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-lg font-medium">{inv.number ?? t('Draft invoice')}</span> <StatusBadge status={status} />
          </span>
        }
        subtitle={
          <>
            <Link to={`/sales/customers/${customer.id}`} className="text-brand hover:underline">
              {customer.name}
            </Link>
            {customer.taxId && ` · NPWP ${customer.taxId}`} · {t('{days} days', { days: customer.paymentTermsDays })}
          </>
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
      <ErrorNotice error={action.error} />
      {inv.sendStatus === 'failed' && inv.status !== 'void' && (
        <Notice tone="danger" title={t('The invoice email was not delivered')}>
          {t('Reason: {error}.', { error: t(inv.sendError ?? '') })}{' '}
          {can('documents.create') && (
            <Link to={`/sales/customers/${customer.id}`} className="underline">
              {t('Check the customer email address, then retry.')}
            </Link>
          )}
        </Notice>
      )}
      {inv.status === 'void' && (
        <Notice tone="info" title={t('Voided')}>
          {t('Reason: {reason}. The original journal and its reversal both stay in the books.', { reason: inv.voidReason ?? '' })}
        </Notice>
      )}
      {inv.status === 'draft' && (
        <Notice tone="info">
          {t('This is a draft. It has no number and does not affect the books until it is approved.')}
        </Notice>
      )}
      {inv.status !== 'void' && (
        <ol aria-label={t('Invoice progress')} className="flex items-center text-xs">
          {steps.map((label, i) => {
            const done = i < step || inv.status === 'paid'
            return (
              <li key={label} aria-current={i === step ? 'step' : undefined} className={cx('flex items-center', i > 0 && 'flex-1')}>
                {i > 0 && <span aria-hidden className={cx('mx-2 h-0.5 flex-1', i <= step ? 'bg-ok' : 'bg-line-strong')} />}
                <span aria-hidden className={cx('mr-1.5 flex h-4.5 w-4.5 items-center justify-center rounded-full border-2 text-[10px]', done ? 'border-ok bg-ok text-white' : i === step ? 'border-warn' : 'border-line-strong')}>
                  {done ? '✓' : ''}
                </span>
                <span className={cx('whitespace-nowrap', done ? 'text-ok' : i === step ? 'font-semibold text-warn' : 'text-muted')}>{label}</span>
              </li>
            )
          })}
        </ol>
      )}

      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line md:grid-cols-5">
        <Figure label={t('Total')}>{money(inv.total)}</Figure>
        <Figure label={t('Paid')}>{issued ? money(inv.amountPaid) : '—'}</Figure>
        <Figure label={t('Balance due')} tone={status === 'overdue' ? 'text-danger' : ''}>{open ? money(balanceDue(inv)) : '—'}</Figure>
        <Figure label={t('Date · due')}>
          <span className="text-xs">
            {date(inv.issueDate)} · {date(inv.dueDate)}
          </span>
        </Figure>
        <Figure label={t('Journal')}>
          <JournalRef journalId={inv.journalId} />
          {inv.voidJournalId && (
            <span className="ml-2 text-xs">
              <JournalRef journalId={inv.voidJournalId} />
            </span>
          )}
        </Figure>
      </dl>

      <Panel bodyClass="p-0">
        <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-line px-2 text-xs whitespace-nowrap">
          {tabs.map((x) => (
            <button key={x.key} type="button" role="tab" aria-selected={tab === x.key} onClick={() => setTab(x.key)} className={cx('-mb-px border-b-2 px-2 py-2.5', tab === x.key ? 'border-brand font-semibold text-brand' : 'border-transparent text-muted hover:text-ink')}>
              {x.text}
            </button>
          ))}
        </div>
        {tab === 'lines' && (
          <>
            <InvoiceLinesTable invoice={inv} />
            <div className="flex flex-wrap justify-between gap-4 p-4">
              <p className="max-w-sm text-xs text-muted">{inv.notes}</p>
              <Totals subtotal={inv.subtotal} tax={inv.taxTotal} total={inv.total} paid={issued ? inv.amountPaid : undefined} />
            </div>
          </>
        )}
        {tab === 'payments' &&
          (payments.length === 0 ? (
            <p className="px-4 py-6 text-muted">{t('No payments yet.')}</p>
          ) : (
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
                        <MoneyText value={p.allocations.find((x) => x.invoiceId === inv.id)!.amount} />
                      </td>
                      <td className={table.td}>
                        <StatusBadge status={p.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        {tab === 'journal' &&
          (!journal ? (
            <p className="px-4 py-6 text-muted">{t('No journal yet. It is posted when the invoice is approved.')}</p>
          ) : (
            <div className={table.wrap}>
              <table className={table.table}>
                <thead>
                  <tr>
                    <th className={table.th}>{t('Account')}</th>
                    <th className={table.thNum}>{t('Debit')}</th>
                    <th className={table.thNum}>{t('Credit')}</th>
                  </tr>
                </thead>
                <tbody>
                  {journal.lines.map((l) => {
                    const account = db.accounts.find((x) => x.id === l.accountId)
                    return (
                      <tr key={l.id}>
                        <td className={table.td}>
                          <span className="font-mono text-xs text-muted">{account?.code}</span> {account?.name}
                        </td>
                        <td className={table.tdNum}>{money(l.debit, { blankZero: true })}</td>
                        <td className={table.tdNum}>{money(l.credit, { blankZero: true })}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ))}
        {tab === 'files' && (
          <div className="p-4">
            <Attachments entityType="invoice" entityId={inv.id} canEdit={can('documents.create')} />
          </div>
        )}
        {tab === 'history' && (
          <ol className="flex flex-col gap-2 p-4 text-xs">
            {history.map((log) => (
              <li key={log.id} className="flex justify-between gap-3">
                <span>
                  <strong>{db.users.find((u) => u.id === log.userId)?.fullName}</strong> · {t(ACTION_LABEL[log.action] ?? log.action)}
                </span>
                <span className="num text-muted">{timestamp(log.createdAt)}</span>
              </li>
            ))}
          </ol>
        )}
      </Panel>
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
    </div>
  )
}

type Tab = 'lines' | 'payments' | 'journal' | 'files' | 'history'

function Figure({ label, tone, children }: { label: string; tone?: string; children: React.ReactNode }) {
  return (
    <div className="bg-surface px-3 py-2">
      <dt className="text-[11px] text-muted">{label}</dt>
      <dd className={cx('num text-[15px] font-semibold', tone)}>{children}</dd>
    </div>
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
