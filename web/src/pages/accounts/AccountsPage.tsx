import { useState } from 'react'
import { Link } from 'react-router-dom'
import { accountInUse, createAccount, deleteAccount, setAccountActive, updateAccount, type AccountInput } from '../../api/accounts'
import { hasOpeningJournal } from '../../api/company'
import { scoped, useApp } from '../../app/useApp'
import { SUBTYPES_BY_TYPE } from '../../domain/coaTemplates'
import { accountTotals, normalBalance } from '../../domain/reports'
import type { Account, AccountSubtype, AccountType } from '../../domain/types'
import { useT } from '../../i18n'
import { Button, cx, ErrorNotice, Field, fieldErrors, Input, LinkButton, Modal, MoneyText, PageHeader, Panel, Select, table, Textarea, useAction } from '../../ui/kit'
import { useToast } from '../../ui/toast'
import { TYPE_LABEL } from '../../ui/widgets'

export const SUBTYPE_LABEL: Record<AccountSubtype, string> = {
  cash: 'Cash',
  bank: 'Bank',
  receivable: 'Receivable',
  inventory: 'Inventory',
  current_asset: 'Other current asset',
  fixed_asset: 'Fixed asset',
  payable: 'Payable',
  current_liability: 'Current liability',
  long_term_liability: 'Long-term liability',
  equity: 'Equity',
  retained_earnings: 'Retained earnings',
  revenue: 'Operating revenue',
  other_income: 'Other income',
  cogs: 'Cost of sales',
  expense: 'Operating expense',
  other_expense: 'Other expense',
}

const TYPES: AccountType[] = ['asset', 'liability', 'equity', 'revenue', 'expense']

export function AccountsPage() {
  const t = useT()
  const { db, companyId, today, can } = useApp()
  const [editing, setEditing] = useState<Account | 'new' | null>(null)
  const [showInactive, setShowInactive] = useState(false)
  const [query, setQuery] = useState('')
  const totals = accountTotals(db, companyId, { to: today })
  const q = query.trim().toLowerCase()
  const accounts = scoped(db.accounts, companyId)
    .filter((a) => (showInactive || a.isActive) && (!q || a.code.toLowerCase().includes(q) || a.name.toLowerCase().includes(q)))
    .sort((a, b) => a.code.localeCompare(b.code))
  const editable = can('accounts.edit')

  return (
    <>
      <PageHeader
        title={t('Chart of accounts')}
        subtitle={t('Balances as of today. Select an account to open its ledger.')}
        actions={
          <>
            {can('opening.edit') && !hasOpeningJournal(db, companyId) && <LinkButton to="/accounts/opening-balances">{t('Enter opening balances')}</LinkButton>}
            {editable && (
              <Button variant="primary" onClick={() => setEditing('new')}>
                {t('New account')}
              </Button>
            )}
          </>
        }
      />
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <Input className="max-w-xs" placeholder={t('Search code or name')} value={query} onChange={(e) => setQuery(e.target.value)} aria-label={t('Search code or name')} />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
          {t('Show inactive accounts')}
        </label>
      </div>
      <Panel bodyClass="p-0">
        <div className={table.wrap}>
          <table className={table.table}>
            <thead>
              <tr>
                <th className={cx(table.th, 'w-28')}>{t('Code')}</th>
                <th className={table.th}>{t('Name')}</th>
                <th className={table.th}>{t('Category')}</th>
                <th className={table.thNum}>{t('Balance')}</th>
                {editable && <th className={table.th} />}
              </tr>
            </thead>
            {TYPES.map((type) => {
              const list = accounts.filter((a) => a.type === type)
              if (!list.length) return null
              return (
                <tbody key={type}>
                  <tr>
                    <td colSpan={editable ? 5 : 4} className="bg-canvas/60 px-3 py-1.5 text-xs font-semibold text-muted">
                      {t(TYPE_LABEL[type])}
                    </td>
                  </tr>
                  {list.map((a) => {
                    const parent = a.parentId ? db.accounts.find((x) => x.id === a.parentId) : undefined
                    return (
                      <tr key={a.id} className={cx(table.row, !a.isActive && 'text-faint')}>
                        <td className={cx(table.td, 'num')}>{a.code}</td>
                        <td className={table.td}>
                          {can('reports.view') ? (
                            <Link to={`/reports/general-ledger?account=${a.id}`} className="hover:text-brand hover:underline">
                              {a.name}
                            </Link>
                          ) : (
                            a.name
                          )}
                          {a.isSystem && <span className="ml-2 text-xs text-muted">{t('System')}</span>}
                          {!a.isActive && <span className="ml-2 text-xs">{t('Inactive')}</span>}
                          {parent && <p className="text-xs text-muted">{t('Under {parent}', { parent: `${parent.code} ${parent.name}` })}</p>}
                        </td>
                        <td className={cx(table.td, 'text-muted')}>{t(SUBTYPE_LABEL[a.subtype])}</td>
                        <td className={table.tdNum}>
                          <MoneyText value={normalBalance(a, totals.get(a.id))} />
                        </td>
                        {editable && (
                          <td className={cx(table.td, 'text-right')}>
                            <Button size="sm" variant="ghost" onClick={() => setEditing(a)}>
                              {t('Edit')}
                            </Button>
                          </td>
                        )}
                      </tr>
                    )
                  })}
                </tbody>
              )
            })}
          </table>
          {accounts.length === 0 && <p className="px-4 py-6 text-sm text-muted">{t('No accounts match the search.')}</p>}
        </div>
      </Panel>
      {editing && <AccountModal account={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </>
  )
}

function AccountModal({ account, onClose }: { account?: Account; onClose: () => void }) {
  const t = useT()
  const toast = useToast()
  const { db, companyId } = useApp()
  const [form, setForm] = useState<AccountInput>({
    code: account?.code ?? '',
    name: account?.name ?? '',
    type: account?.type ?? 'expense',
    subtype: account?.subtype ?? 'expense',
    parentId: account?.parentId,
    description: account?.description ?? '',
  })
  const action = useAction()
  const errors = fieldErrors(t, action.error)
  const inUse = account ? accountInUse(db, account.id) : false
  const parents = scoped(db.accounts, companyId).filter((a) => a.type === form.type && a.id !== account?.id && a.isActive)
  const locked = account?.isSystem

  async function save() {
    const ok = await action.run(async () => {
      if (account) await updateAccount(account.id, form)
      else await createAccount(form)
      return true
    })
    if (ok) {
      toast(account ? t('Account updated') : t('Account created'))
      onClose()
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={account ? t('Edit account {code}', { code: account.code }) : t('New account')}
      footer={
        <>
          {account && !account.isSystem && !inUse && (
            <Button
              variant="danger"
              className="mr-auto"
              onClick={async () => {
                const ok = await action.run(async () => {
                  await deleteAccount(account.id)
                  return true
                })
                if (ok) {
                  toast(t('Account deleted'))
                  onClose()
                }
              }}
            >
              {t('Delete')}
            </Button>
          )}
          {account && !account.isSystem && inUse && (
            <Button
              className="mr-auto"
              onClick={async () => {
                const ok = await action.run(async () => {
                  await setAccountActive(account.id, !account.isActive)
                  return true
                })
                if (ok) onClose()
              }}
            >
              {account.isActive ? t('Deactivate') : t('Reactivate')}
            </Button>
          )}
          <Button onClick={onClose}>{t('Cancel')}</Button>
          <Button variant="primary" onClick={save} disabled={action.pending}>
            {t('Save')}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Code')} required error={errors.code}>
          {(id) => <Input id={id} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="6-7000" />}
        </Field>
        <Field label={t('Name')} required error={errors.name}>
          {(id) => <Input id={id} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />}
        </Field>
        <Field label={t('Type')} hint={locked ? t('System accounts keep their type.') : inUse ? t('This account has transactions, so its type cannot change.') : undefined}>
          {(id) => (
            <Select
              id={id}
              value={form.type}
              disabled={locked || inUse}
              onChange={(e) => {
                const type = e.target.value as AccountType
                setForm({ ...form, type, subtype: SUBTYPES_BY_TYPE[type].filter((s) => s !== 'retained_earnings')[0], parentId: undefined })
              }}
            >
              {TYPES.map((ty) => (
                <option key={ty} value={ty}>
                  {t(TYPE_LABEL[ty])}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t('Category')} hint={t('Decides where the account appears in the reports.')}>
          {(id) => (
            <Select id={id} value={form.subtype} disabled={locked} onChange={(e) => setForm({ ...form, subtype: e.target.value as AccountSubtype })}>
              {SUBTYPES_BY_TYPE[form.type]
                .filter((s) => s !== 'retained_earnings' || locked)
                .map((s) => (
                  <option key={s} value={s}>
                    {t(SUBTYPE_LABEL[s])}
                  </option>
                ))}
            </Select>
          )}
        </Field>
        <Field label={t('Parent account')} className="sm:col-span-2">
          {(id) => (
            <Select id={id} value={form.parentId ?? ''} onChange={(e) => setForm({ ...form, parentId: e.target.value || undefined })}>
              <option value="">{t('None')}</option>
              {parents.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} · {p.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t('Description')} className="sm:col-span-2">
          {(id) => <Textarea id={id} rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />}
        </Field>
      </div>
      {!Object.keys(errors).length && <ErrorNotice error={action.error} className="mt-3" />}
    </Modal>
  )
}
