import { useState, type FormEvent } from 'react'
import { changeRole, inviteUser, revokeInvitation, setMemberActive } from '../../api/company'
import { ROLE_LABEL } from '../../app/Shell'
import { scoped, useApp } from '../../app/useApp'
import { ROLES } from '../../domain/permissions'
import type { Role } from '../../domain/types'
import { useT } from '../../i18n'
import { Button, cx, ErrorNotice, Field, fieldErrors, Input, Select, table, useAction } from '../../ui/kit'
import { useToast } from '../../ui/toast'

export const ROLE_HELP: Record<Role, string> = {
  owner: 'Full control, including settings, users and reopening periods.',
  accountant: 'Posts and reviews entries, approves bills, closes periods.',
  staff: 'Enters invoices, bills, payments and cash; journals as drafts only.',
  viewer: 'Read-only access to reports, documents and the audit trail.',
}

// FR-003 / UC-03.
export function InviteForm() {
  const t = useT()
  const toast = useToast()
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<Role>('staff')
  const action = useAction()
  const errors = fieldErrors(t, action.error)
  async function submit(e: FormEvent) {
    e.preventDefault()
    const res = await action.run(() => inviteUser(email, role))
    if (res) {
      toast(res === 'added' ? t('{email} was added to the company', { email }) : t('Invitation sent to {email}', { email }))
      setEmail('')
    }
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-2" noValidate>
      <div className="grid gap-3 sm:grid-cols-[1fr_200px_auto] sm:items-end">
        <Field label={t('Email')} error={errors.email}>
          {(id) => <Input id={id} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email@example.com" />}
        </Field>
        <Field label={t('Role')}>
          {(id) => (
            <Select id={id} value={role} onChange={(e) => setRole(e.target.value as Role)}>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {t(ROLE_LABEL[r])}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Button type="submit" variant="primary" disabled={action.pending || !email.trim()}>
          {t('Send invitation')}
        </Button>
      </div>
      <p className="text-xs text-muted">{t(ROLE_HELP[role])}</p>
      {!Object.keys(errors).length && <ErrorNotice error={action.error} />}
    </form>
  )
}

export function MemberList({ compact }: { compact?: boolean }) {
  const t = useT()
  const { db, companyId, user, can, date } = useApp()
  const action = useAction()
  const members = scoped(db.memberships, companyId)
  const invites = scoped(db.invitations, companyId).filter((i) => !i.acceptedAt && !i.revokedAt)
  const manage = can('users.manage') && !compact
  return (
    <div className="flex flex-col gap-2">
      <div className={cx(table.wrap, 'rounded-md border border-line')}>
        <table className={table.table}>
          <thead>
            <tr>
              <th className={table.th}>{t('Person')}</th>
              <th className={table.th}>{t('Role')}</th>
              <th className={table.th}>{t('Status')}</th>
              {manage && <th className={table.th} />}
            </tr>
          </thead>
          <tbody>
            {members.map((m) => {
              const u = db.users.find((x) => x.id === m.userId)
              const self = m.userId === user?.id
              return (
                <tr key={m.id}>
                  <td className={table.td}>
                    <p className="font-medium">
                      {u?.fullName}
                      {self && <span className="ml-1 text-xs font-normal text-muted">({t('you')})</span>}
                    </p>
                    <p className="text-xs text-muted">{u?.email}</p>
                  </td>
                  <td className={table.td}>
                    {manage && !self ? (
                      <Select aria-label={t('Role')} className="h-8 w-40" value={m.role} onChange={(e) => action.run(() => changeRole(m.id, e.target.value as Role))}>
                        {ROLES.map((r) => (
                          <option key={r} value={r}>
                            {t(ROLE_LABEL[r])}
                          </option>
                        ))}
                      </Select>
                    ) : (
                      t(ROLE_LABEL[m.role])
                    )}
                  </td>
                  <td className={table.td}>{m.isActive ? t('Active') : <span className="text-muted">{t('Deactivated')}</span>}</td>
                  {manage && (
                    <td className={cx(table.td, 'text-right')}>
                      {!self && (
                        <Button size="sm" variant={m.isActive ? 'danger' : 'secondary'} onClick={() => action.run(() => setMemberActive(m.id, !m.isActive))}>
                          {m.isActive ? t('Deactivate') : t('Reactivate')}
                        </Button>
                      )}
                    </td>
                  )}
                </tr>
              )
            })}
            {invites.map((i) => (
              <tr key={i.id}>
                <td className={table.td}>
                  <p className="font-medium">{i.email}</p>
                  <p className="text-xs text-muted">{t('Invited on {date}', { date: date(i.createdAt.slice(0, 10)) })}</p>
                </td>
                <td className={table.td}>{t(ROLE_LABEL[i.role])}</td>
                <td className={table.td}>
                  <span className="text-warn">{t('Invitation pending')}</span>
                </td>
                {manage && (
                  <td className={cx(table.td, 'text-right')}>
                    <Button size="sm" onClick={() => action.run(() => revokeInvitation(i.id))}>
                      {t('Revoke')}
                    </Button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ErrorNotice error={action.error} />
    </div>
  )
}
