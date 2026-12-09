import { useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { approveBill, duplicateVendorRef, saveBillDraft, submitBill } from '../../api/invoices'
import { scoped, useApp } from '../../app/useApp'
import { addDays } from '../../domain/dates'
import { useT } from '../../i18n'
import { Button, ErrorNotice, Field, Input, Notice, PageHeader, Panel, Textarea, useAction } from '../../ui/kit'
import { useToast } from '../../ui/toast'
import { ContactSelect } from '../../ui/widgets'
import { ContactModal } from '../contacts/Contacts'
import { blankDocLine, DocLinesEditor, rowsFrom, type LineRow } from '../shared/DocLines'

// UC-11 steps 1-4 (record, attach, submit) and process flow 3.
export function BillForm() {
  const t = useT()
  const navigate = useNavigate()
  const toast = useToast()
  const { id } = useParams()
  const [params] = useSearchParams()
  const { db, companyId, today, can } = useApp()
  const existing = id ? db.bills.find((b) => b.id === id && b.companyId === companyId) : undefined
  const defaultExpense = scoped(db.accounts, companyId).find((a) => a.code === '6-9000' && a.isActive)?.id ?? ''
  const initialVendor = existing?.contactId ?? params.get('vendor') ?? ''
  const terms = (cid: string) => db.contacts.find((c) => c.id === cid)?.paymentTermsDays ?? 14
  const [contactId, setContactId] = useState(initialVendor)
  const [vendorRef, setVendorRef] = useState(existing?.vendorRef ?? '')
  const [issueDate, setIssueDate] = useState(existing?.issueDate ?? today)
  const [dueDate, setDueDate] = useState(existing?.dueDate ?? addDays(today, initialVendor ? terms(initialVendor) : 14))
  const [dueTouched, setDueTouched] = useState(Boolean(existing))
  const [notes, setNotes] = useState(existing?.notes ?? '')
  const [rows, setRows] = useState<LineRow[]>(existing ? rowsFrom(existing.lines) : [blankDocLine(defaultExpense)])
  const [creatingVendor, setCreatingVendor] = useState(false)
  const [savedId, setSavedId] = useState<string | undefined>(existing?.id)
  const [dupConfirmed, setDupConfirmed] = useState(false)
  const action = useAction()

  if (id && (!existing || existing.status !== 'draft')) return <Notice tone="warn">{t('Only draft bills can be edited.')}</Notice>

  const duplicate = contactId && vendorRef ? duplicateVendorRef(db, companyId, contactId, vendorRef, savedId) : undefined
  const pickVendor = (cid: string) => {
    setContactId(cid)
    if (!dueTouched) setDueDate(addDays(issueDate, terms(cid)))
  }
  const approver = can('bills.approve')

  async function save(next: 'draft' | 'submit' | 'approve') {
    const res = await action.run(async () => {
      const bill = await saveBillDraft({ contactId, vendorRef, issueDate, dueDate, notes, lines: rows }, savedId)
      setSavedId(bill.id)
      if (next !== 'draft') await submitBill(bill.id)
      if (next === 'approve') await approveBill(bill.id)
      return bill
    })
    if (res) {
      toast(next === 'draft' ? t('Draft saved') : next === 'submit' ? t('Bill submitted for approval') : t('Bill approved and posted'))
      navigate(`/purchases/bills/${res.id}`)
    }
  }

  const blocked = Boolean(duplicate) && !dupConfirmed
  return (
    <>
      <PageHeader title={existing ? t('Edit draft bill') : t('Record bill')} back={{ to: '/purchases/bills', label: t('Bills') }} />
      {existing?.rejectionComment && (
        <Notice tone="warn" className="mb-4" title={t('Returned by the approver')}>
          {existing.rejectionComment}
        </Notice>
      )}
      <Panel>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-[1fr_200px_170px_170px]">
          <Field label={t('Vendor')} required>
            {(fid) => (
              <div className="flex gap-2">
                <ContactSelect id={fid} kind="vendor" value={contactId} onChange={pickVendor} />
                <Button onClick={() => setCreatingVendor(true)}>{t('New')}</Button>
              </div>
            )}
          </Field>
          <Field label={t("Vendor's bill number")} hint={t('As printed on the vendor document.')}>
            {(fid) => <Input id={fid} value={vendorRef} onChange={(e) => { setVendorRef(e.target.value); setDupConfirmed(false) }} />}
          </Field>
          <Field label={t('Bill date')} required>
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
          <Field label={t('Due date')} required>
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
        {duplicate && (
          <Notice tone="warn" className="mt-3" title={t('Possible duplicate')}>
            <p>{t('This vendor already has a bill with number {ref} ({number}). Check that you are not entering it twice.', { ref: duplicate.vendorRef, number: duplicate.number ?? t('Draft') })}</p>
            <label className="mt-2 flex items-center gap-2">
              <input type="checkbox" checked={dupConfirmed} onChange={(e) => setDupConfirmed(e.target.checked)} />
              {t('It is a different bill; save it anyway')}
            </label>
          </Notice>
        )}
        <div className="mt-5">
          <DocLinesEditor rows={rows} onChange={setRows} accountTypes={['expense', 'asset']} accountLabel={t('Expense or asset account')} defaultAccountId={defaultExpense} />
        </div>
        <Field label={t('Notes')} className="mt-4 max-w-xl">
          {(fid) => <Textarea id={fid} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />}
        </Field>
        <ErrorNotice error={action.error} className="mt-4" />
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <p className="max-w-md text-xs text-muted">{t('A bill affects the books only after an Accountant or Owner approves it. Attach the vendor document from the bill page.')}</p>
          <div className="flex gap-2">
            <Button onClick={() => save('draft')} disabled={action.pending || blocked}>
              {t('Save draft')}
            </Button>
            {approver ? (
              <Button variant="primary" onClick={() => save('approve')} disabled={action.pending || blocked}>
                {t('Save and approve')}
              </Button>
            ) : (
              <Button variant="primary" onClick={() => save('submit')} disabled={action.pending || blocked}>
                {t('Submit for approval')}
              </Button>
            )}
          </div>
        </div>
      </Panel>
      {creatingVendor && <ContactModal kind="vendor" onClose={() => setCreatingVendor(false)} onCreated={(c) => pickVendor(c.id)} />}
    </>
  )
}
