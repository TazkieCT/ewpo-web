import Decimal from 'decimal.js'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { createContact, setContactActive, updateContact, type ContactInput } from '../../api/contacts'
import { scoped, useApp } from '../../app/useApp'
import { balanceDue, displayStatus, isOverdue } from '../../domain/documents'
import type { Contact } from '../../domain/types'
import { useT } from '../../i18n'
import { Button, cx, Dl, EmptyState, ErrorNotice, Field, fieldErrors, Input, LinkButton, Modal, MoneyText, Notice, PageHeader, Panel, StatusBadge, table, Textarea, useAction } from '../../ui/kit'
import { useToast } from '../../ui/toast'

function base(kind: Contact['kind']) {
  return kind === 'customer' ? '/sales/customers' : '/purchases/vendors'
}

export function ContactsPage({ kind }: { kind: Contact['kind'] }) {
  const t = useT()
  const { db, companyId, today, can } = useApp()
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState(false)
  const [showInactive, setShowInactive] = useState(false)
  const q = query.trim().toLowerCase()
  const contacts = scoped(db.contacts, companyId)
    .filter((c) => c.kind === kind && (showInactive || c.isActive) && (!q || c.name.toLowerCase().includes(q) || c.email.toLowerCase().includes(q)))
    .sort((a, b) => a.name.localeCompare(b.name))
  const docs = kind === 'customer' ? scoped(db.invoices, companyId).filter((i) => i.status === 'sent' || i.status === 'partially_paid') : scoped(db.bills, companyId).filter((b) => b.status === 'approved' || b.status === 'partially_paid')
  const stats = (id: string) => {
    const mine = docs.filter((d) => d.contactId === id)
    return {
      due: mine.reduce((acc, d) => acc.plus(balanceDue(d)), new Decimal(0)),
      overdue: mine.filter((d) => isOverdue(d, today)).length,
    }
  }
  const title = kind === 'customer' ? t('Customers') : t('Vendors')
  return (
    <>
      <PageHeader
        title={title}
        actions={
          can('documents.create') && (
            <Button variant="primary" onClick={() => setCreating(true)}>
              {kind === 'customer' ? t('New customer') : t('New vendor')}
            </Button>
          )
        }
      />
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <Input className="max-w-xs" placeholder={t('Search name or email')} aria-label={t('Search name or email')} value={query} onChange={(e) => setQuery(e.target.value)} />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
          {t('Show inactive')}
        </label>
      </div>
      <Panel bodyClass="p-0">
        {contacts.length === 0 ? (
          <EmptyState
            title={q ? t('No matches.') : kind === 'customer' ? t('No customers yet.') : t('No vendors yet.')}
            body={q ? undefined : kind === 'customer' ? t('Add a customer to start invoicing. You can also add one while writing an invoice.') : t('Add a vendor to record their bills.')}
            action={!q && can('documents.create') ? <Button onClick={() => setCreating(true)}>{kind === 'customer' ? t('New customer') : t('New vendor')}</Button> : undefined}
          />
        ) : (
          <div className={table.wrap}>
            <table className={table.table}>
              <thead>
                <tr>
                  <th className={table.th}>{t('Name')}</th>
                  <th className={table.th}>{t('Contact')}</th>
                  <th className={table.th}>{t('Terms')}</th>
                  <th className={table.thNum}>{kind === 'customer' ? t('Owes you') : t('You owe')}</th>
                </tr>
              </thead>
              <tbody>
                {contacts.map((c) => {
                  const s = stats(c.id)
                  return (
                    <tr key={c.id} className={cx(table.row, !c.isActive && 'text-faint')}>
                      <td className={table.td}>
                        <Link to={`${base(kind)}/${c.id}`} className="font-medium text-brand hover:underline">
                          {c.name}
                        </Link>
                        {!c.isActive && <span className="ml-2 text-xs">{t('Inactive')}</span>}
                      </td>
                      <td className={cx(table.td, 'text-muted')}>{[c.email, c.phone].filter(Boolean).join(' · ') || '—'}</td>
                      <td className={cx(table.td, 'text-muted')}>{t('{days} days', { days: c.paymentTermsDays })}</td>
                      <td className={table.tdNum}>
                        <MoneyText value={s.due} />
                        {s.overdue > 0 && <p className="text-xs text-danger">{t('{count} overdue', { count: s.overdue })}</p>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      {creating && <ContactModal kind={kind} onClose={() => setCreating(false)} />}
    </>
  )
}

export function ContactModal({ kind, contact, onClose, onCreated }: { kind: Contact['kind']; contact?: Contact; onClose: () => void; onCreated?: (c: Contact) => void }) {
  const t = useT()
  const toast = useToast()
  const [form, setForm] = useState<ContactInput>({
    kind,
    name: contact?.name ?? '',
    email: contact?.email ?? '',
    phone: contact?.phone ?? '',
    address: contact?.address ?? '',
    taxId: contact?.taxId ?? '',
    paymentTermsDays: contact?.paymentTermsDays ?? (kind === 'customer' ? 30 : 14),
  })
  const action = useAction()
  const errors = fieldErrors(t, action.error)
  return (
    <Modal
      open
      onClose={onClose}
      title={contact ? t('Edit {name}', { name: contact.name }) : kind === 'customer' ? t('New customer') : t('New vendor')}
      footer={
        <>
          <Button onClick={onClose}>{t('Cancel')}</Button>
          <Button
            variant="primary"
            disabled={action.pending}
            onClick={async () => {
              const res = await action.run(async () => {
                if (contact) {
                  await updateContact(contact.id, form)
                  return contact
                }
                return createContact(form)
              })
              if (res) {
                toast(contact ? t('Saved') : t('{name} added', { name: form.name }))
                if (!contact) onCreated?.(res)
                onClose()
              }
            }}
          >
            {t('Save')}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Name')} required error={errors.name} className="sm:col-span-2">
          {(id) => <Input id={id} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus />}
        </Field>
        <Field label={t('Email')} hint={kind === 'customer' ? t('Invoices are emailed to this address.') : undefined} error={errors.email}>
          {(id) => <Input id={id} type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="email@example.com" />}
        </Field>
        <Field label={t('Phone')}>{(id) => <Input id={id} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />}</Field>
        <Field label={t('Tax ID (NPWP)')}>{(id) => <Input id={id} value={form.taxId} onChange={(e) => setForm({ ...form, taxId: e.target.value })} />}</Field>
        <Field label={t('Payment terms (days)')} hint={t('Sets the due date on new documents.')} error={errors.paymentTermsDays}>
          {(id) => <Input id={id} type="number" min={0} max={365} value={form.paymentTermsDays} onChange={(e) => setForm({ ...form, paymentTermsDays: Number(e.target.value) })} />}
        </Field>
        <Field label={t('Address')} className="sm:col-span-2">
          {(id) => <Textarea id={id} rows={2} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />}
        </Field>
      </div>
      {!Object.keys(errors).length && <ErrorNotice error={action.error} className="mt-3" />}
    </Modal>
  )
}

export function ContactDetail({ kind }: { kind: Contact['kind'] }) {
  const t = useT()
  const { id } = useParams()
  const { db, companyId, today, can, date, money } = useApp()
  const [editing, setEditing] = useState(false)
  const action = useAction()
  const contact = db.contacts.find((c) => c.id === id && c.companyId === companyId && c.kind === kind)
  if (!contact) return <Notice tone="warn">{t('Not found.')}</Notice>
  const docs =
    kind === 'customer'
      ? scoped(db.invoices, companyId).filter((i) => i.contactId === contact.id).map((d) => ({ ...d, link: `/sales/invoices/${d.id}` }))
      : scoped(db.bills, companyId).filter((b) => b.contactId === contact.id).map((d) => ({ ...d, link: `/purchases/bills/${d.id}` }))
  docs.sort((a, b) => b.issueDate.localeCompare(a.issueDate))
  const payments = scoped(db.payments, companyId).filter((p) => p.contactId === contact.id).sort((a, b) => b.paymentDate.localeCompare(a.paymentDate))
  const open = docs.filter((d) => ['sent', 'approved', 'partially_paid'].includes(d.status))
  const due = open.reduce((acc, d) => acc.plus(balanceDue(d)), new Decimal(0))
  const deposits = payments.filter((p) => p.status === 'posted').reduce((acc, p) => acc.plus(p.depositAmount), new Decimal(0))
  const back = { to: base(kind), label: kind === 'customer' ? t('Customers') : t('Vendors') }
  return (
    <>
      <PageHeader
        back={back}
        title={contact.name}
        subtitle={!contact.isActive ? t('Inactive') : undefined}
        actions={
          can('documents.create') && (
            <>
              <Button onClick={() => action.run(() => setContactActive(contact.id, !contact.isActive))}>{contact.isActive ? t('Deactivate') : t('Reactivate')}</Button>
              <Button onClick={() => setEditing(true)}>{t('Edit')}</Button>
              {kind === 'customer' ? (
                <>
                  {open.length > 0 && can('payments.create') && <LinkButton to={`/sales/payments/new?customer=${contact.id}`}>{t('Receive payment')}</LinkButton>}
                  <LinkButton to={`/sales/invoices/new?customer=${contact.id}`} variant="primary">
                    {t('New invoice')}
                  </LinkButton>
                </>
              ) : (
                <>
                  {open.length > 0 && can('payments.create') && <LinkButton to={`/purchases/payments/new?vendor=${contact.id}`}>{t('Pay vendor')}</LinkButton>}
                  <LinkButton to={`/purchases/bills/new?vendor=${contact.id}`} variant="primary">
                    {t('New bill')}
                  </LinkButton>
                </>
              )}
            </>
          )
        }
      />
      <ErrorNotice error={action.error} className="mb-4" />
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="flex flex-col gap-4">
          <Panel title={kind === 'customer' ? t('Invoices') : t('Bills')} bodyClass="p-0">
            {docs.length === 0 ? (
              <p className="px-4 py-6 text-sm text-muted">{kind === 'customer' ? t('No invoices for this customer yet.') : t('No bills from this vendor yet.')}</p>
            ) : (
              <div className={table.wrap}>
                <table className={table.table}>
                  <thead>
                    <tr>
                      <th className={table.th}>{t('Number')}</th>
                      <th className={table.th}>{t('Date')}</th>
                      <th className={table.th}>{t('Due')}</th>
                      <th className={table.thNum}>{t('Total')}</th>
                      <th className={table.thNum}>{t('Balance')}</th>
                      <th className={table.th}>{t('Status')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {docs.map((d) => (
                      <tr key={d.id} className={table.row}>
                        <td className={table.td}>
                          <Link to={d.link} className="text-brand hover:underline">
                            {d.number ?? t('Draft')}
                          </Link>
                        </td>
                        <td className={cx(table.td, 'num')}>{date(d.issueDate)}</td>
                        <td className={cx(table.td, 'num')}>{date(d.dueDate)}</td>
                        <td className={table.tdNum}>
                          <MoneyText value={d.total} />
                        </td>
                        <td className={table.tdNum}>{d.status === 'void' || d.status === 'draft' ? '—' : <MoneyText value={balanceDue(d)} />}</td>
                        <td className={table.td}>
                          <StatusBadge status={displayStatus(d, today)} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
          <Panel title={t('Payments')} bodyClass="p-0">
            {payments.length === 0 ? (
              <p className="px-4 py-6 text-sm text-muted">{t('No payments yet.')}</p>
            ) : (
              <div className={table.wrap}>
                <table className={table.table}>
                  <tbody>
                    {payments.map((p) => (
                      <tr key={p.id} className={table.row}>
                        <td className={table.td}>
                          <Link to={`/${kind === 'customer' ? 'sales' : 'purchases'}/payments/${p.id}`} className="text-brand hover:underline">
                            {p.number}
                          </Link>
                        </td>
                        <td className={cx(table.td, 'num')}>{date(p.paymentDate)}</td>
                        <td className={table.tdNum}>
                          <MoneyText value={p.amount} />
                        </td>
                        <td className={table.td}>
                          <StatusBadge status={p.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>
        <div className="flex flex-col gap-4">
          <Panel title={t('Balance')}>
            <p className="text-[13px] text-muted">{kind === 'customer' ? t('Owes you') : t('You owe')}</p>
            <p className="text-xl font-semibold">
              <MoneyText value={due} />
            </p>
            {!deposits.isZero() && <p className="mt-1 text-[13px] text-muted">{t('Customer deposits held: {amount}', { amount: money(deposits) })}</p>}
          </Panel>
          <Panel title={t('Details')}>
            <Dl
              items={[
                [t('Email'), contact.email],
                [t('Phone'), contact.phone],
                [t('Tax ID (NPWP)'), contact.taxId],
                [t('Payment terms'), t('{days} days', { days: contact.paymentTermsDays })],
                [t('Address'), contact.address],
              ]}
            />
          </Panel>
        </div>
      </div>
      {editing && <ContactModal kind={kind} contact={contact} onClose={() => setEditing(false)} />}
    </>
  )
}
