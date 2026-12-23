import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { createAndPostJournal, deleteJournalDraft, postJournalDraft, reverseJournal, saveJournalDraft } from '../../api/journals'
import { scoped, useApp } from '../../app/useApp'
import { periodLabel } from '../../domain/dates'
import { D, sum } from '../../domain/money'
import { accountTotals, normalBalance } from '../../domain/reports'
import type { Journal } from '../../domain/types'
import { useLang, useT } from '../../i18n'
import { Button, cx, Dl, EmptyState, ErrorNotice, Field, Input, LinkButton, Modal, MoneyInput, MoneyText, Notice, PageHeader, Panel, Select, StatusBadge, table, useAction } from '../../ui/kit'
import { useToast } from '../../ui/toast'
import { AccountSelect, Attachments, SOURCE_LABEL, sourceLink } from '../../ui/widgets'

function journalStatus(j: Journal): string {
  if (j.status === 'draft') return 'draft'
  if (j.reversedByJournalId) return 'reversed'
  return 'posted'
}

export function JournalList() {
  const t = useT()
  const { db, companyId, can, date, user } = useApp()
  const [params, setParams] = useSearchParams()
  const status = params.get('status') ?? ''
  const source = params.get('source') ?? ''
  const q = (params.get('q') ?? '').toLowerCase()
  const journals = scoped(db.journals, companyId)
    .filter((j) => (!status || journalStatus(j) === status) && (!source || (source === 'manual' ? ['manual', 'opening', 'reversal', 'year_end'].includes(j.sourceType) : j.sourceType !== 'manual')))
    .filter((j) => !q || j.memo.toLowerCase().includes(q) || (j.number ?? '').toLowerCase().includes(q))
    .sort((a, b) => b.entryDate.localeCompare(a.entryDate) || (b.number ?? '~').localeCompare(a.number ?? '~'))
  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params)
    if (v) next.set(k, v)
    else next.delete(k)
    setParams(next, { replace: true })
  }
  const total = (j: Journal) => sum(j.lines.map((l) => l.debit))
  const all = scoped(db.journals, companyId)
  return (
    <>
      <PageHeader
        title={t('Journals')}
        subtitle={t('Every posted entry, including those created by invoices, bills, payments and cash transactions.')}
        actions={
          can('journals.draft') && (
            <LinkButton to="/journals/new" variant="primary">
              {t('New journal')}
            </LinkButton>
          )
        }
      />
      <Panel bodyClass="p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2">
          <div role="group" aria-label={t('Status')} className="flex flex-wrap gap-1">
            {([['', 'All'], ['draft', 'Draft'], ['posted', 'Posted'], ['reversed', 'Reversed']] as const).map(([key, label]) => (
              <button key={key} type="button" aria-pressed={status === key} onClick={() => set('status', key)} className={cx('h-7 rounded-xs border px-2.5 text-xs font-semibold', status === key ? 'border-brand bg-brand-soft text-brand shadow-[inset_0_-2px_0_var(--color-brand)]' : 'border-line-strong hover:bg-canvas')}>
                {t(label)} <span className="num">{all.filter((j) => !key || journalStatus(j) === key).length}</span>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <div className="w-56">
              <Select className="h-8" aria-label={t('Source')} value={source} onChange={(e) => set('source', e.target.value)}>
                <option value="">{t('All sources')}</option>
                <option value="manual">{t('Manual and adjusting entries')}</option>
                <option value="document">{t('From documents')}</option>
              </Select>
            </div>
            <div className="w-56">
              <Input className="h-8" placeholder={t('Search number or memo')} aria-label={t('Search number or memo')} value={params.get('q') ?? ''} onChange={(e) => set('q', e.target.value)} />
            </div>
          </div>
        </div>
        {journals.length === 0 ? (
          <EmptyState
            title={status || source || q ? t('No journals match these filters.') : t('No journals yet.')}
            body={status || source || q ? t('Clear the filters to see all journals.') : t('Journals appear here when you issue invoices, approve bills, record payments or post a manual entry.')}
            action={can('journals.draft') && !(status || source || q) ? <LinkButton to="/journals/new">{t('New journal')}</LinkButton> : undefined}
          />
        ) : (
          <div className={table.wrap}>
            <table className={table.table}>
              <thead>
                <tr>
                  <th className={table.th}>{t('Date')}</th>
                  <th className={table.th}>{t('Number')}</th>
                  <th className={table.th}>{t('Memo')}</th>
                  <th className={table.th}>{t('Source')}</th>
                  <th className={table.thNum}>{t('Amount')}</th>
                  <th className={table.th}>{t('Status')}</th>
                </tr>
              </thead>
              <tbody>
                {journals.map((j) => (
                  <tr key={j.id} className={table.row}>
                    <td className={cx(table.td, 'num')}>{date(j.entryDate)}</td>
                    <td className={table.td}>
                      <Link to={`/journals/${j.id}`} className="font-medium text-brand hover:underline">
                        {j.number ?? t('Draft')}
                      </Link>
                    </td>
                    <td className={table.td}>
                      {j.memo}
                      {j.status === 'draft' && j.createdBy !== user?.id && <p className="text-xs text-muted">{t('By {name}', { name: db.users.find((u) => u.id === j.createdBy)?.fullName ?? '' })}</p>}
                    </td>
                    <td className={cx(table.td, 'text-muted')}>{t(SOURCE_LABEL[j.sourceType])}</td>
                    <td className={table.tdNum}>
                      <MoneyText value={total(j)} />
                    </td>
                    <td className={table.td}>
                      <StatusBadge status={journalStatus(j)} />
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

interface LineDraft {
  key: number
  accountId: string
  description: string
  debit: string
  credit: string
}

let lineKey = 1
const blankLine = (): LineDraft => ({ key: lineKey++, accountId: '', description: '', debit: '', credit: '' })

// UC-06 / process flow 4.
export function JournalForm() {
  const t = useT()
  const { lang } = useLang()
  const navigate = useNavigate()
  const toast = useToast()
  const { id } = useParams()
  const { db, companyId, today, can, money } = useApp()
  const existing = id ? db.journals.find((j) => j.id === id && j.companyId === companyId) : undefined
  const [entryDate, setEntryDate] = useState(existing?.entryDate ?? today)
  const [memo, setMemo] = useState(existing?.memo ?? '')
  const [lines, setLines] = useState<LineDraft[]>(
    existing ? existing.lines.map((l) => ({ key: lineKey++, accountId: l.accountId, description: l.description ?? '', debit: D(l.debit).isZero() ? '' : l.debit, credit: D(l.credit).isZero() ? '' : l.credit })) : [blankLine(), blankLine()],
  )
  const action = useAction()
  const [savedDraftId, setSavedDraftId] = useState<string | undefined>()

  if (id && (!existing || existing.status !== 'draft')) {
    return <Notice tone="warn">{t('Only draft journals can be edited. Posted journals are corrected with a reversal.')}</Notice>
  }

  const debit = sum(lines.map((l) => l.debit || '0'))
  const credit = sum(lines.map((l) => l.credit || '0'))
  const difference = debit.minus(credit)
  const update = (key: number, patch: Partial<LineDraft>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)))
  const input = () => ({ entryDate, memo, lines: lines.map((l) => ({ accountId: l.accountId, description: l.description, debit: l.debit, credit: l.credit })) })
  const period = db.periods.find((p) => p.companyId === companyId && p.startDate <= entryDate && p.endDate >= entryDate)
  const balanced = difference.isZero() && !debit.isZero()
  // What posting does to each account used, as of the journal date.
  const totals = accountTotals(db, companyId, { to: entryDate })
  const impact = [...new Set(lines.map((l) => l.accountId).filter(Boolean))].map((accountId) => {
    const account = db.accounts.find((a) => a.id === accountId)!
    const before = normalBalance(account, totals.get(accountId))
    const mine = lines.filter((l) => l.accountId === accountId)
    const net = sum(mine.map((l) => l.debit || '0')).minus(sum(mine.map((l) => l.credit || '0')))
    const debitSide = account.type === 'asset' || account.type === 'expense'
    return { account, before, after: debitSide ? before.plus(net) : before.minus(net) }
  })

  async function save(post: boolean) {
    const currentId = existing?.id ?? savedDraftId
    const result = await action.run(async () => {
      if (post && currentId) return postJournalDraft(currentId, input())
      if (post) {
        try {
          return await createAndPostJournal(input())
        } catch (e) {
          // Posting failed after the draft was saved: keep the work and post
          // the same draft next time, so no duplicate draft is created.
          const draftId = (e as { draftId?: string }).draftId
          if (draftId) setSavedDraftId(draftId)
          throw e
        }
      }
      return saveJournalDraft(input(), currentId)
    })
    if (result) {
      toast(post ? t('Journal {number} posted', { number: result.number ?? '' }) : t('Draft saved'))
      navigate(`/journals/${result.id}`)
    }
  }

  return (
    <>
      <PageHeader title={existing ? t('Edit draft journal') : t('New journal')} back={{ to: '/journals', label: t('Journals') }} />
      <dl className="mb-3 grid grid-cols-2 gap-px overflow-hidden border border-line-strong bg-line md:grid-cols-4">
        {[
          { label: t('Number'), value: t('Assigned when posted') },
          { label: t('Period'), value: period ? `${periodLabel(period.startDate, lang)} · ${period.status === 'open' ? t('Open') : period.status === 'hard_locked' ? t('Hard locked') : t('Closed')}` : t('No period for this date') },
          { label: t('Source'), value: t('Manual journal') },
          { label: t('Currency'), value: 'IDR' },
        ].map((x) => (
          <div key={x.label} className="bg-surface px-3 py-2">
            <dt className="text-[11px] text-muted">{x.label}</dt>
            <dd className={cx('font-medium', x.label === t('Period') && period?.status !== 'open' && 'text-danger')}>{x.value}</dd>
          </div>
        ))}
      </dl>
      <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1fr)_260px]">
        <div className="flex min-w-0 flex-col gap-3">
          <Panel>
        <div className="grid gap-4 sm:grid-cols-[200px_1fr]">
          <Field label={t('Date')} required>
            {(fid) => <Input id={fid} type="date" value={entryDate} onChange={(e) => setEntryDate(e.target.value)} />}
          </Field>
          <Field label={t('Memo')} required hint={t('Explain why this entry is needed, for the accountant and the auditor.')}>
            {(fid) => <Input id={fid} value={memo} onChange={(e) => setMemo(e.target.value)} placeholder={t('For example: depreciation for the month')} />}
          </Field>
        </div>

          </Panel>
          <Panel bodyClass="p-0">
        <div className={table.wrap}>
          <table className={table.table}>
            <thead>
              <tr>
                <th className={cx(table.th, 'min-w-52')}>{t('Account')}</th>
                <th className={cx(table.th, 'min-w-32')}>{t('Description')}</th>
                <th className={cx(table.thNum, 'min-w-32')}>{t('Debit')}</th>
                <th className={cx(table.thNum, 'min-w-32')}>{t('Credit')}</th>
                <th className={cx(table.th, 'w-10')} />
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={l.key}>
                  <td className="border-b border-line px-2 py-1.5">
                    <AccountSelect value={l.accountId} onChange={(v) => update(l.key, { accountId: v })} includeInactiveId={l.accountId} />
                  </td>
                  <td className="border-b border-line px-2 py-1.5">
                    <Input aria-label={t('Description')} value={l.description} onChange={(e) => update(l.key, { description: e.target.value })} />
                  </td>
                  <td className="border-b border-line px-2 py-1.5">
                    <MoneyInput aria-label={t('Debit line {row}', { row: i + 1 })} value={l.debit} onChange={(v) => update(l.key, { debit: v, credit: v && !D(v).isZero() ? '' : l.credit })} />
                  </td>
                  <td className="border-b border-line px-2 py-1.5">
                    <MoneyInput aria-label={t('Credit line {row}', { row: i + 1 })} value={l.credit} onChange={(v) => update(l.key, { credit: v, debit: v && !D(v).isZero() ? '' : l.debit })} />
                  </td>
                  <td className="border-b border-line px-1 py-1.5 text-center">
                    <button type="button" className="rounded px-2 py-1 text-muted hover:bg-canvas hover:text-danger disabled:opacity-30" disabled={lines.length <= 2} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} aria-label={t('Remove line {row}', { row: i + 1 })}>
                      ×
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-semibold">
                <td className="px-3 py-2" colSpan={2}>
                  <Button size="sm" onClick={() => setLines((ls) => [...ls, blankLine()])}>
                    {t('Add line')}
                  </Button>
                </td>
                <td className="px-3 py-2 text-right">
                  <MoneyText value={debit} />
                </td>
                <td className="px-3 py-2 text-right">
                  <MoneyText value={credit} />
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
          </Panel>
        </div>
        <Panel title={t('Effect on account balances')} className="min-w-0">
          {impact.length === 0 ? (
            <p className="text-xs text-muted">{t('Choose accounts to see their balances.')}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-line text-xs">
              {impact.map((x) => (
                <li key={x.account.id} className="py-1.5 first:pt-0 last:pb-0">
                  <span className="font-mono text-muted">{x.account.code}</span> {x.account.name}
                  <span className="num block text-muted">
                    {money(x.before)} → <strong className="text-ink">{money(x.after)}</strong>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      <ErrorNotice error={action.error} className="mt-3" />
      <div className={cx('mt-3 flex flex-wrap items-center gap-4 rounded-lg border px-3.5 py-2.5', balanced ? 'border-ok/30 bg-ok-soft' : 'border-danger/30 bg-danger-soft')}>
        <dl className="flex flex-wrap gap-5">
          {[
            { label: t('Debit'), value: debit },
            { label: t('Credit'), value: credit },
            { label: t('Difference'), value: difference.abs() },
          ].map((x) => (
            <div key={x.label}>
              <dt className="text-[11px] text-muted">{x.label}</dt>
              <dd className="num font-semibold">{money(x.value)}</dd>
            </div>
          ))}
        </dl>
        <p className={cx('flex-1 text-xs', balanced ? 'text-ok' : 'text-danger')} aria-live="polite">
          {balanced ? t('Balanced') : debit.isZero() && credit.isZero() ? t('Enter the amounts.') : t('Debit and credit are not equal yet.')}
          <span className="block text-muted">{can('journals.post') ? t('Attach supporting files from the journal page after saving.') : t('An Accountant or Owner reviews and posts your draft.')}</span>
        </p>
        <div className="flex gap-2">
          <Button onClick={() => save(false)} disabled={action.pending}>
            {t('Save draft')}
          </Button>
          {can('journals.post') && (
            <Button variant="primary" onClick={() => save(true)} disabled={action.pending || !balanced}>
              {t('Post journal')}
            </Button>
          )}
        </div>
      </div>
    </>
  )
}

export function JournalDetail() {
  const t = useT()
  const navigate = useNavigate()
  const toast = useToast()
  const { id } = useParams()
  const { db, companyId, can, date, timestamp, today, user } = useApp()
  const journal = db.journals.find((j) => j.id === id && j.companyId === companyId)
  const [reversing, setReversing] = useState(false)
  const action = useAction()
  if (!journal) return <Notice tone="warn">{t('Journal not found.')}</Notice>

  const account = (aid: string) => db.accounts.find((a) => a.id === aid)
  const contact = (cid?: string) => (cid ? db.contacts.find((c) => c.id === cid)?.name : undefined)
  const userName = (uid?: string) => db.users.find((u) => u.id === uid)?.fullName
  const src = sourceLink(db, journal)
  const reversedBy = journal.reversedByJournalId ? db.journals.find((j) => j.id === journal.reversedByJournalId) : undefined
  const reverses = journal.reversesJournalId ? db.journals.find((j) => j.id === journal.reversesJournalId) : undefined
  const isDraft = journal.status === 'draft'
  const mine = journal.createdBy === user?.id
  const canEditDraft = isDraft && can('journals.draft') && (can('journals.post') || mine)
  const canReverse = journal.status === 'posted' && !journal.reversedByJournalId && ['manual', 'opening'].includes(journal.sourceType) && can('journals.post')

  return (
    <>
      <PageHeader
        back={{ to: '/journals', label: t('Journals') }}
        title={
          <span className="flex items-center gap-3">
            {journal.number ?? t('Draft journal')} <StatusBadge status={journalStatus(journal)} />
          </span>
        }
        subtitle={journal.memo}
        actions={
          <>
            {canEditDraft && (
              <>
                <Button
                  variant="danger"
                  onClick={async () => {
                    const ok = await action.run(async () => {
                      await deleteJournalDraft(journal.id)
                      return true
                    })
                    if (ok) {
                      toast(t('Draft deleted'))
                      navigate('/journals')
                    }
                  }}
                >
                  {t('Delete draft')}
                </Button>
                <LinkButton to={`/journals/${journal.id}/edit`}>{t('Edit')}</LinkButton>
              </>
            )}
            {isDraft && can('journals.post') && (
              <Button
                variant="primary"
                disabled={action.pending}
                onClick={async () => {
                  const res = await action.run(() => postJournalDraft(journal.id))
                  if (res) toast(t('Journal {number} posted', { number: res.number ?? '' }))
                }}
              >
                {t('Post journal')}
              </Button>
            )}
            {canReverse && <Button onClick={() => setReversing(true)}>{t('Reverse')}</Button>}
          </>
        }
      />
      <ErrorNotice error={action.error} className="mb-4" />
      {journal.status === 'posted' && !['manual', 'opening', 'reversal', 'year_end'].includes(journal.sourceType) && (
        <Notice tone="info" className="mb-4">
          {t('This journal was created by a source document. To correct it, void the document; the journal is reversed with it.')}
        </Notice>
      )}
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <Panel bodyClass="p-0">
          <div className={table.wrap}>
            <table className={table.table}>
              <thead>
                <tr>
                  <th className={table.th}>{t('Account')}</th>
                  <th className={table.th}>{t('Description')}</th>
                  <th className={table.thNum}>{t('Debit')}</th>
                  <th className={table.thNum}>{t('Credit')}</th>
                </tr>
              </thead>
              <tbody>
                {journal.lines.map((l) => {
                  const a = account(l.accountId)
                  return (
                    <tr key={l.id}>
                      <td className={table.td}>
                        {can('reports.view') ? (
                          <Link to={`/reports/general-ledger?account=${l.accountId}&from=${journal.entryDate}&to=${journal.entryDate}`} className="hover:text-brand hover:underline">
                            <span className="text-muted">{a?.code}</span> {a?.name}
                          </Link>
                        ) : (
                          <>
                            <span className="text-muted">{a?.code}</span> {a?.name}
                          </>
                        )}
                      </td>
                      <td className={cx(table.td, 'text-muted')}>{[l.description, contact(l.contactId)].filter(Boolean).join(' · ')}</td>
                      <td className={table.tdNum}>{D(l.debit).isZero() ? '' : <MoneyText value={l.debit} />}</td>
                      <td className={table.tdNum}>{D(l.credit).isZero() ? '' : <MoneyText value={l.credit} />}</td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot>
                <tr className="font-semibold">
                  <td className="px-3 py-2" colSpan={2}>
                    {t('Total')}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <MoneyText value={sum(journal.lines.map((l) => l.debit))} />
                  </td>
                  <td className="px-3 py-2 text-right">
                    <MoneyText value={sum(journal.lines.map((l) => l.credit))} />
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </Panel>
        <div className="flex flex-col gap-4">
          <Panel title={t('Details')}>
            <Dl
              items={[
                [t('Date'), date(journal.entryDate)],
                [t('Source'), src ? <Link to={src.to} className="text-brand hover:underline">{`${t(SOURCE_LABEL[journal.sourceType])} ${src.label}`}</Link> : t(SOURCE_LABEL[journal.sourceType])],
                [t('Created by'), `${userName(journal.createdBy) ?? ''} · ${timestamp(journal.createdAt)}`],
                ...(journal.postedAt ? ([[t('Posted by'), `${userName(journal.postedBy) ?? ''} · ${timestamp(journal.postedAt)}`]] as Array<[string, string]>) : []),
                ...(reverses ? ([[t('Reverses'), <Link key="r" to={`/journals/${reverses.id}`} className="text-brand hover:underline">{reverses.number}</Link>]] as Array<[string, React.ReactNode]>) : []),
                ...(reversedBy ? ([[t('Reversed by'), <Link key="rb" to={`/journals/${reversedBy.id}`} className="text-brand hover:underline">{reversedBy.number}</Link>]] as Array<[string, React.ReactNode]>) : []),
              ]}
            />
          </Panel>
          <Panel title={t('Attachments')}>
            <Attachments entityType="journal" entityId={journal.id} canEdit={can('documents.create') || can('journals.draft')} />
          </Panel>
        </div>
      </div>
      <ReverseModal open={reversing} onClose={() => setReversing(false)} journal={journal} defaultDate={today < journal.entryDate ? journal.entryDate : today} />
    </>
  )
}

function ReverseModal({ open, onClose, journal, defaultDate }: { open: boolean; onClose: () => void; journal: Journal; defaultDate: string }) {
  const t = useT()
  const toast = useToast()
  const navigate = useNavigate()
  const [entryDate, setEntryDate] = useState(defaultDate)
  const [memo, setMemo] = useState('')
  const action = useAction()
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('Reverse journal {number}', { number: journal.number ?? '' })}
      footer={
        <>
          <Button onClick={onClose}>{t('Cancel')}</Button>
          <Button
            variant="primary"
            disabled={action.pending}
            onClick={async () => {
              const res = await action.run(() => reverseJournal(journal.id, entryDate, memo))
              if (res) {
                toast(t('Reversal {number} posted', { number: res.number ?? '' }))
                onClose()
                navigate(`/journals/${res.id}`)
              }
            }}
          >
            {t('Post reversal')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted">{t('A reversal posts a new journal with debits and credits swapped. The original stays in the books, so the history is kept.')}</p>
        <Field label={t('Reversal date')} hint={t('Must be in an open period and not before the original date.')}>
          {(id) => <Input id={id} type="date" value={entryDate} onChange={(e) => setEntryDate(e.target.value)} />}
        </Field>
        <Field label={t('Memo')}>{(id) => <Input id={id} value={memo} onChange={(e) => setMemo(e.target.value)} placeholder={t('Reversal of {number}', { number: journal.number ?? '' })} />}</Field>
        <ErrorNotice error={action.error} />
      </div>
    </Modal>
  )
}
