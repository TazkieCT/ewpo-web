import { useRef } from 'react'
import { Link } from 'react-router-dom'
import { addAttachment, ALLOWED_TYPES, isRecordPosted, removeAttachment } from '../api/attachments'
import { scoped, useApp } from '../app/useApp'
import type { Account, AccountType, AttachmentEntity, Contact, ID, Journal } from '../domain/types'
import { useT } from '../i18n'
import { Button, ErrorNotice, Select, useAction } from './kit'

export function AccountSelect({
  id,
  value,
  onChange,
  types,
  exclude,
  includeInactiveId,
  placeholder,
  className,
  disabled,
  filter,
}: {
  id?: string
  value: string
  onChange: (v: string) => void
  types?: AccountType[]
  exclude?: (a: Account) => boolean
  includeInactiveId?: string
  placeholder?: string
  className?: string
  disabled?: boolean
  filter?: (a: Account) => boolean
}) {
  const t = useT()
  const { db, companyId } = useApp()
  const accounts = scoped(db.accounts, companyId)
    .filter((a) => (a.isActive || a.id === includeInactiveId) && (!types || types.includes(a.type)) && !(exclude && exclude(a)) && (!filter || filter(a)))
    .sort((a, b) => a.code.localeCompare(b.code))
  const groups: AccountType[] = ['asset', 'liability', 'equity', 'revenue', 'expense']
  return (
    <Select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={className} disabled={disabled}>
      <option value="">{placeholder ?? t('Choose account')}</option>
      {groups.map((g) => {
        const list = accounts.filter((a) => a.type === g)
        if (!list.length) return null
        return (
          <optgroup key={g} label={t(TYPE_LABEL[g])}>
            {list.map((a) => (
              <option key={a.id} value={a.id}>
                {a.code} · {a.name}
              </option>
            ))}
          </optgroup>
        )
      })}
    </Select>
  )
}

export const TYPE_LABEL: Record<AccountType, string> = {
  asset: 'Asset',
  liability: 'Liability',
  equity: 'Equity',
  revenue: 'Revenue',
  expense: 'Expense',
}

export function ContactSelect({ id, kind, value, onChange, disabled }: { id?: string; kind: Contact['kind']; value: string; onChange: (v: string) => void; disabled?: boolean }) {
  const t = useT()
  const { db, companyId } = useApp()
  const contacts = scoped(db.contacts, companyId)
    .filter((c) => c.kind === kind && (c.isActive || c.id === value))
    .sort((a, b) => a.name.localeCompare(b.name))
  return (
    <Select id={id} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled}>
      <option value="">{kind === 'customer' ? t('Choose customer') : t('Choose vendor')}</option>
      {contacts.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </Select>
  )
}

function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

// FR-122 / FR-074: files on any transaction.
export function Attachments({ entityType, entityId, canEdit }: { entityType: AttachmentEntity; entityId: ID; canEdit: boolean }) {
  const t = useT()
  const { db, companyId, timestamp } = useApp()
  const input = useRef<HTMLInputElement>(null)
  const action = useAction()
  const files = scoped(db.attachments, companyId).filter((a) => a.entityType === entityType && a.entityId === entityId)
  // FR-140: files on posted records are kept for 10 years.
  const retained = isRecordPosted(db, entityType, entityId)
  return (
    <div className="flex flex-col gap-2">
      {files.length === 0 && <p className="text-sm text-muted">{canEdit ? t('No files yet. Attach the receipt, contract or vendor document as proof.') : t('No files attached.')}</p>}
      {files.length > 0 && (
        <ul className="flex flex-col divide-y divide-line rounded-md border border-line">
          {files.map((f) => (
            <li key={f.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
              <span className="flex min-w-0 flex-col">
                <a href={f.dataUrl} download={f.fileName} className="truncate text-brand hover:underline">
                  {f.fileName}
                </a>
                {f.sha256 && (
                  <span className="num truncate text-[11px] text-faint" title={f.sha256}>
                    SHA-256 {f.sha256.slice(0, 16)}…
                  </span>
                )}
              </span>
              <span className="flex shrink-0 items-center gap-3 text-xs text-muted">
                {Math.ceil(f.size / 1024)} KB · {timestamp(f.createdAt)}
                {canEdit && !retained && (
                  <button type="button" className="text-danger hover:underline" onClick={() => action.run(() => removeAttachment(f.id))}>
                    {t('Remove')}
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {files.length > 0 && retained && <p className="text-xs text-muted">{t('Files on a posted record are kept for at least 10 years and cannot be removed.')}</p>}
      {canEdit && (
        <div>
          <input
            ref={input}
            type="file"
            accept={ALLOWED_TYPES.join(',')}
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (!file) return
              await action.run(async () => addAttachment(entityType, entityId, { name: file.name, type: file.type, size: file.size, dataUrl: await readFile(file) }))
            }}
          />
          <Button size="sm" onClick={() => input.current?.click()} disabled={action.pending}>
            {t('Attach file')}
          </Button>
          <span className="ml-2 text-xs text-muted">{t('PDF, PNG, JPEG or WebP, up to 1 MB')}</span>
        </div>
      )}
      <ErrorNotice error={action.error} />
    </div>
  )
}

// Drill-down from a journal to the document that created it (FR-032, FR-034).
export function sourceLink(db: ReturnType<typeof useApp>['db'], j: Journal): { to: string; label: string } | undefined {
  switch (j.sourceType) {
    case 'invoice':
    case 'invoice_void': {
      const inv = db.invoices.find((i) => i.id === j.sourceId)
      return inv ? { to: `/sales/invoices/${inv.id}`, label: inv.number ?? '' } : undefined
    }
    case 'bill':
    case 'bill_void': {
      const bill = db.bills.find((b) => b.id === j.sourceId)
      return bill ? { to: `/purchases/bills/${bill.id}`, label: bill.number ?? '' } : undefined
    }
    case 'payment_in':
    case 'payment_out':
    case 'payment_void': {
      const p = db.payments.find((x) => x.id === j.sourceId)
      return p ? { to: `/${p.direction === 'in' ? 'sales' : 'purchases'}/payments/${p.id}`, label: p.number } : undefined
    }
    case 'cash_in':
    case 'cash_out':
    case 'transfer':
    case 'cash_void': {
      const c = db.cashTransactions.find((x) => x.id === j.sourceId)
      return c ? { to: `/cash/${c.id}`, label: c.number } : undefined
    }
    default:
      return undefined
  }
}

export const SOURCE_LABEL: Record<Journal['sourceType'], string> = {
  manual: 'Manual journal',
  opening: 'Opening balances',
  reversal: 'Reversal',
  invoice: 'Invoice',
  invoice_void: 'Invoice void',
  bill: 'Bill',
  bill_void: 'Bill void',
  payment_in: 'Customer payment',
  payment_out: 'Vendor payment',
  payment_void: 'Payment void',
  cash_in: 'Money received',
  cash_out: 'Money spent',
  transfer: 'Transfer',
  cash_void: 'Cash void',
  year_end: 'Year-end closing',
}

export function JournalRef({ journalId }: { journalId?: ID }) {
  const { db } = useApp()
  const j = journalId ? db.journals.find((x) => x.id === journalId) : undefined
  if (!j) return <>—</>
  return (
    <Link to={`/journals/${j.id}`} className="text-brand hover:underline">
      {j.number}
    </Link>
  )
}
