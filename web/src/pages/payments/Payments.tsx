import Decimal from 'decimal.js'
import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { payVendor, receivePayment, voidPayment } from '../../api/payments'
import { scoped, useApp } from '../../app/useApp'
import { balanceDue, isOverdue } from '../../domain/documents'
import { D, money as toMoney, sum } from '../../domain/money'
import type { PaymentMethod } from '../../domain/types'
import { useT } from '../../i18n'
import { Button, cx, Dl, EmptyState, ErrorNotice, Field, Input, LinkButton, MoneyInput, MoneyText, Notice, PageHeader, Panel, ReasonDialog, Select, StatusBadge, table, useAction } from '../../ui/kit'
import { useToast } from '../../ui/toast'
import { Attachments, ContactSelect, JournalRef } from '../../ui/widgets'

const METHOD_LABEL: Record<PaymentMethod, string> = { bank_transfer: 'Bank transfer', cash: 'Cash', card: 'Card', other: 'Other' }

function paths(direction: 'in' | 'out') {
  return direction === 'in'
    ? { base: '/sales/payments', docs: '/sales/invoices', contact: '/sales/customers' }
    : { base: '/purchases/payments', docs: '/purchases/bills', contact: '/purchases/vendors' }
}

export function PaymentList({ direction }: { direction: 'in' | 'out' }) {
  const t = useT()
  const { db, companyId, can, date, money, today } = useApp()
  const p = paths(direction)
  const [status, setStatus] = useState<'' | 'posted' | 'void'>('')
  const [query, setQuery] = useState('')
  const contact = (id: string) => db.contacts.find((c) => c.id === id)?.name ?? ''
  const bank = (id: string) => db.bankAccounts.find((b) => b.id === id)?.name ?? ''
  const all = scoped(db.payments, companyId)
    .filter((x) => x.direction === direction)
    .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate) || b.number.localeCompare(a.number))
  const q = query.trim().toLowerCase()
  const payments = all.filter((x) => (!status || x.status === status) && (!q || `${x.number} ${contact(x.contactId)} ${x.reference}`.toLowerCase().includes(q)))
  const posted = all.filter((x) => x.status === 'posted')
  const thisMonth = posted.filter((x) => x.paymentDate.slice(0, 7) === today.slice(0, 7))
  const total = (list: typeof all) => money(sum(list.map((x) => x.amount)))
  return (
    <>
      <PageHeader
        title={direction === 'in' ? t('Payments received') : t('Payments made')}
        actions={
          can('payments.create') && (
            <LinkButton to={`${p.base}/new`} variant="primary">
              {direction === 'in' ? t('Receive payment') : t('Pay vendor')}
            </LinkButton>
          )
        }
      />
      <div className="mb-3 grid gap-3 sm:grid-cols-3">
        {[
          { label: t('This month'), value: total(thisMonth) },
          { label: t('All time'), value: total(posted) },
          { label: t('Payments recorded'), value: String(posted.length) },
        ].map((x) => (
          <div key={x.label} className="border border-line-strong bg-surface px-3.5 py-2.5">
            <p className="text-[11px] font-bold tracking-[0.05em] text-muted uppercase">{x.label}</p>
            <p className="num text-lg font-semibold">{x.value}</p>
          </div>
        ))}
      </div>
      <Panel bodyClass="p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2">
          <div role="group" aria-label={t('Status')} className="flex gap-1">
            {([['', 'All'], ['posted', 'Posted'], ['void', 'Voided']] as const).map(([key, label]) => (
              <button key={key} type="button" aria-pressed={status === key} onClick={() => setStatus(key)} className={cx('h-7 rounded-xs border px-2.5 text-xs font-semibold', status === key ? 'border-brand bg-brand-soft text-brand shadow-[inset_0_-2px_0_var(--color-brand)]' : 'border-line-strong hover:bg-canvas')}>
                {t(label)} <span className="num">{all.filter((x) => !key || x.status === key).length}</span>
              </button>
            ))}
          </div>
          <Input className="h-8 max-w-64" placeholder={t('Search number, name or reference')} aria-label={t('Search number, name or reference')} value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        {payments.length === 0 ? (
          <EmptyState
            title={all.length ? t('No matches.') : t('No payments yet.')}
            body={all.length ? undefined : direction === 'in' ? t('Record money received from a customer against their open invoices.') : t('Record money paid to a vendor against their approved bills.')}
          />
        ) : (
          <div className={table.wrap}>
            <table className={table.table}>
              <thead>
                <tr>
                  <th className={table.th}>{t('Date')}</th>
                  <th className={table.th}>{t('Number')}</th>
                  <th className={table.th}>{direction === 'in' ? t('Customer') : t('Vendor')}</th>
                  <th className={table.th}>{direction === 'in' ? t('Deposited to') : t('Paid from')}</th>
                  <th className={table.thNum}>{t('Amount')}</th>
                  <th className={table.th}>{t('Status')}</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((x) => (
                  <tr key={x.id} className={table.row}>
                    <td className={cx(table.td, 'num')}>{date(x.paymentDate)}</td>
                    <td className={table.td}>
                      <Link to={`${p.base}/${x.id}`} className="font-medium text-brand hover:underline">
                        {x.number}
                      </Link>
                    </td>
                    <td className={table.td}>{contact(x.contactId)}</td>
                    <td className={cx(table.td, 'text-muted')}>{bank(x.bankAccountId)}</td>
                    <td className={table.tdNum}>
                      <MoneyText value={x.amount} />
                    </td>
                    <td className={table.td}>
                      <StatusBadge status={x.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  )
}

// UC-09 (customer payment) and UC-12 (pay vendor), sequence diagram 9.
export function PaymentForm({ direction }: { direction: 'in' | 'out' }) {
  const t = useT()
  const navigate = useNavigate()
  const toast = useToast()
  const [params] = useSearchParams()
  const { db, companyId, today, date, money } = useApp()
  const p = paths(direction)
  const kind = direction === 'in' ? 'customer' : 'vendor'
  const banks = scoped(db.bankAccounts, companyId).filter((b) => b.isActive)
  const preDoc = params.get(direction === 'in' ? 'invoice' : 'bill')
  const [contactId, setContactId] = useState(params.get(kind) ?? '')
  const [paymentDate, setPaymentDate] = useState(today)
  const [bankAccountId, setBankAccountId] = useState(banks.find((b) => db.accounts.find((a) => a.id === b.accountId)?.subtype === 'bank')?.id ?? banks[0]?.id ?? '')
  const [method, setMethod] = useState<PaymentMethod>('bank_transfer')
  const [reference, setReference] = useState('')
  const [memo, setMemo] = useState('')
  const openDocs = (cid: string) =>
    (direction === 'in'
      ? scoped(db.invoices, companyId).filter((i) => i.contactId === cid && (i.status === 'sent' || i.status === 'partially_paid'))
      : scoped(db.bills, companyId).filter((b) => b.contactId === cid && (b.status === 'approved' || b.status === 'partially_paid'))
    ).sort((a, b) => a.dueDate.localeCompare(b.dueDate))
  const initialAlloc = () => {
    const out: Record<string, string> = {}
    if (preDoc) {
      const d = openDocs(params.get(kind) ?? '').find((x) => x.id === preDoc)
      if (d) out[d.id] = toMoney(balanceDue(d))
    }
    return out
  }
  const [alloc, setAlloc] = useState<Record<string, string>>(initialAlloc)
  const [amount, setAmount] = useState(() => Object.values(initialAlloc())[0] ?? '')
  const [deposit, setDeposit] = useState(false)
  const action = useAction()

  const docs = contactId ? openDocs(contactId) : []
  const applied = sum(Object.entries(alloc).filter(([id]) => docs.some((d) => d.id === id)).map(([, v]) => v || '0'))
  const amt = D(amount)
  const excess = amt.minus(applied)
  const pickContact = (cid: string) => {
    setContactId(cid)
    setAlloc({})
    setDeposit(false)
  }
  // Fill allocations oldest due date first (the usual way a payment is applied).
  const autoApply = (total: Decimal) => {
    let left = total
    const out: Record<string, string> = {}
    for (const d of docs) {
      if (left.lessThanOrEqualTo(0)) break
      const take = Decimal.min(left, balanceDue(d))
      out[d.id] = toMoney(take)
      left = left.minus(take)
    }
    setAlloc(out)
  }

  async function submit() {
    const input = {
      contactId,
      paymentDate,
      amount,
      method,
      bankAccountId,
      reference,
      memo,
      allocations: Object.entries(alloc).filter(([id]) => docs.some((d) => d.id === id)).map(([documentId, value]) => ({ documentId, amount: value || '0' })),
      recordExcessAsDeposit: deposit,
    }
    const res = await action.run(() => (direction === 'in' ? receivePayment(input) : payVendor(input)))
    if (res) {
      toast(t('Payment {number} recorded', { number: res.number }))
      navigate(`${p.base}/${res.id}`)
    }
  }

  const canSubmit = contactId && bankAccountId && amt.greaterThan(0) && (direction === 'out' ? excess.isZero() && !applied.isZero() : excess.isZero() || (excess.greaterThan(0) && deposit)) && !excess.isNegative()

  const contactName = db.contacts.find((c) => c.id === contactId)?.name
  const bankAccount = banks.find((b) => b.id === bankAccountId)
  const account = (id?: string) => db.accounts.find((a) => a.id === id)
  const systemAccountOf = (key: string) => db.accounts.find((a) => a.companyId === companyId && a.systemKey === key)
  // The journal this payment will post (docs/01 section 8).
  const cashSide = account(bankAccount?.accountId)
  const entries =
    direction === 'in'
      ? [
          { account: cashSide, side: 'D', value: amt },
          { account: systemAccountOf('ar'), side: 'K', value: applied },
          { account: systemAccountOf('customer_deposits'), side: 'K', value: excess.greaterThan(0) ? excess : D('0') },
        ]
      : [
          { account: systemAccountOf('ap'), side: 'D', value: applied },
          { account: cashSide, side: 'K', value: amt },
        ]
  let blockReason = ''
  if (!contactId) blockReason = direction === 'in' ? t('Choose customer') : t('Choose vendor')
  else if (!amt.greaterThan(0)) blockReason = t('Enter the amount.')
  else if (excess.isNegative()) blockReason = t('You applied more than the payment amount. Lower the applied amounts or raise the payment.')
  else if (!canSubmit) blockReason = direction === 'in' ? t('Apply the remainder or record it as a customer deposit.') : t('Vendor payments must be fully applied to bills. Overpayments are not supported.')

  return (
    <>
      <PageHeader
        title={direction === 'in' ? t('Receive payment') : t('Pay vendor')}
        subtitle={direction === 'in' ? t('Record money from a customer and apply it to one or more invoices.') : t('Record money paid to a vendor and apply it to approved bills.')}
        back={{ to: p.base, label: direction === 'in' ? t('Payments received') : t('Payments made') }}
      />
      <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex min-w-0 flex-col gap-3">
          <Panel>
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          <Field label={direction === 'in' ? t('Customer') : t('Vendor')} required className="lg:col-span-1">
            {(id) => <ContactSelect id={id} kind={kind} value={contactId} onChange={pickContact} />}
          </Field>
          <Field label={t('Payment date')} required>
            {(id) => <Input id={id} type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} />}
          </Field>
          <Field label={t('Amount')} required>
            {(id) => (
              <MoneyInput
                id={id}
                value={amount}
                onChange={(v) => {
                  setAmount(v)
                  if (Object.keys(alloc).length === 0 || applied.equals(amt)) autoApply(D(v))
                }}
              />
            )}
          </Field>
          <Field label={direction === 'in' ? t('Deposited to') : t('Paid from')} required>
            {(id) => (
              <Select id={id} value={bankAccountId} onChange={(e) => setBankAccountId(e.target.value)}>
                {banks.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={t('Method')}>
            {(id) => (
              <Select id={id} value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
                {(Object.keys(METHOD_LABEL) as PaymentMethod[]).map((m) => (
                  <option key={m} value={m}>
                    {t(METHOD_LABEL[m])}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={t('Reference')} hint={t('Transfer number, cheque number')}>
            {(id) => <Input id={id} value={reference} onChange={(e) => setReference(e.target.value)} />}
          </Field>
          <Field label={t('Memo')}>{(id) => <Input id={id} value={memo} onChange={(e) => setMemo(e.target.value)} />}</Field>
        </div>

          </Panel>
          <Panel
            title={contactName ? `${direction === 'in' ? t('Apply to open invoices') : t('Apply to approved bills')} · ${contactName}` : direction === 'in' ? t('Apply to open invoices') : t('Apply to approved bills')}
            actions={
              docs.length > 0 && (
                <span className="flex gap-1.5">
                  <Button size="sm" disabled={!amt.greaterThan(0)} onClick={() => autoApply(amt)}>
                    {t('Apply oldest first')}
                  </Button>
                  <Button size="sm" onClick={() => setAlloc({})}>
                    {t('Clear')}
                  </Button>
                </span>
              )
            }
            bodyClass="p-0"
          >
        {!contactId ? (
          <p className="px-4 py-6 text-muted">{direction === 'in' ? t('Choose a customer to see their open invoices.') : t('Choose a vendor to see their approved bills.')}</p>
        ) : docs.length === 0 ? (
          <Notice tone="info" className="m-3">
            {direction === 'in'
              ? t('This customer has no open invoices. Any amount you record will be held as a customer deposit.')
              : t('This vendor has no approved bills to pay. Bills must be approved before they can be paid.')}
          </Notice>
        ) : (
          <div className={table.wrap}>
            <table className={table.table}>
              <thead>
                <tr>
                  <th className={table.th}>{t('Number')}</th>
                  <th className={table.th}>{t('Due')}</th>
                  <th className={table.thNum}>{t('Total')}</th>
                  <th className={table.thNum}>{t('Balance due')}</th>
                  <th className={cx(table.thNum, 'w-44')}>{t('Apply')}</th>
                </tr>
              </thead>
              <tbody>
                {docs.map((d) => {
                  const over = D(alloc[d.id]).greaterThan(balanceDue(d))
                  return (
                    <tr key={d.id}>
                      <td className={table.td}>
                        <Link to={`${p.docs}/${d.id}`} className="text-brand hover:underline" target="_blank">
                          {d.number}
                        </Link>
                      </td>
                      <td className={cx(table.td, 'num', isOverdue(d, today) && 'text-danger')}>{date(d.dueDate)}</td>
                      <td className={table.tdNum}>
                        <MoneyText value={d.total} />
                      </td>
                      <td className={table.tdNum}>
                        <MoneyText value={balanceDue(d)} />
                      </td>
                      <td className="border-b border-line px-2 py-1.5">
                        <MoneyInput aria-label={t('Apply to {number}', { number: d.number ?? '' })} aria-invalid={over} value={alloc[d.id] ?? ''} onChange={(v) => setAlloc({ ...alloc, [d.id]: v })} />
                        {over && <p className="mt-0.5 text-right text-xs text-danger">{t('More than the balance')}</p>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

          </Panel>
        </div>

        <aside className="flex min-w-0 flex-col gap-3">
          <Panel title={t('Summary')}>
            <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5">
              <dt className="text-muted">{t('Payment amount')}</dt>
              <dd className="text-right">
                <MoneyText value={amt} />
              </dd>
              <dt className="text-muted">{t('Applied')}</dt>
              <dd className="text-right">
                <MoneyText value={applied} />
              </dd>
              <dt className="border-t border-line pt-1.5 font-semibold">{excess.isNegative() ? t('Over-applied') : t('Not applied')}</dt>
              <dd className={cx('border-t border-line pt-1.5 text-right', excess.isZero() ? 'text-ok' : 'text-warn')}>
                <MoneyText value={excess.abs()} strong />
              </dd>
            </dl>
            {excess.greaterThan(0) && direction === 'in' && (
              <Notice tone="warn" className="mt-3" title={t('{amount} is not applied to any invoice', { amount: money(excess) })}>
                <label className="mt-1 flex items-start gap-2 text-xs">
                  <input type="checkbox" className="mt-0.5" checked={deposit} onChange={(e) => setDeposit(e.target.checked)} />
                  {t('Record it as a customer deposit (held as a liability until used)')}
                </label>
              </Notice>
            )}
          </Panel>
          <Panel title={t('Journal to be posted')}>
            {!amt.greaterThan(0) ? (
              <p className="text-xs text-muted">{t('Enter an amount to see the journal.')}</p>
            ) : (
              <ul className="flex flex-col gap-1 text-xs">
                {entries
                  .filter((e) => e.value.greaterThan(0))
                  .map((e) => (
                    <li key={e.account?.id} className={cx('flex justify-between gap-2', e.side === 'K' && 'pl-3')}>
                      <span>
                        <span className="font-mono text-muted">{e.account?.code}</span> {e.account?.name}
                      </span>
                      <span className="num">
                        {e.side} {money(e.value)}
                      </span>
                    </li>
                  ))}
              </ul>
            )}
          </Panel>
          <ErrorNotice error={action.error} />
          <Button variant="primary" className="h-10" disabled={!canSubmit || action.pending} onClick={submit}>
            {t('Record payment')}
          </Button>
          {blockReason && <p className="text-xs text-muted">{blockReason}</p>}
        </aside>
      </div>
    </>
  )
}

export function PaymentDetail() {
  const t = useT()
  const toast = useToast()
  const { id } = useParams()
  const { db, companyId, can, date } = useApp()
  const [voiding, setVoiding] = useState(false)
  const payment = db.payments.find((x) => x.id === id && x.companyId === companyId)
  if (!payment) return <Notice tone="warn">{t('Payment not found.')}</Notice>
  const p = paths(payment.direction)
  const contact = db.contacts.find((c) => c.id === payment.contactId)!
  const bank = db.bankAccounts.find((b) => b.id === payment.bankAccountId)
  return (
    <>
      <PageHeader
        back={{ to: p.base, label: payment.direction === 'in' ? t('Payments received') : t('Payments made') }}
        title={
          <span className="flex items-center gap-3">
            {payment.number} <StatusBadge status={payment.status} />
          </span>
        }
        subtitle={
          <Link to={`${p.contact}/${contact.id}`} className="hover:text-brand hover:underline">
            {contact.name}
          </Link>
        }
        actions={
          payment.status === 'posted' &&
          can('payments.void') && (
            <Button variant="danger" onClick={() => setVoiding(true)}>
              {t('Void payment')}
            </Button>
          )
        }
      />
      {payment.status === 'void' && (
        <Notice tone="info" className="mb-4" title={t('Voided')}>
          {t('Reason: {reason}. The amounts went back onto the documents below.', { reason: payment.voidReason ?? '' })}
        </Notice>
      )}
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <Panel title={t('Applied to')} bodyClass="p-0">
          {payment.allocations.length === 0 ? (
            <p className="px-4 py-4 text-sm text-muted">{t('Not applied to any document.')}</p>
          ) : (
            <div className={table.wrap}>
              <table className={table.table}>
                <tbody>
                  {payment.allocations.map((a) => {
                    const doc = a.invoiceId ? db.invoices.find((i) => i.id === a.invoiceId) : db.bills.find((b) => b.id === a.billId)
                    return (
                      <tr key={(a.invoiceId ?? a.billId)!}>
                        <td className={table.td}>
                          <Link to={`${p.docs}/${doc?.id}`} className="text-brand hover:underline">
                            {doc?.number}
                          </Link>
                        </td>
                        <td className={table.tdNum}>
                          <MoneyText value={a.amount} />
                        </td>
                      </tr>
                    )
                  })}
                  {!D(payment.depositAmount).isZero() && (
                    <tr>
                      <td className={table.td}>{t('Customer deposit')}</td>
                      <td className={table.tdNum}>
                        <MoneyText value={payment.depositAmount} />
                      </td>
                    </tr>
                  )}
                </tbody>
                <tfoot>
                  <tr className="font-semibold">
                    <td className="px-3 py-2">{t('Total')}</td>
                    <td className="px-3 py-2 text-right">
                      <MoneyText value={payment.amount} />
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </Panel>
        <div className="flex flex-col gap-4">
          <Panel title={t('Details')}>
            <Dl
              items={[
                [t('Payment date'), date(payment.paymentDate)],
                [payment.direction === 'in' ? t('Deposited to') : t('Paid from'), bank?.name],
                [t('Method'), t(METHOD_LABEL[payment.method])],
                [t('Reference'), payment.reference],
                [t('Memo'), payment.memo],
                [t('Journal'), <JournalRef key="j" journalId={payment.journalId} />],
                ...(payment.voidJournalId ? ([[t('Void journal'), <JournalRef key="vj" journalId={payment.voidJournalId} />]] as Array<[string, React.ReactNode]>) : []),
              ]}
            />
          </Panel>
          <Panel title={t('Attachments')}>
            <Attachments entityType="payment" entityId={payment.id} canEdit={can('documents.create')} />
          </Panel>
        </div>
      </div>
      <ReasonDialog
        open={voiding}
        onClose={() => setVoiding(false)}
        title={t('Void payment {number}', { number: payment.number })}
        description={t('Voiding reverses the payment journal and puts the amounts back on the documents it paid.')}
        label={t('Reason')}
        confirmLabel={t('Void payment')}
        onConfirm={async (reason) => {
          await voidPayment(payment.id, reason)
          toast(t('Payment voided'))
        }}
      />
    </>
  )
}
