import { useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { approveBill, duplicateVendorRef, saveBillDraft, submitBill, systemAccount } from '../../api/invoices'
import { scoped, useApp } from '../../app/useApp'
import { addDays } from '../../domain/dates'
import { balanceDue, billJournalLines, documentTotals } from '../../domain/documents'
import { D, money as toMoney } from '../../domain/money'
import type { Bill } from '../../domain/types'
import { useT } from '../../i18n'
import { Button, cx, Dl, ErrorNotice, Field, Input, LinkButton, Notice, PageHeader, Panel, Textarea, useAction } from '../../ui/kit'
import { useToast } from '../../ui/toast'
import { ContactSelect } from '../../ui/widgets'
import { ContactModal } from '../contacts/Contacts'
import { asDocLines, blankDocLine, DocLinesEditor, rowsFrom, type LineRow } from '../shared/DocLines'

// UC-11 steps 1-4 (record, attach, submit) and process flow 3.
export function BillForm() {
  const t = useT()
  const navigate = useNavigate()
  const toast = useToast()
  const { id } = useParams()
  const [params] = useSearchParams()
  const { db, companyId, today, can, money } = useApp()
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

  const vendor = db.contacts.find((c) => c.id === contactId)
  const lines = asDocLines(rows).filter((l) => l.accountId && !D(l.unitPrice).isZero())
  const totals = documentTotals(lines, db.taxRates)
  const preview = lines.length ? billJournalLines({ contactId, vendorRef, lines, total: totals.total } as Bill, db.taxRates, systemAccount(db, companyId, 'ap')) : []
  const owed = scoped(db.bills, companyId)
    .filter((b) => b.contactId === contactId && (b.status === 'approved' || b.status === 'partially_paid'))
    .reduce((acc, b) => acc.plus(balanceDue(b)), D('0'))
  const period = db.periods.find((x) => x.companyId === companyId && x.startDate <= issueDate && x.endDate >= issueDate)
  const checks = [
    { ok: Boolean(contactId), text: contactId ? t('A vendor is chosen') : t('Choose vendor') },
    { ok: !duplicate, text: duplicate ? t('Possible duplicate') : t('The vendor bill number is not used twice') },
    { ok: lines.length > 0, text: lines.length > 0 ? t('Lines have a price and an account') : t('Add at least one line.') },
    { ok: period?.status === 'open', text: period?.status === 'open' ? t('The period of the bill date is open') : t('The bill date is not in an open period') },
  ]

  return (
    <>
      <PageHeader title={existing ? t('Edit draft bill') : t('Record bill')} back={{ to: '/purchases/bills', label: t('Bills') }} />
      {existing?.rejectionComment && (
        <Notice tone="warn" className="mb-4" title={t('Returned by the approver')}>
          {existing.rejectionComment}
        </Notice>
      )}
      <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1fr)_250px]">
        <div className="flex min-w-0 flex-col gap-3">
          <Panel>
        <div className="grid gap-3 md:grid-cols-2">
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
          </Panel>
          <Panel>
            <DocLinesEditor compact rows={rows} onChange={setRows} accountTypes={['expense', 'asset']} accountLabel={t('Expense or asset account')} defaultAccountId={defaultExpense} />
            <Field label={t('Notes')} className="mt-4 max-w-xl">
              {(fid) => <Textarea id={fid} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />}
            </Field>
          </Panel>
        </div>
        <aside className="flex min-w-0 flex-col gap-3">
          {vendor && (
            <Panel title={vendor.name}>
              <Dl
                items={[
                  ['NPWP', vendor.taxId],
                  [t('Email'), vendor.email],
                  [t('Terms'), t('{days} days', { days: vendor.paymentTermsDays })],
                  [t('You owe'), <span key="o" className="num">{money(owed)}</span>],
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
        <p className="max-w-md text-xs text-muted">{t('A bill affects the books only after an Accountant or Owner approves it. Attach the vendor document from the bill page.')}</p>
        <div className="flex gap-2">
          <LinkButton to="/purchases/bills">{t('Cancel')}</LinkButton>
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
      {creatingVendor && <ContactModal kind="vendor" onClose={() => setCreatingVendor(false)} onCreated={(c) => pickVendor(c.id)} />}
    </>
  )
}
