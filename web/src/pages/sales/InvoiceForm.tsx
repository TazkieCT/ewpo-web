import { useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { issueInvoice, saveInvoiceDraft } from '../../api/invoices'
import { scoped, useApp } from '../../app/useApp'
import { addDays } from '../../domain/dates'
import { useT } from '../../i18n'
import { Button, ErrorNotice, Field, Input, Notice, PageHeader, Panel, Textarea, useAction } from '../../ui/kit'
import { useToast } from '../../ui/toast'
import { ContactSelect } from '../../ui/widgets'
import { ContactModal } from '../contacts/Contacts'
import { blankDocLine, DocLinesEditor, rowsFrom, type LineRow } from '../shared/DocLines'

// UC-08 steps 1-6: customer, terms and due date, lines, totals, then Save as
// Draft or Approve and Send.
export function InvoiceForm() {
  const t = useT()
  const navigate = useNavigate()
  const toast = useToast()
  const { id } = useParams()
  const [params] = useSearchParams()
  const { db, companyId, today } = useApp()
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

  return (
    <>
      <PageHeader title={existing ? t('Edit draft invoice') : t('New invoice')} back={{ to: '/sales/invoices', label: t('Invoices') }} />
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
        <div className="mt-5">
          <DocLinesEditor rows={rows} onChange={setRows} accountTypes={['revenue']} accountLabel={t('Revenue account')} defaultAccountId={defaultRevenue} />
        </div>
        <Field label={t('Notes for the customer')} className="mt-4 max-w-xl">
          {(fid) => <Textarea id={fid} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t('Payment instructions, bank account, thank-you note')} />}
        </Field>
        <ErrorNotice error={action.error} className="mt-4" />
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <p className="max-w-md text-xs text-muted">{t('Approve and send numbers the invoice, posts it to the books (receivable and revenue) and emails the PDF. A draft does not affect the books.')}</p>
          <div className="flex gap-2">
            <Button onClick={() => save(false)} disabled={action.pending}>
              {t('Save draft')}
            </Button>
            <Button variant="primary" onClick={() => save(true)} disabled={action.pending}>
              {t('Approve and send')}
            </Button>
          </div>
        </div>
      </Panel>
      {creatingCustomer && <ContactModal kind="customer" onClose={() => setCreatingCustomer(false)} onCreated={(c) => pickCustomer(c.id)} />}
    </>
  )
}
