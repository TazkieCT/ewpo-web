import Decimal from 'decimal.js'
import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { createBankAccount, recordCash, updateBankAccount, voidCash, type BankAccountInput } from '../../api/cash'
import { scoped, useApp } from '../../app/useApp'
import { addDays } from '../../domain/dates'
import { accountTotals, generalLedger, normalBalance } from '../../domain/reports'
import { D } from '../../domain/money'
import type { BankAccount } from '../../domain/types'
import { useT } from '../../i18n'
import { Button, cx, Dl, EmptyState, ErrorNotice, Field, fieldErrors, Input, LinkButton, Modal, MoneyInput, MoneyText, Notice, PageHeader, Panel, ReasonDialog, Select, StatusBadge, table, useAction } from '../../ui/kit'
import { useToast } from '../../ui/toast'
import { AccountSelect, Attachments, JournalRef, SOURCE_LABEL, sourceLink } from '../../ui/widgets'

const TYPE_TITLE = { in: 'Money received', out: 'Money spent', transfer: 'Transfer between accounts' } as const

export function CashPage() {
  const t = useT()
  const { db, companyId, today, can, date } = useApp()
  const [params, setParams] = useSearchParams()
  const [editing, setEditing] = useState<BankAccount | 'new' | null>(null)
  const banks = scoped(db.bankAccounts, companyId)
  const totals = accountTotals(db, companyId, { to: today })
  const selected = banks.find((b) => b.id === params.get('account')) ?? banks.find((b) => b.isActive)
  const from = params.get('from') ?? addDays(today, -30)
  const ledger = selected ? generalLedger(db, companyId, selected.accountId, from, today) : undefined
  const balance = (b: BankAccount) => {
    const a = db.accounts.find((x) => x.id === b.accountId)!
    return normalBalance(a, totals.get(a.id))
  }
  const total = banks.filter((b) => b.isActive).reduce((acc, b) => acc.plus(balance(b)), new Decimal(0))
  const [view, setView] = useState<'all' | 'in' | 'out'>('all')
  const [query, setQuery] = useState('')
  const needle = query.trim().toLowerCase()
  const entries = ledger?.entries ?? []
  const inView = (e: (typeof entries)[number], v: typeof view) => v === 'all' || (v === 'in' ? !e.debit.isZero() : !e.credit.isZero())
  const shown = entries.filter((e) => inView(e, view) && (!needle || (e.journal.memo ?? '').toLowerCase().includes(needle)))
  return (
    <>
      <PageHeader
        title={t('Cash and bank')}
        actions={
          can('cash.create') && (
            <>
              <LinkButton to="/cash/new?type=transfer">{t('Transfer')}</LinkButton>
              <LinkButton to="/cash/new?type=in">{t('Money received')}</LinkButton>
              <LinkButton to="/cash/new?type=out" variant="primary">
                {t('Money spent')}
              </LinkButton>
            </>
          )
        }
      />
      <div className="mb-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {banks.map((b) => (
          <button
            key={b.id}
            type="button"
            aria-pressed={selected?.id === b.id}
            onClick={() => setParams({ account: b.id })}
            className={cx('rounded-lg border bg-surface px-3.5 py-2.5 text-left', selected?.id === b.id ? 'border-brand shadow-[inset_0_0_0_1px_var(--color-brand)]' : 'border-line hover:border-line-strong', !b.isActive && 'opacity-60')}
          >
            <span className="block truncate text-xs text-muted">
              {b.name}
              {!b.isActive && ` · ${t('Inactive')}`}
            </span>
            <span className={cx('num block text-lg font-semibold', balance(b).isNegative() && 'text-danger')}>
              <MoneyText value={balance(b)} />
            </span>
            <span className="block truncate font-mono text-[11px] text-muted">{[b.bankName, b.accountNumber].filter(Boolean).join(' · ') || '\u00a0'}</span>
          </button>
        ))}
        <div className="border border-line-strong bg-head px-3.5 py-2.5">
          <p className="text-xs text-muted">{t('Total cash')}</p>
          <p className="num text-lg font-semibold">
            <MoneyText value={total} />
          </p>
          {can('bankaccounts.edit') && (
            <button type="button" className="text-xs text-brand hover:underline" onClick={() => setEditing('new')}>
              + {t('Add account')}
            </button>
          )}
        </div>
      </div>

      {selected && ledger && (
        <Panel
          title={selected.name}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs text-muted" htmlFor="cash-from">
                {t('From')}
              </label>
              <div className="w-40"><Input id="cash-from" type="date" className="h-8" value={from} onChange={(e) => setParams({ account: selected.id, from: e.target.value })} /></div>
              {can('bankaccounts.edit') && (
                <Button size="sm" variant="ghost" onClick={() => setEditing(selected)}>
                  {t('Edit')}
                </Button>
              )}
            </div>
          }
          bodyClass="p-0"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2">
            <div role="group" aria-label={t('Filter')} className="flex gap-1">
              {([['all', 'All'], ['in', 'In'], ['out', 'Out']] as const).map(([key, label]) => (
                <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)} className={cx('h-7 rounded-xs border px-2.5 text-xs font-semibold', view === key ? 'border-brand bg-brand-soft text-brand shadow-[inset_0_-2px_0_var(--color-brand)]' : 'border-line-strong hover:bg-canvas')}>
                  {t(label)} <span className="num">{entries.filter((e) => inView(e, key)).length}</span>
                </button>
              ))}
            </div>
            <Input className="h-8 max-w-56" placeholder={t('Search description')} aria-label={t('Search description')} value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          {shown.length === 0 ? (
            <EmptyState title={entries.length ? t('No matches.') : t('No movements since {date}.', { date: date(from) })} body={entries.length ? undefined : t('Payments, cash transactions and transfers for this account show up here.')} />
          ) : (
              <div className={table.wrap}>
                <table className={table.table}>
                  <thead>
                    <tr>
                      <th className={table.th}>{t('Date')}</th>
                      <th className={table.th}>{t('Description')}</th>
                      <th className={table.thNum}>{t('In')}</th>
                      <th className={table.thNum}>{t('Out')}</th>
                      <th className={table.thNum}>{t('Balance')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className={cx(table.td, 'text-muted')} colSpan={4}>
                        {t('Opening balance')}
                      </td>
                      <td className={table.tdNum}>
                        <MoneyText value={ledger.opening} />
                      </td>
                    </tr>
                    {shown.map((e) => {
                      const src = sourceLink(db, e.journal)
                      return (
                        <tr key={e.line.id} className={table.row}>
                          <td className={cx(table.td, 'num')}>{date(e.journal.entryDate)}</td>
                          <td className={table.td}>
                            <Link to={src?.to ?? `/journals/${e.journal.id}`} className="hover:text-brand hover:underline">
                              {e.journal.memo}
                            </Link>
                            <p className="text-xs text-muted">{t(SOURCE_LABEL[e.journal.sourceType])}</p>
                          </td>
                          <td className={table.tdNum}>{e.debit.isZero() ? '' : <MoneyText value={e.debit} />}</td>
                          <td className={table.tdNum}>{e.credit.isZero() ? '' : <MoneyText value={e.credit} />}</td>
                          <td className={table.tdNum}>
                            <MoneyText value={e.running} />
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
          )}
        </Panel>
      )}
      <Notice tone="info" className="mt-4">
        {t('Bank statement import and reconciliation arrive in Phase 2.')}
      </Notice>
      {editing && <BankAccountModal account={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </>
  )
}

function BankAccountModal({ account, onClose }: { account?: BankAccount; onClose: () => void }) {
  const t = useT()
  const toast = useToast()
  const [form, setForm] = useState<BankAccountInput & { isActive: boolean }>({ kind: 'bank', name: account?.name ?? '', bankName: account?.bankName ?? '', accountNumber: account?.accountNumber ?? '', isActive: account?.isActive ?? true })
  const action = useAction()
  const errors = fieldErrors(t, action.error)
  return (
    <Modal
      open
      onClose={onClose}
      title={account ? t('Edit {name}', { name: account.name }) : t('Add cash or bank account')}
      footer={
        <>
          <Button onClick={onClose}>{t('Cancel')}</Button>
          <Button
            variant="primary"
            disabled={action.pending}
            onClick={async () => {
              const ok = await action.run(async () => {
                if (account) await updateBankAccount(account.id, form)
                else await createBankAccount(form)
                return true
              })
              if (ok) {
                toast(t('Saved'))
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
        {!account && (
          <Field label={t('Kind')} className="sm:col-span-2">
            {(id) => (
              <Select id={id} value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as 'cash' | 'bank' })}>
                <option value="bank">{t('Bank account')}</option>
                <option value="cash">{t('Cash box or petty cash')}</option>
              </Select>
            )}
          </Field>
        )}
        <Field label={t('Name')} required error={errors.name} className="sm:col-span-2">
          {(id) => <Input id={id} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={t('For example: BCA operational')} />}
        </Field>
        <Field label={t('Bank')}>{(id) => <Input id={id} value={form.bankName} onChange={(e) => setForm({ ...form, bankName: e.target.value })} />}</Field>
        <Field label={t('Account number')}>{(id) => <Input id={id} value={form.accountNumber} onChange={(e) => setForm({ ...form, accountNumber: e.target.value })} />}</Field>
        {account && (
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
            {t('Active')}
          </label>
        )}
      </div>
      {!account && <p className="mt-3 text-xs text-muted">{t('A ledger account is created for it automatically in the chart of accounts.')}</p>}
      {!Object.keys(errors).length && <ErrorNotice error={action.error} className="mt-3" />}
    </Modal>
  )
}

// UC-13 and UC-14.
export function CashForm() {
  const t = useT()
  const navigate = useNavigate()
  const toast = useToast()
  const [params] = useSearchParams()
  const { db, companyId, today, money } = useApp()
  const type = (['in', 'out', 'transfer'].includes(params.get('type') ?? '') ? params.get('type') : 'out') as 'in' | 'out' | 'transfer'
  const banks = scoped(db.bankAccounts, companyId).filter((b) => b.isActive)
  const [date, setDate] = useState(today)
  const isBank = (b: BankAccount) => db.accounts.find((a) => a.id === b.accountId)?.subtype === 'bank'
  const [bankAccountId, setBankAccountId] = useState((banks.find(isBank) ?? banks[0])?.id ?? '')
  const [toBankAccountId, setToBankAccountId] = useState(banks.find((b) => b.id !== (banks.find(isBank) ?? banks[0])?.id)?.id ?? '')
  const [counterAccountId, setCounterAccountId] = useState('')
  const [amount, setAmount] = useState('')
  const [memo, setMemo] = useState('')
  const action = useAction()
  const errors = fieldErrors(t, action.error)
  const source = banks.find((b) => b.id === bankAccountId)
  const sourceAccount = source ? db.accounts.find((a) => a.id === source.accountId) : undefined
  const available = sourceAccount ? normalBalance(sourceAccount, accountTotals(db, companyId, { to: date }).get(sourceAccount.id)) : undefined
  const short = type !== 'in' && available !== undefined && amount !== '' && D(amount).greaterThan(available)

  // The journal this entry will post, and what it does to the chosen account.
  const value = D(amount)
  const accountOfBank = (id: string) => db.accounts.find((a) => a.id === banks.find((b) => b.id === id)?.accountId)
  const other = type === 'transfer' ? accountOfBank(toBankAccountId) : db.accounts.find((a) => a.id === counterAccountId)
  const debit = type === 'out' ? other : type === 'in' ? sourceAccount : other
  const credit = type === 'in' ? other : sourceAccount
  const after = available && (type === 'in' ? available.plus(value) : available.minus(value))

  return (
    <>
      <PageHeader title={t(TYPE_TITLE[type])} back={{ to: '/cash', label: t('Cash and bank') }} />
      <div className="mb-4 flex gap-1" role="tablist">
        {(['out', 'in', 'transfer'] as const).map((k) => (
          <Link key={k} to={`/cash/new?type=${k}`} role="tab" aria-selected={type === k} className={cx('rounded-xs px-3 py-1 text-sm font-semibold', type === k ? 'bg-brand-soft text-brand shadow-[inset_0_-2px_0_var(--color-brand)]' : 'text-muted hover:bg-surface hover:text-ink')}>
            {t(TYPE_TITLE[k])}
          </Link>
        ))}
      </div>
      <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,640px)_300px]">
      <Panel className="min-w-0">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('Date')} required error={errors.date}>
            {(id) => <Input id={id} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}
          </Field>
          <Field label={t('Amount')} required error={errors.amount}>
            {(id) => <MoneyInput id={id} value={amount} onChange={setAmount} />}
          </Field>
          <Field label={type === 'in' ? t('Received into') : type === 'out' ? t('Paid from') : t('From account')} required>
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
          {type === 'transfer' ? (
            <Field label={t('To account')} required error={errors.toBankAccountId}>
              {(id) => (
                <Select id={id} value={toBankAccountId} onChange={(e) => setToBankAccountId(e.target.value)}>
                  <option value="">{t('Choose account')}</option>
                  {banks
                    .filter((b) => b.id !== bankAccountId)
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                </Select>
              )}
            </Field>
          ) : (
            <Field label={type === 'in' ? t('What is it for? (income account)') : t('What was it for? (expense account)')} required error={errors.counterAccountId}>
              {(id) => (
                <AccountSelect
                  id={id}
                  value={counterAccountId}
                  onChange={setCounterAccountId}
                  placeholder={t('Choose category')}
                  types={type === 'in' ? ['revenue', 'liability', 'equity', 'asset'] : ['expense', 'asset', 'liability', 'equity']}
                  exclude={(a) => ['cash', 'bank', 'receivable', 'payable'].includes(a.subtype)}
                />
              )}
            </Field>
          )}
          <Field label={t('Description')} required error={errors.memo} className="sm:col-span-2">
            {(id) => <Input id={id} value={memo} onChange={(e) => setMemo(e.target.value)} placeholder={type === 'out' ? t('For example: office electricity, November') : type === 'in' ? t('For example: bank interest') : t('For example: top up petty cash')} />}
          </Field>
        </div>
        {short && source && available && (
          <Notice tone="warn" className="mt-3">
            {t('This is more than the {balance} recorded in {account} on that date. Check that you picked the right account, or record the money coming in first.', { balance: money(available), account: source.name })}
          </Notice>
        )}
        {type !== 'transfer' && (
          <p className="mt-3 text-xs text-muted">
            {type === 'in' ? t('Money from a customer for an invoice? Use Receive payment instead, so the invoice is marked paid.') : t('Paying a vendor bill? Use Pay vendor instead, so the bill is marked paid.')}
          </p>
        )}
        {!Object.keys(errors).length && <ErrorNotice error={action.error} className="mt-3" />}
        <div className="mt-5 flex justify-end border-t border-line pt-4">
          <Button
            variant="primary"
            disabled={action.pending}
            onClick={async () => {
              const res = await action.run(() => recordCash({ type, date, bankAccountId, counterAccountId, toBankAccountId, amount, memo }))
              if (res) {
                toast(t('{number} recorded', { number: res.number }))
                navigate(`/cash/${res.id}`)
              }
            }}
          >
            {t('Save')}
          </Button>
        </div>
      </Panel>
      <aside className="flex min-w-0 flex-col gap-3">
        {source && available && after && (
          <Panel title={source.name}>
            <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5">
              <dt className="text-muted">{t('Balance on that date')}</dt>
              <dd className="num text-right">{money(available)}</dd>
              <dt className="border-t border-line pt-1.5 font-semibold">{t('Balance after')}</dt>
              <dd className={cx('num border-t border-line pt-1.5 text-right font-semibold', after.isNegative() && 'text-danger')}>{money(after)}</dd>
            </dl>
          </Panel>
        )}
        <Panel title={t('Journal to be posted')}>
          {!value.greaterThan(0) || !debit || !credit ? (
            <p className="text-xs text-muted">{t('Enter the amount and category to see the journal.')}</p>
          ) : (
            <ul className="flex flex-col gap-1 text-xs">
              {[
                { account: debit, side: 'D' },
                { account: credit, side: 'K' },
              ].map((e) => (
                <li key={e.side} className={cx('flex justify-between gap-2', e.side === 'K' && 'pl-3')}>
                  <span>
                    <span className="font-mono text-muted">{e.account.code}</span> {e.account.name}
                  </span>
                  <span className="num">
                    {e.side} {money(value)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </aside>
      </div>
    </>
  )
}

export function CashDetail() {
  const t = useT()
  const toast = useToast()
  const { id } = useParams()
  const { db, companyId, can, date } = useApp()
  const [voiding, setVoiding] = useState(false)
  const txn = db.cashTransactions.find((c) => c.id === id && c.companyId === companyId)
  if (!txn) return <Notice tone="warn">{t('Transaction not found.')}</Notice>
  const bank = (bid?: string) => db.bankAccounts.find((b) => b.id === bid)?.name
  const counter = txn.counterAccountId ? db.accounts.find((a) => a.id === txn.counterAccountId) : undefined
  return (
    <>
      <PageHeader
        back={{ to: '/cash', label: t('Cash and bank') }}
        title={
          <span className="flex items-center gap-3">
            {txn.number} <StatusBadge status={txn.status} />
          </span>
        }
        subtitle={t(TYPE_TITLE[txn.type])}
        actions={
          txn.status === 'posted' &&
          can('documents.void') && (
            <Button variant="danger" onClick={() => setVoiding(true)}>
              {t('Void')}
            </Button>
          )
        }
      />
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <Panel title={t('Details')}>
          <Dl
            items={[
              [t('Date'), date(txn.date)],
              [t('Amount'), <MoneyText key="a" value={txn.amount} strong />],
              [txn.type === 'in' ? t('Received into') : txn.type === 'out' ? t('Paid from') : t('From account'), bank(txn.bankAccountId)],
              ...(txn.type === 'transfer'
                ? ([[t('To account'), bank(txn.toBankAccountId)]] as Array<[string, React.ReactNode]>)
                : ([[t('Category'), counter ? `${counter.code} ${counter.name}` : '']] as Array<[string, React.ReactNode]>)),
              [t('Description'), txn.memo],
              [t('Journal'), <JournalRef key="j" journalId={txn.journalId} />],
              ...(txn.voidJournalId ? ([[t('Void journal'), <JournalRef key="vj" journalId={txn.voidJournalId} />]] as Array<[string, React.ReactNode]>) : []),
            ]}
          />
        </Panel>
        <Panel title={t('Receipt')}>
          <Attachments entityType="cash" entityId={txn.id} canEdit={can('documents.create')} />
        </Panel>
      </div>
      <ReasonDialog
        open={voiding}
        onClose={() => setVoiding(false)}
        title={t('Void {number}', { number: txn.number })}
        description={t('Voiding posts a reversing journal on the same date.')}
        label={t('Reason')}
        confirmLabel={t('Void')}
        onConfirm={async (reason) => {
          await voidCash(txn.id, reason)
          toast(t('Transaction voided'))
        }}
      />
    </>
  )
}
