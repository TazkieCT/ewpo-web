import Decimal from 'decimal.js'
import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { approveBill, deleteBillDraft, duplicateVendorRef, rejectBill, submitBill, systemAccount, voidBill } from '../../api/invoices'
import { scoped, useApp } from '../../app/useApp'
import { balanceDue, billJournalLines, daysOverdue, displayStatus, isOverdue } from '../../domain/documents'
import { money as toMoney } from '../../domain/money'
import { useT } from '../../i18n'
import { Button, cx, EmptyState, ErrorNotice, Field, Input, LinkButton, MoneyText, Notice, PageHeader, Panel, ReasonDialog, StatusBadge, table, Textarea, useAction } from '../../ui/kit'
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
          <div key={x.label} className="border border-line-strong bg-surface px-3.5 py-2.5">
            <p className="text-[11px] font-bold tracking-[0.05em] text-muted uppercase">{x.label}</p>
            <p className="num text-lg font-semibold">{x.value}</p>
          </div>
        ))}
      </div>
      <Panel bodyClass="p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2">
          <div role="group" aria-label={t('Status')} className="flex flex-wrap gap-1">
            {BILL_VIEWS.map((v) => (
              <button key={v.key} type="button" aria-pressed={status === v.key} onClick={() => set('status', v.key)} className={cx('h-7 rounded-xs border px-2.5 text-xs font-semibold', status === v.key ? 'border-brand bg-brand-soft text-brand shadow-[inset_0_-2px_0_var(--color-brand)]' : 'border-line-strong hover:bg-canvas')}>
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
  const { db, companyId, today, can, date, user, money, timestamp } = useApp()
  const [voiding, setVoiding] = useState(false)
  const [comment, setComment] = useState('')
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

  const files = scoped(db.attachments, companyId).filter((a) => a.entityType === 'bill' && a.entityId === bill.id)
  const preview = files[0]
  const deciding = bill.status === 'submitted' && can('bills.approve')
  const period = db.periods.find((p) => p.companyId === companyId && p.startDate <= bill.issueDate && p.endDate >= bill.issueDate)
  const accounts = bill.lines.map((l) => db.accounts.find((a) => a.id === l.accountId))
  const checks = [
    { ok: !bill.vendorRef || !duplicateVendorRef(db, companyId, bill.contactId, bill.vendorRef, bill.id), text: t('The vendor bill number is not used twice') },
    { ok: files.length > 0, text: files.length > 0 ? t('The vendor document is attached') : t('No vendor document attached yet') },
    { ok: period?.status === 'open', text: period?.status === 'open' ? t('The period of the bill date is open') : t('The bill date is not in an open period') },
    { ok: accounts.every((a) => a?.isActive), text: accounts.every((a) => a?.isActive) ? t('All accounts are active') : t('A line uses an inactive account') },
  ]
  // Posted journal if there is one, otherwise what approval will post.
  const journal = db.journals.find((j) => j.id === bill.journalId)
  const entries: Array<{ accountId: string; debit?: string; credit?: string }> = journal ? journal.lines : billJournalLines(bill, db.taxRates, systemAccount(db, companyId, 'ap'))
  // 0 recorded, 1 submitted, 2 approved; a rejected bill is back at step 0.
  const reached = posted ? 3 : bill.status === 'submitted' ? 1 : 0
  const steps = [
    { text: t('Recorded'), who: userName(bill.createdBy), when: timestamp(bill.createdAt) },
    { text: t('Submitted for approval'), who: userName(bill.submittedBy), when: '' },
    { text: t('Approved by an Accountant or Owner'), who: userName(bill.approvedBy), when: '' },
    { text: t('Posted to the ledger and ready to pay'), who: undefined, when: '' },
  ]

  return (
    <>
      <PageHeader
        back={{ to: '/purchases/bills', label: t('Bills') }}
        title={
          <span className="flex flex-wrap items-center gap-2">
            {vendor.name} <span className="font-mono text-sm font-normal text-muted">{bill.vendorRef || bill.number}</span> <StatusBadge status={status} />
          </span>
        }
        subtitle={
          <>
            {bill.number && <span>{bill.number} · </span>}
            <Link to={`/purchases/vendors/${vendor.id}`} className="text-brand hover:underline">
              {t('Vendor details')}
            </Link>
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
            {posted && can('documents.void') && (
              <Button variant="danger" onClick={() => setVoiding(true)}>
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
      <ErrorNotice error={action.error} className="mb-3" />
      {bill.status === 'draft' && bill.rejectionComment && (
        <Notice tone="warn" className="mb-3" title={t('Returned by the approver')}>
          {bill.rejectionComment}
        </Notice>
      )}
      {bill.status === 'submitted' && !can('bills.approve') && (
        <Notice tone="info" className="mb-3">
          {t('Waiting for an Accountant or Owner to approve. It does not affect the books yet.')}
        </Notice>
      )}
      {bill.status === 'void' && (
        <Notice tone="info" className="mb-3" title={t('Voided')}>
          {t('Reason: {reason}. The original journal and its reversal both stay in the books.', { reason: bill.voidReason ?? '' })}
        </Notice>
      )}
      <div className="grid items-start gap-3 xl:grid-cols-2">
        <section aria-label={t('Vendor document')} className="min-w-0 overflow-hidden border border-line-strong bg-surface">
          <div className="flex min-h-80 items-center justify-center bg-[#2a3443] p-4">
            {preview?.mimeType.startsWith('image/') ? (
              <img src={preview.dataUrl} alt={preview.fileName} className="max-h-[70vh] max-w-full rounded-sm bg-white" />
            ) : preview?.mimeType === 'application/pdf' ? (
              <iframe src={preview.dataUrl} title={preview.fileName} className="h-[70vh] w-full rounded-sm bg-white" />
            ) : (
              <p className="max-w-xs text-center text-[#d6dee8]">{t('The vendor document appears here once it is attached.')}</p>
            )}
          </div>
          <div className="p-4">
            <Attachments entityType="bill" entityId={bill.id} canEdit={can('documents.create') && bill.status !== 'void'} />
          </div>
        </section>

        <div className="flex min-w-0 flex-col gap-3">
          {bill.status !== 'void' && (
            <Panel title={t('Approval flow')}>
              <ol className="flex flex-col gap-2">
                {steps.map((s, i) => {
                  const done = i <= reached
                  const next = i === reached + 1
                  return (
                    <li key={s.text} aria-current={next ? 'step' : undefined} className="flex items-center gap-2 text-xs">
                      <span aria-hidden className={cx('flex h-5 w-5 shrink-0 items-center justify-center rounded-xs border-2 text-[10px] font-semibold', done ? 'border-ok bg-ok text-white' : next ? 'border-warn text-warn' : 'border-line-strong text-muted')}>
                        {done ? '✓' : i + 1}
                      </span>
                      <span className={done || next ? '' : 'text-muted'}>
                        <strong>{s.text}</strong>
                        {done && s.who && ` · ${s.who}`} {done && s.when && <span className="num text-muted">{s.when}</span>}
                      </span>
                    </li>
                  )
                })}
              </ol>
            </Panel>
          )}

          <Panel bodyClass="p-0">
            <dl className="grid grid-cols-3 gap-px border-b border-line bg-line">
              <div className="bg-surface px-3 py-2">
                <dt className="text-[11px] text-muted">{t('Bill date')}</dt>
                <dd className="num font-medium">{date(bill.issueDate)}</dd>
              </div>
              <div className="bg-surface px-3 py-2">
                <dt className="text-[11px] text-muted">{t('Due date')}</dt>
                <dd className={cx('num font-medium', status === 'overdue' && 'text-danger')}>{date(bill.dueDate)}</dd>
              </div>
              <div className="bg-surface px-3 py-2">
                <dt className="text-[11px] text-muted">{t('Total')}</dt>
                <dd className="num text-[15px] font-bold">{money(bill.total)}</dd>
              </div>
            </dl>
            <InvoiceLinesTable invoice={bill} />
            <div className="flex flex-wrap justify-between gap-4 p-4">
              <p className="max-w-xs text-xs text-muted">{bill.notes}</p>
              <Totals subtotal={bill.subtotal} tax={bill.taxTotal} total={bill.total} paid={posted || bill.status === 'void' ? bill.amountPaid : undefined} />
            </div>
          </Panel>

          <div className="grid gap-3 md:grid-cols-2">
            <Panel title={t('Checks')}>
              <ul className="flex flex-col gap-1.5 text-xs">
                {checks.map((c) => (
                  <li key={c.text} className={c.ok ? 'text-ok' : 'text-warn'}>
                    {c.ok ? '✓' : '!'} {c.text}
                  </li>
                ))}
              </ul>
            </Panel>
            <Panel
              title={journal ? t('Journal') : t('Journal on approval')}
              actions={
                journal && (
                  <span className="flex gap-2 text-xs">
                    <JournalRef journalId={bill.journalId} />
                    {bill.voidJournalId && <JournalRef journalId={bill.voidJournalId} />}
                  </span>
                )
              }
            >
              <ul className="flex flex-col gap-1 text-xs">
                {entries.map((l, i) => {
                  const account = db.accounts.find((a) => a.id === l.accountId)
                  const isDebit = Number(l.debit ?? 0) > 0
                  return (
                    <li key={i} className={cx('flex justify-between gap-2', !isDebit && 'pl-3')}>
                      <span>
                        <span className="font-mono text-muted">{account?.code}</span> {account?.name}
                      </span>
                      <span className="num">
                        {isDebit ? 'D' : 'K'} {money(toMoney(isDebit ? l.debit! : l.credit!))}
                      </span>
                    </li>
                  )
                })}
              </ul>
            </Panel>
          </div>

          {deciding && (
            <Panel>
              <Field label={t('Comment (required to reject)')}>
                {(fid) => <Textarea id={fid} rows={2} value={comment} onChange={(e) => setComment(e.target.value)} placeholder={t('For example: the price per trip does not match the contract')} />}
              </Field>
              <div className="mt-3 flex flex-wrap justify-end gap-2">
                <Button
                  variant="danger"
                  disabled={action.pending || !comment.trim()}
                  onClick={async () => {
                    const ok = await action.run(async () => {
                      await rejectBill(bill.id, comment)
                      return true
                    })
                    if (ok) {
                      setComment('')
                      toast(t('Bill returned to draft'))
                    }
                  }}
                >
                  {t('Reject and return')}
                </Button>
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
              </div>
            </Panel>
          )}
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
      </div>
      <ReasonDialog
        open={voiding}
        onClose={() => setVoiding(false)}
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
