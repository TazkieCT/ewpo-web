import { useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { issueInvoice, saveInvoiceDraft, systemAccount } from '../../api/invoices'
import { scoped, useApp } from '../../app/useApp'
import { addDays } from '../../domain/dates'
import { balanceDue, documentTotals, invoiceJournalLines, isOverdue } from '../../domain/documents'
import { D, money as toMoney } from '../../domain/money'
import type { Invoice } from '../../domain/types'
import { useT } from '../../i18n'
import { Button, cx, Dl, ErrorNotice, Field, Input, LinkButton, Notice, PageHeader, Panel, Textarea, useAction } from '../../ui/kit'
import { useToast } from '../../ui/toast'
import { ContactSelect } from '../../ui/widgets'
import { ContactModal } from '../contacts/Contacts'
import { asDocLines, blankDocLine, DocLinesEditor, rowsFrom, type LineRow } from '../shared/DocLines'

// UC-08 steps 1-6: customer, terms and due date, lines, totals, then Save as
// Draft or Approve and Send.
export function InvoiceForm() {
  const t = useT()
  const navigate = useNavigate()
  const toast = useToast()
  const { id } = useParams()
  const [params] = useSearchParams()
  const { db, companyId, today, money } = useApp()
  const existing = id ? db.invoices.find((i) => i.id === id && i.companyId === companyId) : undefined
  const defaultRevenue = scoped(db.accounts, companyId).find((a) => a.subtype === 'revenue' && a.isActive)?.id ?? ''
  const initialCustomer = existing?.contactId ?? params.get('customer') ?? ''
  const terms = (cid: string) => db.contacts.find((c) => c.id === cid)?.paymentTermsDays ?? 30
  const [contactId, setContactId] = useState(initialCustomer)
  const [issueDate, setIssueDate] = useState(existing?.issueDate ?? today)
  const [dueDate, setDueDate] = useState(existing?.dueDate ?? addDays(today, initialCustomer ? terms(initialCustomer) : 30))
  const [dueTouched, setDueTouched] = useState(Boolean(existing))
  const [notes, setNotes] = useState(existing?.notes ?? '')
  const [rows, setRows] = useState<LineRow[]>(existing ? rowsFrom(existing.lines) : [blankDocLine(defaultRevenue)])
  const [creatingCustomer, setCreatingCustomer] = useState(false)
  const [savedId, setSavedId] = useState<string | undefined>(existing?.id)
  const action = useAction()

  if (id && (!existing || existing.status !== 'draft')) return <Notice tone="warn">{t('Only draft invoices can be edited.')}</Notice>

  const customer = db.contacts.find((c) => c.id === contactId)
  const pickCustomer = (cid: string) => {
    setContactId(cid)
    if (!dueTouched) setDueDate(addDays(issueDate, terms(cid)))
  }
  const input = () => ({ contactId, issueDate, dueDate, notes, lines: rows })

  async function save(issue: boolean) {
    const res = await action.run(async () => {
      const draft = await saveInvoiceDraft(input(), savedId)
      setSavedId(draft.id)
      return issue ? issueInvoice(draft.id) : draft
    })
    if (res) {
      if (!issue) toast(t('Draft saved'))
      else if (res.sendStatus === 'sent') toast(t('Invoice {number} issued and emailed', { number: res.number ?? '' }))
      else toast(t('Invoice {number} issued, but the email failed', { number: res.number ?? '' }))
      navigate(`/sales/invoices/${res.id}`)
    }
  }

  // What the books will receive when this is approved, from the lines so far.
  const lines = asDocLines(rows).filter((l) => l.accountId && !D(l.unitPrice).isZero())
  const totals = documentTotals(lines, db.taxRates)
  const preview = lines.length
    ? invoiceJournalLines({ contactId, lines, total: totals.total } as Invoice, db.taxRates, systemAccount(db, companyId, 'ar'))
    : []
  const openInvoices = scoped(db.invoices, companyId).filter((i) => i.contactId === contactId && (i.status === 'sent' || i.status === 'partially_paid'))
  const owed = openInvoices.reduce((acc, i) => acc.plus(balanceDue(i)), D('0'))
  const late = openInvoices.filter((i) => isOverdue(i, today))
  const period = db.periods.find((x) => x.companyId === companyId && x.startDate <= issueDate && x.endDate >= issueDate)
  const checks: Array<{ ok: boolean; text: string }> = [
    ...(customer ? [{ ok: Boolean(customer.email), text: customer.email ? t('The customer has an email address') : t('This customer has no email address, so the invoice cannot be emailed.') }] : [{ ok: false, text: t('Choose customer') }]),
    { ok: lines.length > 0, text: lines.length > 0 ? t('Lines have a price and an account') : t('Add at least one line.') },
    { ok: period?.status === 'open', text: period?.status === 'open' ? t('The period of the invoice date is open') : t('The invoice date is not in an open period') },
    ...(late.length ? [{ ok: false, text: t('The customer has {count} overdue invoices', { count: late.length }) }] : []),
  ]

  return (
    <>
      <PageHeader title={existing ? t('Edit draft invoice') : t('New invoice')} back={{ to: '/sales/invoices', label: t('Invoices') }} />
      <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1fr)_250px]">
        <div className="flex min-w-0 flex-col gap-3">
          <Panel>
        <div className="grid gap-4 md:grid-cols-[1fr_180px_180px]">
          <Field label={t('Customer')} required hint={customer && !customer.email ? t('This customer has no email address, so the invoice cannot be emailed.') : undefined}>
            {(fid) => (
              <div className="flex gap-2">
                <ContactSelect id={fid} kind="customer" value={contactId} onChange={pickCustomer} />
                <Button onClick={() => setCreatingCustomer(true)}>{t('New')}</Button>
              </div>
            )}
          </Field>
          <Field label={t('Invoice date')} required>
            {(fid) => (
              <Input
                id={fid}
                type="date"
                value={issueDate}
                onChange={(e) => {
                  setIssueDate(e.target.value)
                  if (!dueTouched && e.target.value) setDueDate(addDays(e.target.value, terms(contactId)))
                }}
              />
            )}
          </Field>
          <Field label={t('Due date')} required hint={customer && !dueTouched ? t('{days}-day terms', { days: customer.paymentTermsDays }) : undefined}>
            {(fid) => (
              <Input
                id={fid}
                type="date"
                value={dueDate}
                onChange={(e) => {
                  setDueDate(e.target.value)
                  setDueTouched(true)
                }}
              />
            )}
          </Field>
        </div>
          </Panel>
          <Panel>
            <DocLinesEditor compact rows={rows} onChange={setRows} accountTypes={['revenue']} accountLabel={t('Revenue account')} defaultAccountId={defaultRevenue} />
            <Field label={t('Notes for the customer')} className="mt-4 max-w-xl">
              {(fid) => <Textarea id={fid} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t('Payment instructions, bank account, thank-you note')} />}
            </Field>
          </Panel>
        </div>
        <aside className="flex min-w-0 flex-col gap-3">
          {customer && (
            <Panel title={customer.name}>
              <Dl
                items={[
                  ['NPWP', customer.taxId],
                  [t('Email'), customer.email],
                  [t('Terms'), t('{days} days', { days: customer.paymentTermsDays })],
                  [t('Open receivable'), <span key="o" className="num">{money(owed)}</span>],
                ]}
              />
            </Panel>
          )}
          <Panel title={t('Journal on approval')}>
            {preview.length === 0 ? (
              <p className="text-xs text-muted">{t('Fill in a line to see the journal.')}</p>
            ) : (
              <ul className="flex flex-col gap-1 text-xs">
                {preview.map((l, i) => {
                  const account = db.accounts.find((x) => x.id === l.accountId)
                  return (
                    <li key={i} className={cx('flex justify-between gap-2', l.credit && 'pl-3')}>
                      <span>
                        <span className="font-mono text-muted">{account?.code}</span> {account?.name}
                      </span>
                      <span className="num">
                        {l.debit ? 'D' : 'K'} {money(toMoney(l.debit ?? l.credit ?? '0'))}
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </Panel>
          <Panel title={t('Checks')}>
            <ul className="flex flex-col gap-1.5 text-xs">
              {checks.map((c) => (
                <li key={c.text} className={c.ok ? 'text-ok' : 'text-warn'}>
                  {c.ok ? '✓' : '!'} {c.text}
                </li>
              ))}
            </ul>
          </Panel>
        </aside>
      </div>
      <ErrorNotice error={action.error} className="mt-3" />
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface px-3.5 py-2.5">
        <p className="max-w-md text-xs text-muted">{t('Approve and send numbers the invoice, posts it to the books (receivable and revenue) and emails the PDF. A draft does not affect the books.')}</p>
        <div className="flex gap-2">
          <LinkButton to="/sales/invoices">{t('Cancel')}</LinkButton>
          <Button onClick={() => save(false)} disabled={action.pending}>
            {t('Save draft')}
          </Button>
          <Button variant="primary" onClick={() => save(true)} disabled={action.pending}>
            {t('Approve and send')}
          </Button>
        </div>
      </div>
      {creatingCustomer && <ContactModal kind="customer" onClose={() => setCreatingCustomer(false)} onCreated={(c) => pickCustomer(c.id)} />}
    </>
  )
}
