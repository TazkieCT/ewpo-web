import { Link, useSearchParams } from 'react-router-dom'
import { scoped, useApp } from '../../app/useApp'
import type { AuditLog } from '../../domain/types'
import { useT } from '../../i18n'
import { Button, cx, EmptyState, Field, Input, PageHeader, Panel, Select, table } from '../../ui/kit'
import { b, downloadExcel } from '../reports/export'

export const ENTITY_LABEL: Record<string, string> = {
  company: 'Company',
  chart_of_accounts: 'Chart of accounts',
  account: 'Account',
  journal: 'Journal',
  invoice: 'Invoice',
  bill: 'Bill',
  payment: 'Payment',
  cash: 'Cash and bank transaction',
  bank_account: 'Cash or bank account',
  customer: 'Customer',
  vendor: 'Vendor',
  period: 'Period',
  membership: 'Member',
  invitation: 'Invitation',
  numbering: 'Document numbering',
}

export const ACTION_LABEL: Record<string, string> = {
  create: 'Created',
  update: 'Updated',
  delete: 'Deleted',
  post: 'Posted',
  reverse: 'Reversed',
  issue: 'Issued',
  send: 'Emailed',
  void: 'Voided',
  submit: 'Submitted',
  approve: 'Approved',
  reject: 'Rejected',
  close: 'Closed',
  reopen: 'Reopened',
  invite: 'Invited',
  accept_invite: 'Joined',
  revoke: 'Revoked',
  change_role: 'Changed role',
  deactivate: 'Deactivated',
  reactivate: 'Reactivated',
  seed: 'Set up',
  attach: 'Attached file',
  detach: 'Removed file',
}

function entityLink(log: AuditLog): string | undefined {
  switch (log.entityType) {
    case 'journal':
      return `/journals/${log.entityId}`
    case 'invoice':
      return `/sales/invoices/${log.entityId}`
    case 'bill':
      return `/purchases/bills/${log.entityId}`
    case 'cash':
      return `/cash/${log.entityId}`
    case 'customer':
      return `/sales/customers/${log.entityId}`
    case 'vendor':
      return `/purchases/vendors/${log.entityId}`
    default:
      return undefined
  }
}

// FR-120 / FR-121 / UC-18: read-only, filterable by user, date and entity.
export function AuditPage() {
  const t = useT()
  const { db, companyId, timestamp, can } = useApp()
  const [params, setParams] = useSearchParams()
  const userId = params.get('user') ?? ''
  const entity = params.get('entity') ?? ''
  const from = params.get('from') ?? ''
  const to = params.get('to') ?? ''
  const act = params.get('action') ?? ''
  const q = (params.get('q') ?? '').toLowerCase()
  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params)
    if (v) next.set(k, v)
    else next.delete(k)
    setParams(next, { replace: true })
  }
  const all = scoped(db.auditLogs, companyId)
  const name = (id: string) => db.users.find((u) => u.id === id)?.fullName ?? ''
  const scopedLogs = all.filter((l) => (!userId || l.userId === userId) && (!entity || l.entityType === entity) && (!from || l.createdAt.slice(0, 10) >= from) && (!to || l.createdAt.slice(0, 10) <= to) && (!q || `${l.summary} ${name(l.userId)}`.toLowerCase().includes(q)))
  const logs = scopedLogs.filter((l) => !act || l.action === act).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  // Tabs for the actions that actually occur.
  const actions = ['', ...['create', 'update', 'post', 'approve', 'void', 'close'].filter((a) => all.some((l) => l.action === a))]
  const users = [...new Set(all.map((l) => l.userId))].map((id) => db.users.find((u) => u.id === id)).filter(Boolean)
  const entities = [...new Set(all.map((l) => l.entityType))]
  const shown = logs.slice(0, 500)
  return (
    <>
      <PageHeader
        title={t('Audit trail')}
        subtitle={t('A permanent record of who did what and when. It cannot be edited or deleted.')}
        actions={
          can('data.export') && (
            <Button
              size="sm"
              onClick={() =>
                downloadExcel('audit-trail', t('Audit trail'), [
                  [b(t('When')), b(t('Who')), b(t('Action')), b(t('Record')), b(t('Details'))],
                  ...logs.map((l) => [timestamp(l.createdAt), name(l.userId), t(ACTION_LABEL[l.action] ?? l.action), t(ENTITY_LABEL[l.entityType] ?? l.entityType), l.summary]),
                ])
              }
            >
              {t('Export')}
            </Button>
          )
        }
      />
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label={t('Action')} className="flex flex-wrap gap-1">
          {actions.map((a) => (
            <button key={a} type="button" aria-pressed={act === a} onClick={() => set('action', a)} className={cx('h-7 rounded-xs border px-2.5 text-xs font-semibold', act === a ? 'border-brand bg-brand-soft text-brand shadow-[inset_0_-2px_0_var(--color-brand)]' : 'border-line-strong bg-surface hover:bg-canvas')}>
              {a ? t(ACTION_LABEL[a]) : t('All')} <span className="num">{scopedLogs.filter((l) => !a || l.action === a).length}</span>
            </button>
          ))}
        </div>
        <Input className="h-8 max-w-64" placeholder={t('Search details or person')} aria-label={t('Search details or person')} value={params.get('q') ?? ''} onChange={(e) => set('q', e.target.value)} />
      </div>
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <Field label={t('Person')} className="w-52">
          {(id) => (
            <Select id={id} value={userId} onChange={(e) => set('user', e.target.value)}>
              <option value="">{t('Everyone')}</option>
              {users.map((u) => (
                <option key={u!.id} value={u!.id}>
                  {u!.fullName}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t('Record type')} className="w-52">
          {(id) => (
            <Select id={id} value={entity} onChange={(e) => set('entity', e.target.value)}>
              <option value="">{t('All types')}</option>
              {entities.map((e) => (
                <option key={e} value={e}>
                  {t(ENTITY_LABEL[e] ?? e)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t('From')} className="w-44">
          {(id) => <Input id={id} type="date" value={from} onChange={(e) => set('from', e.target.value)} />}
        </Field>
        <Field label={t('To')} className="w-44">
          {(id) => <Input id={id} type="date" value={to} onChange={(e) => set('to', e.target.value)} />}
        </Field>
      </div>
      <Panel bodyClass="p-0">
        {logs.length === 0 ? (
          <EmptyState title={t('No events match these filters.')} />
        ) : (
          <div className={table.wrap}>
            <table className={table.table}>
              <thead>
                <tr>
                  <th className={table.th}>{t('When')}</th>
                  <th className={table.th}>{t('Who')}</th>
                  <th className={table.th}>{t('Action')}</th>
                  <th className={table.th}>{t('Record')}</th>
                  <th className={table.th}>{t('Details')}</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((l) => {
                  const link = entityLink(l)
                  return (
                    <tr key={l.id} className={table.row}>
                      <td className={cx(table.td, 'num text-muted')}>{timestamp(l.createdAt)}</td>
                      <td className={table.td}>{db.users.find((u) => u.id === l.userId)?.fullName}</td>
                      <td className={table.td}>{t(ACTION_LABEL[l.action] ?? l.action)}</td>
                      <td className={table.td}>
                        {link ? (
                          <Link to={link} className="text-brand hover:underline">
                            {t(ENTITY_LABEL[l.entityType] ?? l.entityType)}
                          </Link>
                        ) : (
                          t(ENTITY_LABEL[l.entityType] ?? l.entityType)
                        )}
                      </td>
                      <td className={table.td}>
                        {l.summary}
                        {(l.before !== undefined || l.after !== undefined) && (
                          <details className="mt-1">
                            <summary className="cursor-pointer text-xs text-muted">{t('Show data before and after')}</summary>
                            <div className="mt-1 grid gap-2 md:grid-cols-2">
                              {l.before !== undefined && <Snapshot label={t('Before')} data={l.before} />}
                              {l.after !== undefined && <Snapshot label={t('After')} data={l.after} />}
                            </div>
                          </details>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        {logs.length > shown.length && <p className="border-t border-line px-3 py-2 text-xs text-muted">{t('Showing the latest 500 of {count} events. Narrow the filters to see older ones.', { count: logs.length })}</p>}
      </Panel>
    </>
  )
}

function Snapshot({ label, data }: { label: string; data: unknown }) {
  return (
    <div>
      <p className="text-xs font-semibold text-muted">{label}</p>
      <pre className="max-h-60 overflow-auto rounded border border-line bg-canvas p-2 text-[11px] leading-snug">{JSON.stringify(data, null, 2)}</pre>
    </div>
  )
}
