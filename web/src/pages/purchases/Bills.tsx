import Decimal from 'decimal.js'
import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { approveBill, deleteBillDraft, rejectBill, submitBill, voidBill } from '../../api/invoices'
import { scoped, useApp } from '../../app/useApp'
import { balanceDue, daysOverdue, displayStatus, isOverdue } from '../../domain/documents'
import { useT } from '../../i18n'
import { Button, cx, Dl, EmptyState, ErrorNotice, Input, LinkButton, MoneyText, Notice, PageHeader, Panel, ReasonDialog, StatusBadge, table, useAction } from '../../ui/kit'
import { useToast } from '../../ui/toast'
import { Attachments, JournalRef } from '../../ui/widgets'
import { Totals } from '../shared/DocLines'
import { InvoiceLinesTable, matchesFilter } from '../sales/Invoices'

const BILL_VIEWS = [
  { key: '', label: 'All' },
  { key: 'draft', label: 'Draft' },
  { key: 'submitted', label: 'Awaiting approval' },
  { key: 'open', label: 'Unpaid' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'paid', label: 'Settled' },
  { key: 'void', label: 'Voided' },
]

export function BillList() {
  const t = useT()
  const { db, companyId, today, can, date, money } = useApp()
  const [params, setParams] = useSearchParams()
  const status = params.get('status') ?? ''
  const q = (params.get('q') ?? '').toLowerCase()
  const vendor = (id: string) => db.contacts.find((c) => c.id === id)?.name ?? ''
  const bills = scoped(db.bills, companyId)
    .filter((b) => matchesFilter(b, status, today))
    .filter((b) => !q || (b.number ?? '').toLowerCase().includes(q) || b.vendorRef.toLowerCase().includes(q) || vendor(b.contactId).toLowerCase().includes(q))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
  const outstanding = bills.filter((b) => ['approved', 'partially_paid'].includes(b.status)).reduce((acc, b) => acc.plus(balanceDue(b)), new Decimal(0))
  const all = scoped(db.bills, companyId)
  const sumOpen = (list: typeof all) => money(list.filter((b) => ['approved', 'partially_paid'].includes(b.status)).reduce((acc, b) => acc.plus(balanceDue(b)), new Decimal(0)))
  const waiting = all.filter((b) => b.status === 'submitted')
  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params)
    if (v) next.set(k, v)
    else next.delete(k)
    setParams(next, { replace: true })
  }
  const filtered = Boolean(status || q)
  return (
    <>
      <PageHeader
        title={t('Bills')}
        subtitle={t('Sorted by due date, soonest first.')}
        actions={
          <>
            {can('payments.create') && <LinkButton to="/purchases/payments/new">{t('Pay vendor')}</LinkButton>}
            {can('documents.create') && (
              <LinkButton to="/purchases/bills/new" variant="primary">
                {t('Record bill')}
              </LinkButton>
            )}
          </>
        }
      />
      <div className="mb-3 grid gap-3 sm:grid-cols-3">
        {[
          { label: t('Accounts payable'), value: sumOpen(all) },
          { label: t('Overdue'), value: sumOpen(all.filter((b) => isOverdue(b, today))) },
          { label: t('Awaiting approval'), value: String(waiting.length) },
        ].map((x) => (
          <div key={x.label} className="rounded-lg border border-line bg-surface px-3.5 py-2.5">
            <p className="text-xs text-muted">{x.label}</p>
            <p className="num text-lg font-semibold">{x.value}</p>
          </div>
        ))}
      </div>
      <Panel bodyClass="p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2">
          <div role="group" aria-label={t('Status')} className="flex flex-wrap gap-1">
            {BILL_VIEWS.map((v) => (
              <button key={v.key} type="button" aria-pressed={status === v.key} onClick={() => set('status', v.key)} className={cx('h-8 rounded-md border px-2.5 text-xs font-medium', status === v.key ? 'border-ink bg-ink text-white' : 'border-line-strong hover:bg-canvas')}>
                {t(v.label)} <span className="num">{all.filter((b) => matchesFilter(b, v.key, today)).length}</span>
              </button>
            ))}
          </div>
          <Input className="h-8 max-w-56" placeholder={t('Search number or vendor')} aria-label={t('Search number or vendor')} value={params.get('q') ?? ''} onChange={(e) => set('q', e.target.value)} />
        </div>
        {bills.length === 0 ? (
          <EmptyState
            title={filtered ? t('No bills match these filters.') : t('No bills yet.')}
            body={filtered ? t('Clear the filters to see all bills.') : t('Record a vendor bill and attach the document. It affects the books once approved.')}
            action={!filtered && can('documents.create') ? <LinkButton to="/purchases/bills/new" variant="primary">{t('Record bill')}</LinkButton> : undefined}
          />
        ) : (
          <div className={table.wrap}>
            <table className={table.table}>
              <thead>
                <tr>
                  <th className={table.th}>{t('Due')}</th>
                  <th className={table.th}>{t('Vendor')}</th>
                  <th className={table.th}>{t('Number')}</th>
                  <th className={table.th}>{t("Vendor's number")}</th>
                  <th className={table.thNum}>{t('Total')}</th>
                  <th className={table.thNum}>{t('Balance due')}</th>
                  <th className={table.th}>{t('Status')}</th>
                </tr>
              </thead>
              <tbody>
                {bills.map((b) => {
                  const st = displayStatus(b, today)
                  return (
                    <tr key={b.id} className={table.row}>
                      <td className={cx(table.td, 'num')}>
                        {date(b.dueDate)}
                        {st === 'overdue' && <p className="text-xs text-danger">{t('{days} days late', { days: daysOverdue(b.dueDate, today) })}</p>}
                      </td>
                      <td className={table.td}>{vendor(b.contactId)}</td>
                      <td className={table.td}>
                        <Link to={`/purchases/bills/${b.id}`} className="font-medium text-brand hover:underline">
                          {b.number ?? t('Draft')}
                        </Link>
                      </td>
                      <td className={cx(table.td, 'text-muted')}>{b.vendorRef || '—'}</td>
                      <td className={table.tdNum}>
                        <MoneyText value={b.total} />
                      </td>
                      <td className={table.tdNum}>{['approved', 'partially_paid'].includes(b.status) ? <MoneyText value={balanceDue(b)} /> : '—'}</td>
                      <td className={table.td}>
                        <div className="flex flex-wrap items-center gap-1">
                          <StatusBadge status={st} />
                          {b.status === 'draft' && b.rejectionComment && <span className="text-xs text-warn">{t('Returned')}</span>}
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

export function BillDetail() {
  const t = useT()
  const navigate = useNavigate()
  const toast = useToast()
  const { id } = useParams()
  const { db, companyId, today, can, date, user } = useApp()
  const [dialog, setDialog] = useState<'reject' | 'void' | null>(null)
  const action = useAction()
  const bill = db.bills.find((b) => b.id === id && b.companyId === companyId)
  if (!bill) return <Notice tone="warn">{t('Bill not found.')}</Notice>
  const vendor = db.contacts.find((c) => c.id === bill.contactId)!
  const status = displayStatus(bill, today)
  const payments = scoped(db.payments, companyId).filter((p) => p.allocations.some((a) => a.billId === bill.id))
  const livePayments = payments.filter((p) => p.status === 'posted')
  const open = bill.status === 'approved' || bill.status === 'partially_paid'
  const posted = ['approved', 'partially_paid', 'paid'].includes(bill.status)
  const ownDraft = bill.status === 'draft' && can('documents.create') && (can('bills.approve') || bill.createdBy === user?.id)
  const userName = (uid?: string) => db.users.find((u) => u.id === uid)?.fullName

  return (
    <>
      <PageHeader
        back={{ to: '/purchases/bills', label: t('Bills') }}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {bill.number ?? t('Draft bill')} <StatusBadge status={status} />
          </span>
        }
        subtitle={
          <>
            <Link to={`/purchases/vendors/${vendor.id}`} className="hover:text-brand hover:underline">
              {vendor.name}
            </Link>
            {bill.vendorRef && <span> · {t("Vendor's number")} {bill.vendorRef}</span>}
          </>
        }
        actions={
          <>
            {ownDraft && (
              <>
                <Button
                  variant="danger"
                  onClick={async () => {
                    const ok = await action.run(async () => {
                      await deleteBillDraft(bill.id)
                      return true
                    })
                    if (ok) {
                      toast(t('Draft deleted'))
                      navigate('/purchases/bills')
                    }
                  }}
                >
                  {t('Delete draft')}
                </Button>
                <LinkButton to={`/purchases/bills/${bill.id}/edit`}>{t('Edit')}</LinkButton>
                <Button
                  variant="primary"
                  disabled={action.pending}
                  onClick={async () => {
                    const ok = await action.run(async () => {
                      await submitBill(bill.id)
                      return true
                    })
                    if (ok) toast(t('Bill submitted for approval'))
                  }}
                >
                  {t('Submit for approval')}
                </Button>
              </>
            )}
            {bill.status === 'submitted' && can('bills.approve') && (
              <>
                <Button onClick={() => setDialog('reject')}>{t('Reject')}</Button>
                <Button
                  variant="primary"
                  disabled={action.pending}
                  onClick={async () => {
                    const ok = await action.run(async () => {
                      await approveBill(bill.id)
                      return true
                    })
                    if (ok) toast(t('Bill approved and posted'))
                  }}
                >
                  {t('Approve')}
                </Button>
              </>
            )}
            {posted && can('documents.void') && (
              <Button variant="danger" onClick={() => setDialog('void')}>
                {t('Void')}
              </Button>
            )}
            {open && can('payments.create') && (
              <LinkButton to={`/purchases/payments/new?vendor=${vendor.id}&bill=${bill.id}`} variant="primary">
                {t('Pay vendor')}
              </LinkButton>
            )}
          </>
        }
      />
      <ErrorNotice error={action.error} className="mb-4" />
      {bill.status === 'draft' && bill.rejectionComment && (
        <Notice tone="warn" className="mb-4" title={t('Returned by the approver')}>
          {bill.rejectionComment}
        </Notice>
      )}
      {bill.status === 'submitted' && !can('bills.approve') && (
        <Notice tone="info" className="mb-4">
          {t('Waiting for an Accountant or Owner to approve. It does not affect the books yet.')}
        </Notice>
      )}
      {bill.status === 'void' && (
        <Notice tone="info" className="mb-4" title={t('Voided')}>
          {t('Reason: {reason}. The original journal and its reversal both stay in the books.', { reason: bill.voidReason ?? '' })}
        </Notice>
      )}
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="flex flex-col gap-4">
          <Panel bodyClass="p-0">
            <InvoiceLinesTable invoice={bill} />
            <div className="flex justify-end border-t border-line p-4">
              <Totals subtotal={bill.subtotal} tax={bill.taxTotal} total={bill.total} paid={posted || bill.status === 'void' ? bill.amountPaid : undefined} />
            </div>
            {bill.notes && <p className="border-t border-line px-4 py-3 text-sm text-muted">{bill.notes}</p>}
          </Panel>
          {payments.length > 0 && (
            <Panel title={t('Payments')} bodyClass="p-0">
              <div className={table.wrap}>
                <table className={table.table}>
                  <tbody>
                    {payments.map((p) => (
                      <tr key={p.id}>
                        <td className={table.td}>
                          <Link to={`/purchases/payments/${p.id}`} className="text-brand hover:underline">
                            {p.number}
                          </Link>
                        </td>
                        <td className={cx(table.td, 'num')}>{date(p.paymentDate)}</td>
                        <td className={table.tdNum}>
                          <MoneyText value={p.allocations.find((a) => a.billId === bill.id)!.amount} />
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
          <Panel title={t('Vendor document')}>
            <Attachments entityType="bill" entityId={bill.id} canEdit={can('documents.create') && bill.status !== 'void'} />
          </Panel>
          <Panel title={t('Details')}>
            <Dl
              items={[
                [t('Bill date'), date(bill.issueDate)],
                [t('Due date'), <span key="d" className={status === 'overdue' ? 'text-danger' : ''}>{date(bill.dueDate)}</span>],
                [t('Recorded by'), userName(bill.createdBy)],
                ...(bill.submittedBy ? ([[t('Submitted by'), userName(bill.submittedBy)]] as Array<[string, React.ReactNode]>) : []),
                ...(bill.approvedBy ? ([[t('Approved by'), userName(bill.approvedBy)]] as Array<[string, React.ReactNode]>) : []),
                [t('Journal'), <JournalRef key="j" journalId={bill.journalId} />],
                ...(bill.voidJournalId ? ([[t('Void journal'), <JournalRef key="vj" journalId={bill.voidJournalId} />]] as Array<[string, React.ReactNode]>) : []),
              ]}
            />
          </Panel>
        </div>
      </div>
      <ReasonDialog
        open={dialog === 'reject'}
        onClose={() => setDialog(null)}
        title={t('Reject bill')}
        description={t('The bill returns to Draft with your comment, so whoever recorded it can fix it and submit again.')}
        label={t('What needs to change?')}
        confirmLabel={t('Reject and return')}
        danger={false}
        onConfirm={async (comment) => {
          await rejectBill(bill.id, comment)
          toast(t('Bill returned to draft'))
        }}
      />
      <ReasonDialog
        open={dialog === 'void'}
        onClose={() => setDialog(null)}
        title={t('Void bill {number}', { number: bill.number ?? '' })}
        description={livePayments.length > 0 ? t('This bill has {count} payments. Void those payments first; then the bill can be voided.', { count: livePayments.length }) : t('Voiding posts a reversing journal on the bill date.')}
        label={t('Reason')}
        confirmLabel={t('Void bill')}
        onConfirm={async (reason) => {
          await voidBill(bill.id, reason)
          toast(t('Bill voided'))
        }}
      />
    </>
  )
}
